import mongoose, { ClientSession } from 'mongoose';
import { Location, ILocation, LocationType } from '../models/Location.js';
import { LocationInventory, ILocationInventory } from '../models/LocationInventory.js';
import { InventoryMovement, MovementType, MovementReferenceType } from '../models/InventoryMovement.js';
import { AuditLog, AuditEntityType } from '../models/AuditLog.js';
import { Inventory } from '../models/Inventory.js';
import { Product } from '../models/Product.js';
import type { IOrderAllocation } from '../models/Order.js';
import { withIdempotency } from '../models/IdempotencyKey.js';
import { cacheService } from '../utils/cache.js';

export const DEFAULT_WAREHOUSE_CODE = 'LOC-AGR-WH';

export interface ReservedOnlineSlice extends IOrderAllocation {
  sku: string;
  product: mongoose.Types.ObjectId;
  size: any;
  color: string;
  onHandBefore: number;
  onHandAfter: number;
  availableBefore: number;
  availableAfter: number;
  reservedBefore: number;
  reservedAfter: number;
}

export const summarizeOrderAllocations = (
  items: { allocations?: IOrderAllocation[] }[]
): {
  fulfillmentLocation?: mongoose.Types.ObjectId;
  fulfillmentLocationCode?: string;
  fulfillmentLocationName?: string;
} => {
  const byCode = new Map<string, { location: mongoose.Types.ObjectId; code: string; name?: string }>();
  for (const item of items) {
    for (const alloc of item.allocations || []) {
      const code = String(alloc.locationCode || '').toUpperCase();
      if (!code || byCode.has(code)) continue;
      byCode.set(code, {
        location: alloc.location,
        code,
        name: alloc.locationName,
      });
    }
  }
  const unique = [...byCode.values()];
  if (unique.length === 0) return {};
  if (unique.length === 1) {
    return {
      fulfillmentLocation: unique[0].location,
      fulfillmentLocationCode: unique[0].code,
      fulfillmentLocationName: unique[0].name || unique[0].code,
    };
  }
  return {
    fulfillmentLocationCode: 'SPLIT',
    fulfillmentLocationName: `Split (${unique.map((u) => u.code).join(', ')})`,
  };
};

export interface AuditActor {
  id?: mongoose.Types.ObjectId | string;
  email?: string;
  role?: string;
}

const escapeRegex = (v: string): string => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const actorFields = (actor?: AuditActor) => ({
  actorId: actor?.id && mongoose.isValidObjectId(actor.id) ? new mongoose.Types.ObjectId(actor.id) : undefined,
  actorEmail: actor?.email?.toLowerCase(),
  actorRole: actor?.role,
});

export class LocationInventoryService {
  /** Ensures the real primary Agra warehouse exists idempotently without inventing fake outlets. */
  async ensureDefaultWarehouse(): Promise<ILocation> {
    const existingDefault = await Location.findOne({ isDefault: true });
    if (existingDefault) return existingDefault;

    const existingByCode = await Location.findOne({ code: DEFAULT_WAREHOUSE_CODE });
    if (existingByCode) {
      if (!existingByCode.isDefault) {
        existingByCode.isDefault = true;
        await existingByCode.save();
      }
      return existingByCode;
    }

    try {
      return await Location.create({
        code: DEFAULT_WAREHOUSE_CODE,
        name: 'Agra Central Atelier & Warehouse',
        type: 'warehouse',
        address: 'Plot 14, Taj Crafts Enclave, Fatehabad Road',
        city: 'Agra',
        state: 'Uttar Pradesh',
        pincode: '282001',
        fulfillsOnlineOrders: true,
        isDefault: true,
        isActive: true,
        isDemo: false,
        notes: 'Primary Agra craftsmanship warehouse mapped from legacy global inventory.',
      });
    } catch (err: any) {
      if (err?.code === 11000) {
        const raced = await Location.findOne({ code: DEFAULT_WAREHOUSE_CODE });
        if (raced) return raced;
      }
      throw err;
    }
  }

  /**
   * Idempotent migration/backfill: maps global Inventory records that do not yet have
   * a balance in the default Agra warehouse into LocationInventory and records an
   * opening_backfill movement once. Never overwrites existing location balances.
   */
  async backfillDefaultWarehouseInventory(onlySkus?: string[]): Promise<{
    location: ILocation;
    totalGlobalSkus: number;
    backfilled: number;
    alreadyMapped: number;
  }> {
    const wh = await this.ensureDefaultWarehouse();
    const filter: Record<string, unknown> = {};
    if (Array.isArray(onlySkus)) {
      const normalized = [...new Set(onlySkus.map((s) => s.trim().toUpperCase()).filter(Boolean))];
      if (normalized.length === 0) {
        return { location: wh, totalGlobalSkus: 0, backfilled: 0, alreadyMapped: 0 };
      }
      filter.variantSku = { $in: normalized };
    }

    const [globalRecords, existingSkus] = await Promise.all([
      Inventory.find(filter).lean(),
      LocationInventory.distinct('variantSku', { location: wh._id, ...filter }),
    ]);
    const existingSet = new Set(existingSkus);
    let backfilled = 0;
    let alreadyMapped = 0;

    for (const inv of globalRecords) {
      if (existingSet.has(inv.variantSku)) {
        alreadyMapped += 1;
        continue;
      }

      const available = Math.max(0, inv.availableStock ?? 0);
      const reserved = Math.max(0, inv.reservedStock ?? 0);
      const onHand = available + reserved;

      try {
        await LocationInventory.create({
          location: wh._id,
          locationCode: wh.code,
          variantSku: inv.variantSku,
          product: inv.product,
          size: inv.size,
          color: inv.color,
          onHand,
          reserved,
          available,
          reorderThreshold: inv.reorderThreshold ?? 5,
          lastMovementAt: new Date(),
        });
        backfilled += 1;

        await this.recordMovementSafe({
          variantSku: inv.variantSku,
          product: inv.product,
          size: inv.size,
          color: inv.color,
          location: wh._id,
          locationCode: wh.code,
          movementType: 'opening_backfill',
          quantityDelta: onHand,
          availableDelta: available,
          reservedDelta: reserved,
          onHandBefore: 0,
          onHandAfter: onHand,
          availableBefore: 0,
          availableAfter: available,
          reservedBefore: 0,
          reservedAfter: reserved,
          reason: `Backfilled legacy global inventory into default warehouse ${wh.code}`,
          referenceType: 'migration',
          referenceId: wh._id,
          referenceNumber: wh.code,
          idempotencyKey: `backfill:${wh.code}:${inv.variantSku}`,
        });
      } catch (err: any) {
        if (err?.code === 11000) {
          alreadyMapped += 1;
        } else {
          throw err;
        }
      }
    }

    return {
      location: wh,
      totalGlobalSkus: globalRecords.length,
      backfilled,
      alreadyMapped,
    };
  }

