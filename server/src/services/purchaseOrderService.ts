import crypto from 'crypto';
import mongoose from 'mongoose';
import { PurchaseOrder, IPurchaseOrder, IPurchaseOrderLine } from '../models/PurchaseOrder.js';
import { PurchaseOrderReceipt } from '../models/PurchaseOrderReceipt.js';
import { Supplier } from '../models/Supplier.js';
import { Location } from '../models/Location.js';
import { Product } from '../models/Product.js';
import { withIdempotency } from '../models/IdempotencyKey.js';
import { AuditActor, locationInventoryService } from './locationInventoryService.js';
import { stockAlertService } from './stockAlertService.js';
import { runInTransaction } from '../utils/transaction.js';

const escapeRegex = (v: string): string => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const makePoNumber = () => `PO-FTZ-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
const makeReceiptNumber = () => `POR-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

export class PurchaseOrderService {
  private async resolveLocation(locationId?: string) {
    const loc = locationId
      ? mongoose.isValidObjectId(locationId)
        ? await Location.findById(locationId)
        : await Location.findOne({ code: locationId.trim().toUpperCase() })
      : await locationInventoryService.ensureDefaultWarehouse();

    if (!loc || !loc.isActive) {
      throw new Error('Destination location was not found or is inactive.');
    }
    return loc;
  }

  private async resolvePoLines(
    inputLines: { sku: string; orderedQty: number; unitCost: number }[]
  ): Promise<{
    lines: IPurchaseOrderLine[];
    totalOrderedQty: number;
    subtotalCost: number;
  }> {
    const seen = new Set<string>();
    const cleanSkus = inputLines.map((l) => l.sku.trim().toUpperCase());
    for (const sku of cleanSkus) {
      if (seen.has(sku)) {
        throw new Error(`SKU ${sku} appears more than once on the purchase order. Combine quantities onto one line.`);
      }
      seen.add(sku);
    }

    const products = await Product.find({ 'variants.sku': { $in: cleanSkus } })
      .select('name variants')
      .lean();
    const bySku = new Map<string, { product: mongoose.Types.ObjectId; productName: string; variant: any }>();
    for (const p of products) {
      for (const v of p.variants) {
        bySku.set(v.sku.toUpperCase(), { product: p._id as mongoose.Types.ObjectId, productName: p.name, variant: v });
      }
    }

    const lines: IPurchaseOrderLine[] = [];
    let totalOrderedQty = 0;
    let subtotalCost = 0;

    for (const item of inputLines) {
      const sku = item.sku.trim().toUpperCase();
      const hit = bySku.get(sku);
      if (!hit) {
        throw new Error(`Variant SKU "${sku}" was not found in the Footzi catalog.`);
      }
      if (!Number.isInteger(item.orderedQty) || item.orderedQty < 1) {
        throw new Error(`Ordered quantity for ${sku} must be a positive whole number.`);
      }
      if (!Number.isInteger(item.unitCost) || item.unitCost < 0) {
        throw new Error(`Unit cost for ${sku} must be a non-negative integer (INR).`);
      }

      const lineTotal = item.orderedQty * item.unitCost;
      totalOrderedQty += item.orderedQty;
      subtotalCost += lineTotal;

      lines.push({
        product: hit.product,
        productName: hit.productName,
        sku,
        size: hit.variant.size,
        color: hit.variant.color,
        orderedQty: item.orderedQty,
        receivedQty: 0,
        damagedQty: 0,
        unitCost: item.unitCost,
        lineTotal,
      });
    }

    return { lines, totalOrderedQty, subtotalCost };
  }