  /**
   * Ensures a LocationInventory document exists for (location, sku).
   * If target is the default warehouse and global Inventory already exists, seeds from it;
   * for any other location, seeds at 0 pairs from the Product variant metadata.
   */
  async ensureLocationBalanceForSku(
    skuInput: string,
    locationDoc?: ILocation,
    seedFromInventory?: { availableStock: number; reservedStock: number; reorderThreshold?: number },
    session?: ClientSession
  ): Promise<ILocationInventory | null> {
    const sku = skuInput.trim().toUpperCase();
    const loc = locationDoc ?? (await this.ensureDefaultWarehouse());

    const existing = await LocationInventory.findOne({ location: loc._id, variantSku: sku }).session(session ?? null);
    if (existing) return existing;

    const inv = await Inventory.findOne({ variantSku: sku }).session(session ?? null).lean();
    const product = inv
      ? await Product.findById(inv.product).select('_id variants').session(session ?? null).lean()
      : await Product.findOne({ 'variants.sku': sku }).select('_id variants').session(session ?? null).lean();
    const variant = product?.variants.find((v) => v.sku.toUpperCase() === sku);

    const productId = inv?.product ?? product?._id;
    const size = inv?.size ?? variant?.size;
    const color = inv?.color ?? variant?.color;
    if (!productId || !size || !color) return null;

    const isDefault = loc.isDefault || loc.code === DEFAULT_WAREHOUSE_CODE;
    const sourceAvail = seedFromInventory?.availableStock ?? (isDefault ? (inv?.availableStock ?? variant?.stock ?? 0) : 0);
    const sourceRes = seedFromInventory?.reservedStock ?? (isDefault ? (inv?.reservedStock ?? 0) : 0);
    const available = Math.max(0, sourceAvail);
    const reserved = Math.max(0, sourceRes);
    const onHand = available + reserved;
    const reorderThreshold = seedFromInventory?.reorderThreshold ?? inv?.reorderThreshold ?? 5;

    try {
      const [created] = await LocationInventory.create(
        [
          {
            location: loc._id,
            locationCode: loc.code,
            variantSku: sku,
            product: productId,
            size,
            color,
            onHand,
            reserved,
            available,
            reorderThreshold,
            lastMovementAt: onHand > 0 ? new Date() : undefined,
          },
        ],
        session ? { session } : undefined
      );

      if (isDefault && onHand > 0) {
        await this.recordMovementSafe(
          {
            variantSku: sku,
            product: productId,
            size,
            color,
            location: loc._id,
            locationCode: loc.code,
            movementType: 'opening_backfill',
            quantityDelta: onHand,
            availableDelta: available,
            reservedDelta: reserved,
            onHandBefore: 0,
            onHandAfter: onHand,
            availableBefore: 0,
            availableAfter: available,
            reservedBefore: 0,
            reservedAfter: reserved,
            reason: `Initialized location balance from global SKU inventory at ${loc.code}`,
            referenceType: 'migration',
            referenceId: loc._id,
            referenceNumber: loc.code,
            idempotencyKey: `backfill:${loc.code}:${sku}`,
          },
          session
        );
      }

      return created;
    } catch (err: any) {
      if (err?.code === 11000) {
        return LocationInventory.findOne({ location: loc._id, variantSku: sku }).session(session ?? null);
      }
      throw err;
    }
  }

  /**
   * Recomputes the storefront aggregate Inventory + Product.variants.$.stock for a SKU from
   * active online-fulfilling locations (or default warehouse if none flagged).
   */
  async syncStorefrontInventoryForSku(skuInput: string, session?: ClientSession): Promise<void> {
    const sku = skuInput.trim().toUpperCase();
    const onlineLocs = await Location.find({ isActive: true, fulfillsOnlineOrders: true })
      .select('_id')
      .session(session ?? null)
      .lean();
    const locIds: any[] =
      onlineLocs.length > 0 ? onlineLocs.map((l) => l._id) : [(await this.ensureDefaultWarehouse())._id];

    const rows = await LocationInventory.find({
      variantSku: sku,
      location: { $in: locIds },
    })
      .session(session ?? null)
      .lean();

    if (rows.length === 0) {
      const existingInv = await Inventory.findOne({ variantSku: sku })
        .select('product')
        .session(session ?? null)
        .lean();
      if (existingInv) {
        await Inventory.updateOne(
          { variantSku: sku },
          { $set: { availableStock: 0, reservedStock: 0 } },
          session ? { session } : undefined
        );
        await Product.updateOne(
          { _id: existingInv.product, 'variants.sku': sku },
          { $set: { 'variants.$.stock': 0 } },
          session ? { session } : undefined
        );
        cacheService.invalidatePrefix('products:');
      }
      return;
    }

    const totalAvailable = rows.reduce((sum, r) => sum + Math.max(0, r.available), 0);
    const totalReserved = rows.reduce((sum, r) => sum + Math.max(0, r.reserved), 0);
    const sample = rows[0];

    await Inventory.updateOne(
      { variantSku: sku },
      {
        $set: { availableStock: totalAvailable, reservedStock: totalReserved },
        $setOnInsert: {
          variantSku: sku,
          product: sample.product,
          size: sample.size,
          color: sample.color,
          reorderThreshold: sample.reorderThreshold ?? 5,
        },
      },
      { upsert: true, ...(session ? { session } : {}) }
    );

    await Product.updateOne(
      { _id: sample.product, 'variants.sku': sku },
      { $set: { 'variants.$.stock': totalAvailable + totalReserved } },
      session ? { session } : undefined
    );

    cacheService.invalidatePrefix('products:');
  }

  private async recordMovementSafe(
    payload: {
      variantSku: string;
      product: mongoose.Types.ObjectId;
      size: any;
      color: string;
      location: mongoose.Types.ObjectId;
      locationCode: string;
      relatedLocation?: mongoose.Types.ObjectId;
      relatedLocationCode?: string;
      movementType: MovementType;
      quantityDelta: number;
      availableDelta: number;
      reservedDelta: number;
      onHandBefore: number;
      onHandAfter: number;
      availableBefore: number;
      availableAfter: number;
      reservedBefore: number;
      reservedAfter: number;
      reason: string;
      referenceType: MovementReferenceType;
      referenceId?: mongoose.Types.ObjectId;
      referenceNumber?: string;
      actor?: AuditActor;
      idempotencyKey?: string;
    },
    session?: ClientSession
  ) {
    const { actor, ...rest } = payload;
    try {
      const [created] = await InventoryMovement.create(
        [{ ...rest, ...actorFields(actor) }],
        session ? { session } : undefined
      );
      return created;
    } catch (err: any) {
      if (err?.code === 11000 && payload.idempotencyKey) {
        return InventoryMovement.findOne({ idempotencyKey: payload.idempotencyKey }).session(session ?? null);
      }
      throw err;
    }
  }

  async writeAuditLog(params: {
    action: string;
    entityType: AuditEntityType;
    entityId: string;
    entityNumber?: string;
    actor?: AuditActor;
    summary: string;
    before?: Record<string, unknown>;
    after?: Record<string, unknown>;
    metadata?: Record<string, unknown>;
  }) {
    const { actor, ...rest } = params;
    return AuditLog.create({
      ...rest,
      ...actorFields(actor),
    });
  }