  async listPurchaseOrders(query: {
    status?: unknown;
    supplierId?: unknown;
    search?: unknown;
    page?: unknown;
    limit?: unknown;
  }) {
    const filter: Record<string, unknown> = {};
    if (typeof query.status === 'string' && query.status !== 'all') {
      filter.status = query.status;
    }
    if (typeof query.supplierId === 'string' && mongoose.isValidObjectId(query.supplierId)) {
      filter.supplier = new mongoose.Types.ObjectId(query.supplierId);
    }
    if (typeof query.search === 'string' && query.search.trim()) {
      const rx = new RegExp(escapeRegex(query.search.trim().slice(0, 60)), 'i');
      filter.$or = [
        { poNumber: rx },
        { 'supplierSnapshot.name': rx },
        { 'supplierSnapshot.code': rx },
        { 'lines.sku': rx },
        { 'lines.productName': rx },
      ];
    }

    const page = Math.max(1, Math.floor(Number(query.page)) || 1);
    const limit = Math.min(100, Math.max(1, Math.floor(Number(query.limit)) || 20));

    const [total, purchaseOrders] = await Promise.all([
      PurchaseOrder.countDocuments(filter),
      PurchaseOrder.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    return {
      purchaseOrders,
      total,
      page,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async getPurchaseOrderById(id: string) {
    if (!mongoose.isValidObjectId(id)) return null;
    const [po, receipts] = await Promise.all([
      PurchaseOrder.findById(id).lean(),
      PurchaseOrderReceipt.find({ purchaseOrder: id }).sort({ receivedAt: -1 }).lean(),
    ]);
    if (!po) return null;
    return { ...po, receipts };
  }

  async createDraft(
    data: {
      supplierId: string;
      destinationLocationId?: string;
      expectedDate?: string | null;
      notes?: string;
      lines: { sku: string; orderedQty: number; unitCost: number }[];
    },
    actor?: AuditActor
  ): Promise<IPurchaseOrder> {
    if (!mongoose.isValidObjectId(data.supplierId)) {
      throw new Error('Select a valid supplier.');
    }
    const supplier = await Supplier.findById(data.supplierId);
    if (!supplier || !supplier.isActive) {
      throw new Error('Supplier not found or inactive.');
    }

    const location = await this.resolveLocation(data.destinationLocationId);
    const { lines, totalOrderedQty, subtotalCost } = await this.resolvePoLines(data.lines);

    let expectedDate: Date | undefined;
    if (data.expectedDate) {
      expectedDate = new Date(data.expectedDate);
      if (Number.isNaN(expectedDate.getTime())) {
        throw new Error('Expected delivery date is invalid.');
      }
    }

    const po = await PurchaseOrder.create({
      poNumber: makePoNumber(),
      supplier: supplier._id,
      supplierSnapshot: {
        name: supplier.name,
        code: supplier.code,
        contactPerson: supplier.contactPerson,
        email: supplier.email,
        phone: supplier.phone,
        address: supplier.address,
        city: supplier.city,
        state: supplier.state,
      },
      destinationLocation: location._id,
      locationSnapshot: {
        code: location.code,
        name: location.name,
        type: location.type,
      },
      status: 'draft',
      expectedDate,
      lines,
      totalOrderedQty,
      totalReceivedQty: 0,
      totalDamagedQty: 0,
      subtotalCost,
      notes: data.notes?.trim() || '',
      submissionMode: 'internal_record',
      createdBy: actor?.email,
    });

    await locationInventoryService.writeAuditLog({
      action: 'purchase_order.created',
      entityType: 'purchase_order',
      entityId: po._id.toString(),
      entityNumber: po.poNumber,
      actor,
      summary: `Created draft PO ${po.poNumber} for ${supplier.code} (${totalOrderedQty} pairs, ₹${subtotalCost})`,
      after: { status: 'draft', totalOrderedQty, subtotalCost, destination: location.code },
    });

    return po;
  }

  async updateDraft(
    id: string,
    patch: {
      supplierId?: string;
      destinationLocationId?: string;
      expectedDate?: string | null;
      notes?: string;
      lines?: { sku: string; orderedQty: number; unitCost: number }[];
    },
    actor?: AuditActor
  ): Promise<IPurchaseOrder> {
    if (!mongoose.isValidObjectId(id)) {
      throw new Error('Purchase order not found.');
    }
    const existing = await PurchaseOrder.findById(id);
    if (!existing) throw new Error('Purchase order not found.');
    if (existing.status !== 'draft') {
      throw new Error(`Only draft purchase orders can be edited (current status: ${existing.status}).`);
    }

    const $set: Record<string, unknown> = {};

    if (patch.supplierId) {
      if (!mongoose.isValidObjectId(patch.supplierId)) throw new Error('Select a valid supplier.');
      const supplier = await Supplier.findById(patch.supplierId);
      if (!supplier || !supplier.isActive) throw new Error('Supplier not found or inactive.');
      $set.supplier = supplier._id;
      $set.supplierSnapshot = {
        name: supplier.name,
        code: supplier.code,
        contactPerson: supplier.contactPerson,
        email: supplier.email,
        phone: supplier.phone,
        address: supplier.address,
        city: supplier.city,
        state: supplier.state,
      };
    }

    if (patch.destinationLocationId) {
      const loc = await this.resolveLocation(patch.destinationLocationId);
      $set.destinationLocation = loc._id;
      $set.locationSnapshot = { code: loc.code, name: loc.name, type: loc.type };
    }

    if (patch.expectedDate !== undefined) {
      if (patch.expectedDate === null || patch.expectedDate === '') {
        $set.expectedDate = undefined;
      } else {
        const d = new Date(patch.expectedDate);
        if (Number.isNaN(d.getTime())) throw new Error('Expected delivery date is invalid.');
        $set.expectedDate = d;
      }
    }

    if (patch.notes !== undefined) {
      $set.notes = patch.notes.trim();
    }

    if (patch.lines) {
      const resolved = await this.resolvePoLines(patch.lines);
      $set.lines = resolved.lines;
      $set.totalOrderedQty = resolved.totalOrderedQty;
      $set.subtotalCost = resolved.subtotalCost;
    }

    const updated = await PurchaseOrder.findOneAndUpdate(
      { _id: existing._id, status: 'draft' },
      { $set },
      { returnDocument: 'after' }
    );
    if (!updated) {
      throw new Error('This purchase order is no longer a draft.');
    }

    await locationInventoryService.writeAuditLog({
      action: 'purchase_order.updated',
      entityType: 'purchase_order',
      entityId: updated._id.toString(),
      entityNumber: updated.poNumber,
      actor,
      summary: `Updated draft PO ${updated.poNumber}`,
    });

    return updated;
  }

  /**
   * Transitions draft -> submitted. Recorded internally only (never sends external supplier email).
   * Does not increase stock; receiving goods increases stock.
   */
  async submit(id: string, actor?: AuditActor, idempotencyKey?: string) {
    if (!mongoose.isValidObjectId(id)) throw new Error('Purchase order not found.');

    const { result } = await withIdempotency(`po-submit:${id}`, idempotencyKey, async () => {
      const po = await PurchaseOrder.findOneAndUpdate(
        { _id: id, status: 'draft' },
        {
          $set: {
            status: 'submitted',
            submittedAt: new Date(),
            submittedBy: actor?.email,
          },
        },
        { returnDocument: 'after' }
      );

      if (!po) {
        const current = await PurchaseOrder.findById(id).lean();
        if (!current) throw new Error('Purchase order not found.');
        throw new Error(`Purchase order ${current.poNumber} is already ${current.status} and cannot be submitted.`);
      }

      await locationInventoryService.writeAuditLog({
        action: 'purchase_order.submitted',
        entityType: 'purchase_order',
        entityId: po._id.toString(),
        entityNumber: po.poNumber,
        actor,
        summary: `Internally submitted PO ${po.poNumber} to ${po.supplierSnapshot.code} (no automatic supplier email transmitted)`,
        before: { status: 'draft' },
        after: { status: 'submitted', submittedAt: po.submittedAt },
      });

      return po;
    });

    return result;
  }

  async cancel(id: string, reason?: string, actor?: AuditActor) {
    if (!mongoose.isValidObjectId(id)) throw new Error('Purchase order not found.');

    const po = await PurchaseOrder.findOneAndUpdate(
      { _id: id, status: { $in: ['draft', 'submitted'] }, totalReceivedQty: 0, totalDamagedQty: 0 },
      {
        $set: {
          status: 'cancelled',
          cancelledAt: new Date(),
          cancelledBy: actor?.email,
          cancelReason: reason?.trim() || 'Cancelled by operations owner',
        },
      },
      { returnDocument: 'after' }
    );

    if (!po) {
      const current = await PurchaseOrder.findById(id).lean();
      if (!current) throw new Error('Purchase order not found.');
      throw new Error(
        `Purchase order ${current.poNumber} in '${current.status}' state cannot be cancelled (only unreceived draft or submitted POs can be cancelled).`
      );
    }

    await locationInventoryService.writeAuditLog({
      action: 'purchase_order.cancelled',
      entityType: 'purchase_order',
      entityId: po._id.toString(),
      entityNumber: po.poNumber,
      actor,
      summary: `Cancelled PO ${po.poNumber}: ${po.cancelReason}`,
      after: { status: 'cancelled' },
    });

    return po;
  }

  /**
   * Records a partial or full shipment receipt against a submitted / partially_received PO.
   * Only good received quantities increase LocationInventory at the selected location.
   * Rejects over-receipt beyond remaining ordered quantities and deduplicates retries via idempotencyKey.
   */
  async receive(
    id: string,
    data: {
      locationId?: string;
      notes?: string;
      idempotencyKey?: string;
      lines: { sku: string; receivedQty: number; damagedQty?: number; note?: string }[];
    },
    actor?: AuditActor
  ) {
    if (!mongoose.isValidObjectId(id)) throw new Error('Purchase order not found.');

    const { result, replayed } = await withIdempotency(`po-receive:${id}`, data.idempotencyKey, async () => {
      const po = await PurchaseOrder.findById(id);
      if (!po) throw new Error('Purchase order not found.');
      if (!['submitted', 'partially_received'].includes(po.status)) {
        throw new Error(`Purchase order ${po.poNumber} in '${po.status}' state cannot receive shipments.`);
      }

      const targetLoc = await this.resolveLocation(data.locationId || po.destinationLocation.toString());

      const incomingBySku = new Map<string, { receivedQty: number; damagedQty: number; note?: string }>();
      for (const item of data.lines) {
        const sku = item.sku.trim().toUpperCase();
        if (incomingBySku.has(sku)) {
          throw new Error(`Duplicate SKU "${sku}" in receiving payload.`);
        }
        const rec = item.receivedQty ?? 0;
        const dmg = item.damagedQty ?? 0;
        if (!Number.isInteger(rec) || rec < 0 || !Number.isInteger(dmg) || dmg < 0) {
          throw new Error(`Quantities for ${sku} must be non-negative whole numbers.`);
        }
        incomingBySku.set(sku, { receivedQty: rec, damagedQty: dmg, note: item.note?.trim() });
      }

      const poLineSkus = new Set(po.lines.map((l) => l.sku.toUpperCase()));
      for (const sku of incomingBySku.keys()) {
        if (!poLineSkus.has(sku)) {
          throw new Error(`SKU "${sku}" is not on purchase order ${po.poNumber}.`);
        }
      }

      let incomingTotalGood = 0;
      let incomingTotalDamaged = 0;
      const receiptLines: {
        sku: string;
        productName: string;
        size: any;
        color: string;
        receivedQty: number;
        damagedQty: number;
        note?: string;
      }[] = [];

      const plainLines = po.toObject().lines;
      const updatedLines = plainLines.map((line) => {
        const inc = incomingBySku.get(line.sku.toUpperCase());
        if (!inc || (inc.receivedQty === 0 && inc.damagedQty === 0)) {
          return { ...line };
        }
        const accountedSoFar = line.receivedQty + line.damagedQty;
        const remaining = line.orderedQty - accountedSoFar;
        const incomingAccounted = inc.receivedQty + inc.damagedQty;

        if (incomingAccounted > remaining) {
          throw new Error(
            `Cannot receive ${incomingAccounted} units for ${line.sku}: only ${remaining} unit(s) remaining on ${po.poNumber}.`
          );
        }

        incomingTotalGood += inc.receivedQty;
        incomingTotalDamaged += inc.damagedQty;
        receiptLines.push({
          sku: line.sku,
          productName: line.productName,
          size: line.size,
          color: line.color,
          receivedQty: inc.receivedQty,
          damagedQty: inc.damagedQty,
          note: inc.note,
        });

        return {
          ...line,
          receivedQty: line.receivedQty + inc.receivedQty,
          damagedQty: line.damagedQty + inc.damagedQty,
        };
      });

      if (incomingTotalGood + incomingTotalDamaged <= 0) {
        throw new Error('Enter at least one received or damaged quantity greater than zero.');
      }

      const nextTotalReceived = updatedLines.reduce((s, l) => s + l.receivedQty, 0);
      const nextTotalDamaged = updatedLines.reduce((s, l) => s + l.damagedQty, 0);
      const allComplete = updatedLines.every((l) => l.receivedQty + l.damagedQty >= l.orderedQty);
      const nextStatus = allComplete ? 'received' : 'partially_received';

      const { updatedPo, receipt, movements } = await runInTransaction(async (session) => {
        // Optimistic atomic transition: guards against concurrent receive races
        const txPo = await PurchaseOrder.findOneAndUpdate(
          {
            _id: po._id,
            status: po.status,
            totalReceivedQty: po.totalReceivedQty,
            totalDamagedQty: po.totalDamagedQty,
          },
          {
            $set: {
              lines: updatedLines,
              totalReceivedQty: nextTotalReceived,
              totalDamagedQty: nextTotalDamaged,
              status: nextStatus,
              ...(allComplete ? { receivedAt: new Date() } : {}),
            },
          },
          { returnDocument: 'after', ...(session ? { session } : {}) }
        );

        if (!txPo) {
          throw new Error('This purchase order was updated concurrently. Please refresh and try again.');
        }

        const [txReceipt] = await PurchaseOrderReceipt.create(
          [
            {
              receiptNumber: makeReceiptNumber(),
              purchaseOrder: txPo._id,
              poNumber: txPo.poNumber,
              location: targetLoc._id,
              locationCode: targetLoc.code,
              idempotencyKey: data.idempotencyKey?.trim() || undefined,
              notes: data.notes?.trim() || '',
              receivedBy: actor?.email,
              receivedAt: new Date(),
              lines: receiptLines,
            },
          ],
          session ? { session } : undefined
        );

        const txMovements = [];
        for (const rl of receiptLines) {
          if (rl.receivedQty > 0) {
            const mut = await locationInventoryService.applyLocationStockMutation({
              location: targetLoc,
              sku: rl.sku,
              onHandDelta: rl.receivedQty,
              availableDelta: rl.receivedQty,
              reservedDelta: 0,
              movementType: 'po_receipt',
              reason: `PO receipt ${txReceipt.receiptNumber} (${txPo.poNumber})${rl.note ? `: ${rl.note}` : ''}`,
              referenceType: 'purchase_order',
              referenceId: txPo._id as mongoose.Types.ObjectId,
              referenceNumber: txPo.poNumber,
              actor,
              idempotencyKey: `po-rcpt:${txReceipt._id}:${rl.sku}`,
              session,
            });
            txMovements.push(mut.movement);
          }
        }
        return { updatedPo: txPo, receipt: txReceipt, movements: txMovements };
      });

      if (incomingTotalGood > 0 && targetLoc.fulfillsOnlineOrders) {
        const restockedSkus = receiptLines.filter((rl) => rl.receivedQty > 0).map((rl) => rl.sku);
        void stockAlertService.sweep(restockedSkus).catch(() => {});
      }

      await locationInventoryService.writeAuditLog({
        action: 'purchase_order.received',
        entityType: 'purchase_order',
        entityId: updatedPo._id.toString(),
        entityNumber: updatedPo.poNumber,
        actor,
        summary: `Received ${incomingTotalGood} good${incomingTotalDamaged > 0 ? ` (${incomingTotalDamaged} damaged)` : ''} pairs on ${updatedPo.poNumber} at ${targetLoc.code} [${receipt.receiptNumber}]`,
        before: { status: po.status, totalReceivedQty: po.totalReceivedQty },
        after: { status: updatedPo.status, totalReceivedQty: updatedPo.totalReceivedQty, location: targetLoc.code },
      });

      return { purchaseOrder: updatedPo, receipt, movementsCount: movements.length };
    });

    return { ...result, replayed };
  }
}

export const purchaseOrderService = new PurchaseOrderService();