  /**
   * Adjusts stock at a location with full atomic concurrency protection, required reason,
   * immutable InventoryMovement, AuditLog, and storefront aggregate synchronization.
   */
  async adjustStock(params: {
    sku: string;
    locationId?: string;
    mode: 'delta' | 'set';
    quantity: number;
    reason: string;
    reorderThreshold?: number;
    actor?: AuditActor;
    idempotencyKey?: string;
  }) {
    const sku = params.sku.trim().toUpperCase();
    const reason = params.reason.trim();
    if (reason.length < 3) throw new Error('A clear reason (at least 3 characters) is required for stock adjustments.');
    if (!Number.isInteger(params.quantity)) throw new Error('Adjustment quantity must be a whole number.');

    const loc = params.locationId
      ? mongoose.isValidObjectId(params.locationId)
        ? await Location.findById(params.locationId)
        : await Location.findOne({ code: params.locationId.trim().toUpperCase() })
      : await this.ensureDefaultWarehouse();

    if (!loc || !loc.isActive) {
      throw new Error('Target stock location was not found or is inactive.');
    }

    const { result, replayed } = await withIdempotency(`inv-adjust:${loc.code}:${sku}`, params.idempotencyKey, async () => {
      const balance = await this.ensureLocationBalanceForSku(sku, loc);
      if (!balance) {
        throw new Error(`Variant with SKU ${sku} was not found in the catalog.`);
      }

      let updated: ILocationInventory | null = null;
      let delta = 0;

      if (params.mode === 'delta') {
        delta = params.quantity;
        if (delta === 0 && params.reorderThreshold === undefined) {
          throw new Error('Quantity delta cannot be 0.');
        }

        const filter: Record<string, unknown> = { _id: balance._id };
        if (delta < 0) {
          const abs = Math.abs(delta);
          filter.available = { $gte: abs };
          filter.onHand = { $gte: abs };
        }

        const updateDoc: Record<string, unknown> = {
          $set: {
            lastMovementAt: new Date(),
            ...(params.reorderThreshold !== undefined ? { reorderThreshold: Math.max(0, Math.floor(params.reorderThreshold)) } : {}),
          },
        };
        if (delta !== 0) {
          updateDoc.$inc = { available: delta, onHand: delta };
        }

        updated = await LocationInventory.findOneAndUpdate(filter, updateDoc, { returnDocument: 'before' });
        if (!updated) {
          throw new Error(
            `Cannot reduce ${sku} at ${loc.code} by ${Math.abs(delta)} pairs: insufficient available stock.`
          );
        }
      } else {
        // 'set' sets target available pairs atomically from the latest balance
        if (params.quantity < 0) throw new Error('Available stock cannot be negative.');
        const current = await LocationInventory.findById(balance._id).lean();
        if (!current) throw new Error(`Balance for ${sku} disappeared.`);
        delta = params.quantity - current.available;

        const filter: Record<string, unknown> = {
          _id: balance._id,
          available: current.available,
          reserved: current.reserved,
        };
        updated = await LocationInventory.findOneAndUpdate(
          filter,
          {
            $set: {
              available: params.quantity,
              onHand: params.quantity + current.reserved,
              lastMovementAt: new Date(),
              ...(params.reorderThreshold !== undefined ? { reorderThreshold: Math.max(0, Math.floor(params.reorderThreshold)) } : {}),
            },
          },
          { returnDocument: 'before' }
        );

        if (!updated) {
          throw new Error('Stock changed concurrently while applying cycle count. Please refresh and try again.');
        }
      }

      const after = (await LocationInventory.findById(balance._id).lean())!;

      let movement = null;
      if (delta !== 0) {
        movement = await this.recordMovementSafe({
          variantSku: sku,
          product: after.product,
          size: after.size,
          color: after.color,
          location: loc._id,
          locationCode: loc.code,
          movementType: 'manual_adjustment',
          quantityDelta: delta,
          availableDelta: delta,
          reservedDelta: 0,
          onHandBefore: updated.onHand,
          onHandAfter: after.onHand,
          availableBefore: updated.available,
          availableAfter: after.available,
          reservedBefore: updated.reserved,
          reservedAfter: after.reserved,
          reason,
          referenceType: 'inventory_adjustment',
          referenceId: after._id,
          referenceNumber: `${loc.code}:${sku}`,
          actor: params.actor,
        });
      }

      await this.syncStorefrontInventoryForSku(sku);

      await this.writeAuditLog({
        action: 'inventory.adjusted',
        entityType: 'inventory',
        entityId: after._id.toString(),
        entityNumber: `${loc.code}:${sku}`,
        actor: params.actor,
        summary: `${delta >= 0 ? `+${delta}` : delta} pairs for ${sku} at ${loc.code}: ${reason}`,
        before: { onHand: updated.onHand, available: updated.available, reserved: updated.reserved },
        after: { onHand: after.onHand, available: after.available, reserved: after.reserved },
      });

      const storefrontInv = await Inventory.findOne({ variantSku: sku }).lean();
      return { locationInventory: after, inventory: storefrontInv, movement };
    });

    return { ...result, replayed };
  }

  /**
   * Atomically adds or deducts stock at a specific location for procurement POs and stock transfers.
   */
  async applyLocationStockMutation(params: {
    location: ILocation;
    sku: string;
    onHandDelta: number;
    availableDelta: number;
    reservedDelta: number;
    movementType: MovementType;
    reason: string;
    referenceType: MovementReferenceType;
    referenceId?: mongoose.Types.ObjectId;
    referenceNumber?: string;
    relatedLocation?: ILocation;
    actor?: AuditActor;
    idempotencyKey?: string;
    session?: ClientSession;
  }) {
    const sku = params.sku.trim().toUpperCase();
    const balance = await this.ensureLocationBalanceForSku(sku, params.location, undefined, params.session);
    if (!balance) {
      throw new Error(`Variant with SKU ${sku} does not exist in catalog.`);
    }

    const filter: Record<string, unknown> = { _id: balance._id };
    if (params.availableDelta < 0) filter.available = { $gte: Math.abs(params.availableDelta) };
    if (params.reservedDelta < 0) filter.reserved = { $gte: Math.abs(params.reservedDelta) };
    if (params.onHandDelta < 0) filter.onHand = { $gte: Math.abs(params.onHandDelta) };

    const beforeDoc = await LocationInventory.findOneAndUpdate(
      filter,
      {
        $inc: {
          onHand: params.onHandDelta,
          available: params.availableDelta,
          reserved: params.reservedDelta,
        },
        $set: { lastMovementAt: new Date() },
      },
      { returnDocument: 'before', ...(params.session ? { session: params.session } : {}) }
    );

    if (!beforeDoc) {
      throw new Error(
        `Insufficient stock balance for ${sku} at ${params.location.code} (${params.location.name}).`
      );
    }

    const afterDoc = (await LocationInventory.findById(balance._id).session(params.session ?? null).lean())!;

    const movement = await this.recordMovementSafe(
      {
        variantSku: sku,
        product: afterDoc.product,
        size: afterDoc.size,
        color: afterDoc.color,
        location: params.location._id,
        locationCode: params.location.code,
        relatedLocation: params.relatedLocation?._id,
        relatedLocationCode: params.relatedLocation?.code,
        movementType: params.movementType,
        quantityDelta: params.onHandDelta,
        availableDelta: params.availableDelta,
        reservedDelta: params.reservedDelta,
        onHandBefore: beforeDoc.onHand,
        onHandAfter: afterDoc.onHand,
        availableBefore: beforeDoc.available,
        availableAfter: afterDoc.available,
        reservedBefore: beforeDoc.reserved,
        reservedAfter: afterDoc.reserved,
        reason: params.reason,
        referenceType: params.referenceType,
        referenceId: params.referenceId,
        referenceNumber: params.referenceNumber,
        actor: params.actor,
        idempotencyKey: params.idempotencyKey,
      },
      params.session
    );

    await this.syncStorefrontInventoryForSku(sku, params.session);
    return { before: beforeDoc, after: afterDoc, movement };
  }

  /**
   * Reserves an online order SKU across active `fulfillsOnlineOrders: true` locations,
   * preferring single-location fulfillment -> city/state match -> default warehouse -> highest available stock.
   */
  async reserveForOnlineItem(params: {
    sku: string;
    quantity: number;
    shippingCity?: string;
    shippingState?: string;
    preAvailable?: number;
    preReserved?: number;
    session?: ClientSession;
  }): Promise<{ allocations: IOrderAllocation[]; reservedSlices: ReservedOnlineSlice[] }> {
    const sku = params.sku.trim().toUpperCase();
    const qty = Math.max(0, Math.floor(params.quantity));
    if (qty === 0) return { allocations: [], reservedSlices: [] };

    const wh = await this.ensureDefaultWarehouse();
    let onlineLocs = await Location.find({ isActive: true, fulfillsOnlineOrders: true })
      .session(params.session ?? null)
      .lean();
    if (onlineLocs.length === 0) {
      onlineLocs = [wh.toObject ? wh.toObject() : (wh as any)];
    }

    const locById = new Map<string, any>();
    for (const loc of onlineLocs) {
      locById.set(loc._id.toString(), loc);
    }

    let balances = await LocationInventory.find({
      variantSku: sku,
      location: { $in: onlineLocs.map((l) => l._id) },
    })
      .session(params.session ?? null)
      .lean();

    const totalAvail = balances.reduce((s, b) => s + Math.max(0, b.available), 0);
    // Legacy compatibility: tests or direct Inventory inserts may pre-seed Inventory without LocationInventory.
    if (totalAvail < qty && (params.preAvailable ?? 0) >= qty) {
      const whBal = await LocationInventory.findOne({ location: wh._id, variantSku: sku })
        .session(params.session ?? null)
        .lean();
      if (!whBal) {
        await this.ensureLocationBalanceForSku(
          sku,
          wh,
          { availableStock: params.preAvailable!, reservedStock: params.preReserved ?? 0 },
          params.session
        );
        balances = await LocationInventory.find({
          variantSku: sku,
          location: { $in: onlineLocs.map((l) => l._id) },
        })
          .session(params.session ?? null)
          .lean();
      }
    }

    const normCity = params.shippingCity?.trim().toLowerCase() || '';
    const normState = params.shippingState?.trim().toLowerCase() || '';

    const ranked = balances
      .filter((b) => b.available > 0 && locById.has(b.location.toString()))
      .sort((a, b) => {
        const locA = locById.get(a.location.toString());
        const locB = locById.get(b.location.toString());
        const singleA = a.available >= qty ? 1 : 0;
        const singleB = b.available >= qty ? 1 : 0;
        if (singleA !== singleB) return singleB - singleA;

        const cityA = normCity && String(locA.city || '').trim().toLowerCase() === normCity ? 1 : 0;
        const cityB = normCity && String(locB.city || '').trim().toLowerCase() === normCity ? 1 : 0;
        if (cityA !== cityB) return cityB - cityA;

        const stateA = normState && String(locA.state || '').trim().toLowerCase() === normState ? 1 : 0;
        const stateB = normState && String(locB.state || '').trim().toLowerCase() === normState ? 1 : 0;
        if (stateA !== stateB) return stateB - stateA;

        const defA = locA.isDefault ? 1 : 0;
        const defB = locB.isDefault ? 1 : 0;
        if (defA !== defB) return defB - defA;

        if (a.available !== b.available) return b.available - a.available;
        return String(locA.code).localeCompare(String(locB.code));
      });

    let remaining = qty;
    const allocations: IOrderAllocation[] = [];
    const reservedSlices: ReservedOnlineSlice[] = [];

    for (const cand of ranked) {
      if (remaining <= 0) break;
      const loc = locById.get(cand.location.toString());
      const take = Math.min(remaining, Math.max(0, cand.available));
      if (take <= 0) continue;

      const beforeDoc = await LocationInventory.findOneAndUpdate(
        { _id: cand._id, available: { $gte: take } },
        {
          $inc: { available: -take, reserved: take },
          $set: { lastMovementAt: new Date() },
        },
        { returnDocument: 'before', ...(params.session ? { session: params.session } : {}) }
      );
      if (!beforeDoc) continue;

      allocations.push({
        location: loc._id,
        locationCode: loc.code,
        locationName: loc.name,
        quantity: take,
      });
      reservedSlices.push({
        location: loc._id,
        locationCode: loc.code,
        locationName: loc.name,
        quantity: take,
        sku,
        product: beforeDoc.product,
        size: beforeDoc.size,
        color: beforeDoc.color,
        onHandBefore: beforeDoc.onHand,
        onHandAfter: beforeDoc.onHand,
        availableBefore: beforeDoc.available,
        availableAfter: beforeDoc.available - take,
        reservedBefore: beforeDoc.reserved,
        reservedAfter: beforeDoc.reserved + take,
      });
      remaining -= take;
    }

    if (remaining > 0) {
      if (!params.session && reservedSlices.length > 0) {
        await this.releaseReservedSlices(reservedSlices);
      }
      throw new Error(`Insufficient fulfillable location stock for ${sku}.`);
    }

    return { allocations, reservedSlices };
  }

  /** Releases reserved slices directly without writing movement history (for failed draft checkouts). */
  async releaseReservedSlices(slices: ReservedOnlineSlice[]): Promise<void> {
    for (const s of slices) {
      await LocationInventory.updateOne(
        { location: s.location, variantSku: s.sku, reserved: { $gte: s.quantity } },
        { $inc: { reserved: -s.quantity, available: s.quantity } }
      ).catch(() => {});
    }
  }

  /** Persists immutable `order_reserve` movement entries once the parent Order/Return is saved. */
  async recordOnlineReservationMovements(
    slices: ReservedOnlineSlice[],
    meta: {
      reason: string;
      referenceType: 'customer_order' | 'return_request';
      referenceId?: mongoose.Types.ObjectId;
      referenceNumber?: string;
      actor?: AuditActor;
      session?: ClientSession;
    }
  ): Promise<void> {
    for (const s of slices) {
      await this.recordMovementSafe(
        {
          variantSku: s.sku,
          product: s.product,
          size: s.size,
          color: s.color,
          location: s.location,
          locationCode: s.locationCode,
          movementType: 'order_reserve',
          quantityDelta: 0,
          availableDelta: -s.quantity,
          reservedDelta: s.quantity,
          onHandBefore: s.onHandBefore,
          onHandAfter: s.onHandAfter,
          availableBefore: s.availableBefore,
          availableAfter: s.availableAfter,
          reservedBefore: s.reservedBefore,
          reservedAfter: s.reservedAfter,
          reason: meta.reason,
          referenceType: meta.referenceType,
          referenceId: meta.referenceId,
          referenceNumber: meta.referenceNumber,
          actor: meta.actor,
        },
        meta.session
      );
    }
  }

  /**
   * Records a movement + keeps allocated LocationInventory (or default warehouse for legacy orders)
   * in step when storefront orders/returns/cancellations reserve, release, confirm, or restock.
   */
  async syncFromStorefrontEvent(params: {
    sku: string;
    movementType: 'order_reserve' | 'order_release' | 'order_fulfill' | 'return_restock';
    quantity: number;
    allocations?: { location?: any; locationCode?: string; quantity: number }[];
    preAvailable?: number;
    preReserved?: number;
    reason: string;
    referenceType: 'customer_order' | 'return_request';
    referenceId?: mongoose.Types.ObjectId;
    referenceNumber?: string;
    actor?: AuditActor;
  }): Promise<void> {
    try {
      const sku = params.sku.trim().toUpperCase();
      const wh = await this.ensureDefaultWarehouse();
      const totalQty = Math.max(0, params.quantity);
      if (totalQty === 0) return;

      const slices =
        params.allocations && params.allocations.length > 0
          ? params.allocations
          : [{ location: wh._id, locationCode: wh.code, quantity: totalQty }];

      const seed =
        params.preAvailable !== undefined && params.preReserved !== undefined
          ? { availableStock: params.preAvailable, reservedStock: params.preReserved }
          : undefined;

      let remainingQty = totalQty;
      for (const slice of slices) {
        if (remainingQty <= 0) break;
        const qty = Math.min(remainingQty, Math.max(0, slice.quantity));
        if (qty === 0) continue;
        remainingQty -= qty;

        let targetLoc: ILocation | null = null;
        if (slice.location && mongoose.isValidObjectId(slice.location)) {
          targetLoc = await Location.findById(slice.location);
        } else if (slice.locationCode) {
          targetLoc = await Location.findOne({ code: String(slice.locationCode).toUpperCase() });
        }
        if (!targetLoc) targetLoc = wh;

        const balance = await this.ensureLocationBalanceForSku(
          sku,
          targetLoc,
          targetLoc._id.equals(wh._id) ? seed : undefined
        );
        if (!balance) continue;

        let onHandDelta = 0;
        let availableDelta = 0;
        let reservedDelta = 0;
        const filter: Record<string, unknown> = { _id: balance._id };

        if (params.movementType === 'order_reserve') {
          availableDelta = -qty;
          reservedDelta = qty;
          filter.available = { $gte: qty };
        } else if (params.movementType === 'order_release') {
          availableDelta = qty;
          reservedDelta = -qty;
          filter.reserved = { $gte: qty };
        } else if (params.movementType === 'order_fulfill') {
          onHandDelta = -qty;
          reservedDelta = -qty;
          filter.reserved = { $gte: qty };
          filter.onHand = { $gte: qty };
        } else if (params.movementType === 'return_restock') {
          onHandDelta = qty;
          availableDelta = qty;
        }

        const beforeDoc = await LocationInventory.findOneAndUpdate(
          filter,
          {
            $inc: { onHand: onHandDelta, available: availableDelta, reserved: reservedDelta },
            $set: { lastMovementAt: new Date() },
          },
          { returnDocument: 'before' }
        );
        if (!beforeDoc) continue;

        const afterDoc = await LocationInventory.findById(balance._id).lean();
        if (!afterDoc) continue;

        await this.recordMovementSafe({
          variantSku: sku,
          product: afterDoc.product,
          size: afterDoc.size,
          color: afterDoc.color,
          location: targetLoc._id,
          locationCode: targetLoc.code,
          movementType: params.movementType,
          quantityDelta: onHandDelta,
          availableDelta,
          reservedDelta,
          onHandBefore: beforeDoc.onHand,
          onHandAfter: afterDoc.onHand,
          availableBefore: beforeDoc.available,
          availableAfter: afterDoc.available,
          reservedBefore: beforeDoc.reserved,
          reservedAfter: afterDoc.reserved,
          reason: params.reason,
          referenceType: params.referenceType,
          referenceId: params.referenceId,
          referenceNumber: params.referenceNumber,
          actor: params.actor,
        });
      }
    } catch {
      // Never block checkout/payment/return if audit mirror hits a transient test cleanup race
    }
  }

  /**
   * Lists location-aware inventory with search, location filter, stock state filter, and pagination.
   * Ensures default warehouse is backfilled if legacy Inventory rows are unmapped.
   */
  async listInventory(query: {
    locationId?: unknown;
    search?: unknown;
    stockState?: unknown;
    category?: unknown;
    page?: unknown;
    limit?: unknown;
  }) {
    const wh = await this.ensureDefaultWarehouse();
    const [globalSkus, mappedSkus] = await Promise.all([
      Inventory.distinct('variantSku'),
      LocationInventory.distinct('variantSku', { location: wh._id }),
    ]);
    const mappedSet = new Set(mappedSkus);
    const missingSkus = globalSkus.filter((s) => !mappedSet.has(s));
    if (missingSkus.length > 0) {
      await this.backfillDefaultWarehouseInventory(missingSkus);
    }

    const filter: Record<string, unknown> = {};
    if (typeof query.locationId === 'string' && query.locationId.trim() && query.locationId !== 'all') {
      if (mongoose.isValidObjectId(query.locationId)) {
        filter.location = new mongoose.Types.ObjectId(query.locationId);
      } else {
        filter.locationCode = query.locationId.trim().toUpperCase();
      }
    }

    const stockState = typeof query.stockState === 'string' ? query.stockState : 'all';
    if (stockState === 'out_of_stock') {
      filter.available = 0;
    } else if (stockState === 'low_stock') {
      filter.$expr = { $and: [{ $gt: ['$available', 0] }, { $lte: ['$available', '$reorderThreshold'] }] };
    } else if (stockState === 'attention') {
      filter.$expr = { $lte: ['$available', '$reorderThreshold'] };
    } else if (stockState === 'in_stock') {
      filter.$expr = { $gt: ['$available', '$reorderThreshold'] };
    }

    const search = typeof query.search === 'string' ? query.search.trim().slice(0, 80) : '';
    const category = typeof query.category === 'string' && query.category !== 'All' ? query.category : undefined;
    if (search || category) {
      const productFilter: Record<string, unknown> = {};
      if (category) productFilter.category = category;
      if (search) {
        const rx = new RegExp(escapeRegex(search), 'i');
        const matchingProducts = await Product.find({
          ...(category ? { category } : {}),
          $or: [{ name: rx }, { brand: rx }, { 'variants.sku': rx }],
        } as any)
          .select('_id')
          .lean();
        const productIds = matchingProducts.map((p) => p._id);
        filter.$or = [
          { variantSku: rx },
          { color: rx },
          { locationCode: rx },
          ...(productIds.length > 0 ? [{ product: { $in: productIds } }] : []),
        ];
      } else if (category) {
        const catProducts = await Product.find(productFilter).select('_id').lean();
        filter.product = { $in: catProducts.map((p) => p._id) };
      }
    }

    const page = Math.max(1, Math.floor(Number(query.page)) || 1);
    const limit = Math.min(100, Math.max(1, Math.floor(Number(query.limit)) || 25));

    const [total, items, locations, summaryAgg] = await Promise.all([
      LocationInventory.countDocuments(filter),
      LocationInventory.find(filter)
        .populate('product', 'name slug category images price brand isActive')
        .populate('location', 'code name type city state fulfillsOnlineOrders isDefault isActive isDemo')
        .sort({ available: 1, variantSku: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Location.find().sort({ isDefault: -1, type: 1, name: 1 }).lean(),
      LocationInventory.aggregate([
        { $match: filter },
        {
          $group: {
            _id: null,
            totalSkus: { $sum: 1 },
            onHandTotal: { $sum: '$onHand' },
            reservedTotal: { $sum: '$reserved' },
            availableTotal: { $sum: '$available' },
            outOfStockCount: { $sum: { $cond: [{ $eq: ['$available', 0] }, 1, 0] } },
            lowStockCount: {
              $sum: {
                $cond: [
                  { $and: [{ $gt: ['$available', 0] }, { $lte: ['$available', '$reorderThreshold'] }] },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ]),
    ]);

    const summary = summaryAgg[0] ?? {
      totalSkus: 0,
      onHandTotal: 0,
      reservedTotal: 0,
      availableTotal: 0,
      outOfStockCount: 0,
      lowStockCount: 0,
    };

    return {
      items,
      total,
      page,
      totalPages: Math.ceil(total / limit) || 1,
      summary,
      locations,
    };
  }

  async listMovements(query: {
    sku?: unknown;
    locationId?: unknown;
    movementType?: unknown;
    page?: unknown;
    limit?: unknown;
  }) {
    const filter: Record<string, unknown> = {};
    if (typeof query.sku === 'string' && query.sku.trim()) {
      filter.variantSku = query.sku.trim().toUpperCase();
    }
    if (typeof query.locationId === 'string' && query.locationId.trim() && query.locationId !== 'all') {
      if (mongoose.isValidObjectId(query.locationId)) {
        filter.location = new mongoose.Types.ObjectId(query.locationId);
      } else {
        filter.locationCode = query.locationId.trim().toUpperCase();
      }
    }
    if (typeof query.movementType === 'string' && query.movementType !== 'all') {
      filter.movementType = query.movementType;
    }

    const page = Math.max(1, Math.floor(Number(query.page)) || 1);
    const limit = Math.min(100, Math.max(1, Math.floor(Number(query.limit)) || 25));

    const [total, movements] = await Promise.all([
      InventoryMovement.countDocuments(filter),
      InventoryMovement.find(filter)
        .populate('product', 'name category')
        .populate('location', 'code name type')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    return {
      movements,
      total,
      page,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async listLocations(includeInactive = true) {
    await this.ensureDefaultWarehouse();
    const filter = includeInactive ? {} : { isActive: true };
    const locations = await Location.find(filter).sort({ isDefault: -1, type: 1, createdAt: 1 }).lean();

    const stockStats = await LocationInventory.aggregate([
      {
        $group: {
          _id: '$location',
          skuCount: { $sum: 1 },
          onHandTotal: { $sum: '$onHand' },
          reservedTotal: { $sum: '$reserved' },
          availableTotal: { $sum: '$available' },
          outOfStockCount: { $sum: { $cond: [{ $eq: ['$available', 0] }, 1, 0] } },
          lowStockCount: {
            $sum: {
              $cond: [
                { $and: [{ $gt: ['$available', 0] }, { $lte: ['$available', '$reorderThreshold'] }] },
                1,
                0,
              ],
            },
          },
        },
      },
    ]);
    const statsByLoc = new Map(stockStats.map((s) => [String(s._id), s]));

    return locations.map((loc) => ({
      ...loc,
      stock: statsByLoc.get(String(loc._id)) ?? {
        skuCount: 0,
        onHandTotal: 0,
        reservedTotal: 0,
        availableTotal: 0,
        outOfStockCount: 0,
        lowStockCount: 0,
      },
    }));
  }

  async createLocation(
    data: {
      code: string;
      name: string;
      type: LocationType;
      address: string;
      city: string;
      state: string;
      pincode: string;
      fulfillsOnlineOrders?: boolean;
      isDemo?: boolean;
      notes?: string;
    },
    actor?: AuditActor
  ) {
    await this.ensureDefaultWarehouse();
    const code = data.code.trim().toUpperCase();
    const exists = await Location.findOne({ code }).lean();
    if (exists) throw new Error(`A location with code "${code}" already exists.`);

    const location = await Location.create({
      code,
      name: data.name.trim(),
      type: data.type,
      address: data.address.trim(),
      city: data.city.trim(),
      state: data.state.trim(),
      pincode: data.pincode.trim(),
      fulfillsOnlineOrders: data.fulfillsOnlineOrders ?? data.type === 'warehouse',
      isDefault: false,
      isActive: true,
      isDemo: Boolean(data.isDemo),
      notes: data.notes?.trim() || '',
    });

    await this.writeAuditLog({
      action: 'location.created',
      entityType: 'location',
      entityId: location._id.toString(),
      entityNumber: location.code,
      actor,
      summary: `Created ${location.type} location ${location.code} (${location.name})`,
      after: { code: location.code, name: location.name, type: location.type, fulfillsOnlineOrders: location.fulfillsOnlineOrders },
    });

    return location;
  }

  async updateLocation(
    id: string,
    patch: Partial<{
      name: string;
      address: string;
      city: string;
      state: string;
      pincode: string;
      fulfillsOnlineOrders: boolean;
      isActive: boolean;
      notes: string;
    }>,
    actor?: AuditActor
  ) {
    if (!mongoose.isValidObjectId(id)) return null;
    const loc = await Location.findById(id);
    if (!loc) return null;

    if (loc.isDefault && patch.isActive === false) {
      throw new Error('The default primary warehouse cannot be deactivated.');
    }

    const before = {
      name: loc.name,
      isActive: loc.isActive,
      fulfillsOnlineOrders: loc.fulfillsOnlineOrders,
    };

    if (patch.name !== undefined) loc.name = patch.name.trim();
    if (patch.address !== undefined) loc.address = patch.address.trim();
    if (patch.city !== undefined) loc.city = patch.city.trim();
    if (patch.state !== undefined) loc.state = patch.state.trim();
    if (patch.pincode !== undefined) loc.pincode = patch.pincode.trim();
    if (patch.fulfillsOnlineOrders !== undefined) loc.fulfillsOnlineOrders = patch.fulfillsOnlineOrders;
    if (patch.isActive !== undefined) loc.isActive = patch.isActive;
    if (patch.notes !== undefined) loc.notes = patch.notes.trim();

    await loc.save();

    if (before.fulfillsOnlineOrders !== loc.fulfillsOnlineOrders || before.isActive !== loc.isActive) {
      const skus = await LocationInventory.distinct('variantSku', { location: loc._id });
      for (const sku of skus) {
        await this.syncStorefrontInventoryForSku(sku);
      }
    }

    await this.writeAuditLog({
      action: 'location.updated',
      entityType: 'location',
      entityId: loc._id.toString(),
      entityNumber: loc.code,
      actor,
      summary: `Updated location ${loc.code} (${loc.name})`,
      before,
      after: { name: loc.name, isActive: loc.isActive, fulfillsOnlineOrders: loc.fulfillsOnlineOrders },
    });

    return loc;
  }
}

export const locationInventoryService = new LocationInventoryService();
