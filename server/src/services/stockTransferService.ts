import crypto from 'crypto';
import mongoose from 'mongoose';
import { StockTransfer, IStockTransfer, IStockTransferLine } from '../models/StockTransfer.js';
import { StockTransferReceipt } from '../models/StockTransferReceipt.js';
import { Location } from '../models/Location.js';
import { Product } from '../models/Product.js';
import { InventoryMovement } from '../models/InventoryMovement.js';
import { withIdempotency } from '../models/IdempotencyKey.js';
import { AuditActor, locationInventoryService } from './locationInventoryService.js';
import { stockAlertService } from './stockAlertService.js';
import { runInTransaction } from '../utils/transaction.js';

const escapeRegex = (v: string): string => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const makeTransferNumber = () => `TRF-FTZ-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
const makeReceiptNumber = () => `TRR-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

export class StockTransferService {
  private async resolveLocation(idOrCode: string) {
    const loc = mongoose.isValidObjectId(idOrCode)
      ? await Location.findById(idOrCode)
      : await Location.findOne({ code: idOrCode.trim().toUpperCase() });
    if (!loc || !loc.isActive) {
      throw new Error(`Location "${idOrCode}" was not found or is inactive.`);
    }
    return loc;
  }

  async listTransfers(query: { status?: unknown; locationId?: unknown; search?: unknown; page?: unknown; limit?: unknown }) {
    const filter: Record<string, unknown> = {};
    if (typeof query.status === 'string' && query.status !== 'all') {
      filter.status = query.status;
    }
    if (typeof query.locationId === 'string' && mongoose.isValidObjectId(query.locationId)) {
      const locId = new mongoose.Types.ObjectId(query.locationId);
      filter.$or = [{ fromLocation: locId }, { toLocation: locId }];
    }
    if (typeof query.search === 'string' && query.search.trim()) {
      const rx = new RegExp(escapeRegex(query.search.trim().slice(0, 60)), 'i');
      filter.$and = [
        ...(Array.isArray(filter.$and) ? (filter.$and as any[]) : []),
        {
          $or: [
            { transferNumber: rx },
            { 'fromLocationSnapshot.code': rx },
            { 'toLocationSnapshot.code': rx },
            { 'lines.sku': rx },
            { reason: rx },
          ],
        },
      ];
    }

    const page = Math.max(1, Math.floor(Number(query.page)) || 1);
    const limit = Math.min(100, Math.max(1, Math.floor(Number(query.limit)) || 20));

    const [total, transfers] = await Promise.all([
      StockTransfer.countDocuments(filter),
      StockTransfer.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    return {
      transfers,
      total,
      page,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async getTransferById(id: string) {
    if (!mongoose.isValidObjectId(id)) return null;
    const [transfer, receipts] = await Promise.all([
      StockTransfer.findById(id).lean(),
      StockTransferReceipt.find({ stockTransfer: id }).sort({ receivedAt: -1 }).lean(),
    ]);
    if (!transfer) return null;
    return { ...transfer, receipts };
  }

  async createDraft(
    data: {
      fromLocationId: string;
      toLocationId: string;
      reason: string;
      notes?: string;
      lines: { sku: string; requestedQty: number }[];
    },
    actor?: AuditActor
  ): Promise<IStockTransfer> {
    const [fromLoc, toLoc] = await Promise.all([
      this.resolveLocation(data.fromLocationId),
      this.resolveLocation(data.toLocationId),
    ]);

    if (fromLoc._id.toString() === toLoc._id.toString()) {
      throw new Error('Source and destination locations must be different.');
    }

    const seen = new Set<string>();
    const cleanSkus = data.lines.map((l) => l.sku.trim().toUpperCase());
    for (const sku of cleanSkus) {
      if (seen.has(sku)) throw new Error(`Duplicate SKU "${sku}" in transfer request.`);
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

    const lines: IStockTransferLine[] = [];
    let totalRequestedQty = 0;

    for (const item of data.lines) {
      const sku = item.sku.trim().toUpperCase();
      const hit = bySku.get(sku);
      if (!hit) throw new Error(`Variant SKU "${sku}" does not exist.`);
      if (!Number.isInteger(item.requestedQty) || item.requestedQty < 1) {
        throw new Error(`Requested quantity for ${sku} must be at least 1.`);
      }

      totalRequestedQty += item.requestedQty;
      lines.push({
        product: hit.product,
        productName: hit.productName,
        sku,
        size: hit.variant.size,
        color: hit.variant.color,
        requestedQty: item.requestedQty,
        dispatchedQty: 0,
        receivedQty: 0,
        damagedQty: 0,
        missingQty: 0,
      });
    }

    const transfer = await StockTransfer.create({
      transferNumber: makeTransferNumber(),
      fromLocation: fromLoc._id,
      fromLocationSnapshot: { code: fromLoc.code, name: fromLoc.name, type: fromLoc.type },
      toLocation: toLoc._id,
      toLocationSnapshot: { code: toLoc.code, name: toLoc.name, type: toLoc.type },
      status: 'draft',
      reason: data.reason.trim(),
      notes: data.notes?.trim() || '',
      lines,
      totalRequestedQty,
      createdBy: actor?.email,
    });

    await locationInventoryService.writeAuditLog({
      action: 'stock_transfer.created',
      entityType: 'stock_transfer',
      entityId: transfer._id.toString(),
      entityNumber: transfer.transferNumber,
      actor,
      summary: `Created draft transfer ${transfer.transferNumber} (${fromLoc.code} -> ${toLoc.code}, ${totalRequestedQty} pairs)`,
      after: { status: 'draft', totalRequestedQty },
    });

    return transfer;
  }

  /**
   * Approves a draft transfer and atomically reserves transferable stock at the source location.
   */
  async approve(id: string, actor?: AuditActor, idempotencyKey?: string) {
    if (!mongoose.isValidObjectId(id)) throw new Error('Stock transfer not found.');

    const { result, replayed } = await withIdempotency(`transfer-approve:${id}`, idempotencyKey, async () => {
      const claimed = await StockTransfer.findOneAndUpdate(
        { _id: id, status: 'draft' },
        {
          $set: {
            status: 'approved',
            approvedAt: new Date(),
            approvedBy: actor?.email,
          },
        },
        { returnDocument: 'after' }
      );

      if (!claimed) {
        const current = await StockTransfer.findById(id).lean();
        if (!current) throw new Error('Stock transfer not found.');
        throw new Error(`Transfer ${current.transferNumber} is '${current.status}' and cannot be approved.`);
      }

      const fromLoc = await Location.findById(claimed.fromLocation);
      if (!fromLoc || !fromLoc.isActive) {
        await StockTransfer.updateOne({ _id: claimed._id }, { $set: { status: 'draft' }, $unset: { approvedAt: '', approvedBy: '' } });
        throw new Error('Source location is inactive or missing.');
      }

      const reservedLines: { sku: string; qty: number }[] = [];
      try {
        for (const line of claimed.lines) {
          await locationInventoryService.applyLocationStockMutation({
            location: fromLoc,
            sku: line.sku,
            onHandDelta: 0,
            availableDelta: -line.requestedQty,
            reservedDelta: line.requestedQty,
            movementType: 'transfer_reserve',
            reason: `Reserved for outbound transfer ${claimed.transferNumber} to ${claimed.toLocationSnapshot.code}`,
            referenceType: 'stock_transfer',
            referenceId: claimed._id as mongoose.Types.ObjectId,
            referenceNumber: claimed.transferNumber,
            relatedLocation: { _id: claimed.toLocation, code: claimed.toLocationSnapshot.code } as any,
            actor,
          });
          reservedLines.push({ sku: line.sku, qty: line.requestedQty });
        }
      } catch (err) {
        // Roll back any partial reservations and restore draft status
        for (const rl of reservedLines) {
          await locationInventoryService
            .applyLocationStockMutation({
              location: fromLoc,
              sku: rl.sku,
              onHandDelta: 0,
              availableDelta: rl.qty,
              reservedDelta: -rl.qty,
              movementType: 'transfer_release',
              reason: `Rolled back reservation after failed approval on ${claimed.transferNumber}`,
              referenceType: 'stock_transfer',
              referenceId: claimed._id as mongoose.Types.ObjectId,
              referenceNumber: claimed.transferNumber,
              actor,
            })
            .catch(() => {});
        }
        await StockTransfer.updateOne(
          { _id: claimed._id, status: 'approved' },
          { $set: { status: 'draft' }, $unset: { approvedAt: '', approvedBy: '' } }
        );
        throw err;
      }

      await locationInventoryService.writeAuditLog({
        action: 'stock_transfer.approved',
        entityType: 'stock_transfer',
        entityId: claimed._id.toString(),
        entityNumber: claimed.transferNumber,
        actor,
        summary: `Approved transfer ${claimed.transferNumber} and reserved ${claimed.totalRequestedQty} pairs at ${fromLoc.code}`,
        before: { status: 'draft' },
        after: { status: 'approved' },
      });

      return claimed;
    });

    return { transfer: result, replayed };
  }

  /**
   * Dispatches an approved transfer: deducts reserved & on-hand stock from source location
   * without adding it to destination yet (in-transit stock is not sellable at either location).
   */
  async dispatch(id: string, actor?: AuditActor, idempotencyKey?: string) {
    if (!mongoose.isValidObjectId(id)) throw new Error('Stock transfer not found.');

    const { result, replayed } = await withIdempotency(`transfer-dispatch:${id}`, idempotencyKey, async () => {
      const existing = await StockTransfer.findById(id);
      if (!existing) throw new Error('Stock transfer not found.');
      if (existing.status !== 'approved') {
        throw new Error(`Transfer ${existing.transferNumber} in '${existing.status}' state cannot be dispatched (approve first).`);
      }

      const fromLoc = await Location.findById(existing.fromLocation);
      if (!fromLoc) throw new Error('Source location missing.');

      const dispatchedLines = existing.toObject().lines.map((l) => ({ ...l, dispatchedQty: l.requestedQty }));
      const totalDispatchedQty = dispatchedLines.reduce((s, l) => s + l.dispatchedQty, 0);

      const claimed = await runInTransaction(async (session) => {
        const txClaimed = await StockTransfer.findOneAndUpdate(
          { _id: existing._id, status: 'approved' },
          {
            $set: {
              status: 'dispatched',
              lines: dispatchedLines,
              totalDispatchedQty,
              dispatchedAt: new Date(),
              dispatchedBy: actor?.email,
            },
          },
          { returnDocument: 'after', ...(session ? { session } : {}) }
        );

        if (!txClaimed) {
          throw new Error('This stock transfer was just updated by someone else. Refresh and try again.');
        }

        for (const line of txClaimed.lines) {
          await locationInventoryService.applyLocationStockMutation({
            location: fromLoc,
            sku: line.sku,
            onHandDelta: -line.dispatchedQty,
            availableDelta: 0,
            reservedDelta: -line.dispatchedQty,
            movementType: 'transfer_out',
            reason: `Dispatched transfer ${txClaimed.transferNumber} to ${txClaimed.toLocationSnapshot.code}`,
            referenceType: 'stock_transfer',
            referenceId: txClaimed._id as mongoose.Types.ObjectId,
            referenceNumber: txClaimed.transferNumber,
            relatedLocation: { _id: txClaimed.toLocation, code: txClaimed.toLocationSnapshot.code } as any,
            actor,
            idempotencyKey: `trf-out:${txClaimed._id}:${line.sku}`,
            session,
          });
        }
        return txClaimed;
      });

      await locationInventoryService.writeAuditLog({
        action: 'stock_transfer.dispatched',
        entityType: 'stock_transfer',
        entityId: claimed._id.toString(),
        entityNumber: claimed.transferNumber,
        actor,
        summary: `Dispatched ${totalDispatchedQty} pairs from ${fromLoc.code} to ${claimed.toLocationSnapshot.code} (${claimed.transferNumber})`,
        before: { status: 'approved' },
        after: { status: 'dispatched', totalDispatchedQty },
      });

      return claimed;
    });

    return { transfer: result, replayed };
  }

  /**
   * Receives dispatched stock at the destination location (partially or in full).
   * Only undamaged receivedQty increases destination stock; damaged/missing units are logged for reconciliation.
   */
  async receive(
    id: string,
    data: {
      notes?: string;
      idempotencyKey?: string;
      lines: { sku: string; receivedQty: number; damagedQty?: number; missingQty?: number; discrepancyNote?: string }[];
    },
    actor?: AuditActor
  ) {
    if (!mongoose.isValidObjectId(id)) throw new Error('Stock transfer not found.');

    const { result, replayed } = await withIdempotency(`transfer-receive:${id}`, data.idempotencyKey, async () => {
      const transfer = await StockTransfer.findById(id);
      if (!transfer) throw new Error('Stock transfer not found.');
      if (!['dispatched', 'partially_received'].includes(transfer.status)) {
        throw new Error(`Transfer ${transfer.transferNumber} in '${transfer.status}' state cannot be received.`);
      }

      const [fromLoc, toLoc] = await Promise.all([
        Location.findById(transfer.fromLocation),
        Location.findById(transfer.toLocation),
      ]);
      if (!toLoc || !toLoc.isActive) throw new Error('Destination location was not found or is inactive.');

      const incomingBySku = new Map<
        string,
        { receivedQty: number; damagedQty: number; missingQty: number; discrepancyNote?: string }
      >();
      for (const item of data.lines) {
        const sku = item.sku.trim().toUpperCase();
        if (incomingBySku.has(sku)) throw new Error(`Duplicate SKU "${sku}" in transfer receipt.`);
        const receivedQty = item.receivedQty ?? 0;
        const damagedQty = item.damagedQty ?? 0;
        const missingQty = item.missingQty ?? 0;
        if (
          !Number.isInteger(receivedQty) ||
          receivedQty < 0 ||
          !Number.isInteger(damagedQty) ||
          damagedQty < 0 ||
          !Number.isInteger(missingQty) ||
          missingQty < 0
        ) {
          throw new Error(`Quantities for ${sku} must be non-negative whole numbers.`);
        }
        incomingBySku.set(sku, {
          receivedQty,
          damagedQty,
          missingQty,
          discrepancyNote: item.discrepancyNote?.trim(),
        });
      }

      const lineSkus = new Set(transfer.lines.map((l) => l.sku.toUpperCase()));
      for (const sku of incomingBySku.keys()) {
        if (!lineSkus.has(sku)) throw new Error(`SKU "${sku}" is not part of transfer ${transfer.transferNumber}.`);
      }

      let incomingGood = 0;
      let incomingDamaged = 0;
      let incomingMissing = 0;
      const receiptLines: {
        sku: string;
        productName: string;
        size: any;
        color: string;
        receivedQty: number;
        damagedQty: number;
        missingQty: number;
        note?: string;
      }[] = [];

      const updatedLines = transfer.toObject().lines.map((line) => {
        const inc = incomingBySku.get(line.sku.toUpperCase());
        if (!inc || inc.receivedQty + inc.damagedQty + inc.missingQty === 0) {
          return { ...line };
        }
        const accountedBefore = line.receivedQty + line.damagedQty + line.missingQty;
        const remaining = line.dispatchedQty - accountedBefore;
        const incomingTotal = inc.receivedQty + inc.damagedQty + inc.missingQty;

        if (incomingTotal > remaining) {
          throw new Error(
            `Cannot reconcile ${incomingTotal} units for ${line.sku}: only ${remaining} unit(s) remain in transit.`
          );
        }

        incomingGood += inc.receivedQty;
        incomingDamaged += inc.damagedQty;
        incomingMissing += inc.missingQty;
        receiptLines.push({
          sku: line.sku,
          productName: line.productName,
          size: line.size,
          color: line.color,
          receivedQty: inc.receivedQty,
          damagedQty: inc.damagedQty,
          missingQty: inc.missingQty,
          note: inc.discrepancyNote,
        });

        const notes = [line.discrepancyNote, inc.discrepancyNote].filter(Boolean).join('; ');
        return {
          ...line,
          receivedQty: line.receivedQty + inc.receivedQty,
          damagedQty: line.damagedQty + inc.damagedQty,
          missingQty: line.missingQty + inc.missingQty,
          ...(notes ? { discrepancyNote: notes.slice(0, 300) } : {}),
        };
      });

      if (incomingGood + incomingDamaged + incomingMissing <= 0) {
        throw new Error('Enter at least one received, damaged, or missing quantity greater than zero.');
      }

      const totalReceivedQty = updatedLines.reduce((s, l) => s + l.receivedQty, 0);
      const totalDamagedQty = updatedLines.reduce((s, l) => s + l.damagedQty, 0);
      const totalMissingQty = updatedLines.reduce((s, l) => s + l.missingQty, 0);
      const allReconciled = updatedLines.every(
        (l) => l.receivedQty + l.damagedQty + l.missingQty >= l.dispatchedQty
      );
      const nextStatus = allReconciled ? 'received' : 'partially_received';

      const { updated, receipt } = await runInTransaction(async (session) => {
        const txUpdated = await StockTransfer.findOneAndUpdate(
          {
            _id: transfer._id,
            status: transfer.status,
            totalReceivedQty: transfer.totalReceivedQty,
            totalDamagedQty: transfer.totalDamagedQty,
            totalMissingQty: transfer.totalMissingQty,
          },
          {
            $set: {
              lines: updatedLines,
              totalReceivedQty,
              totalDamagedQty,
              totalMissingQty,
              status: nextStatus,
              ...(allReconciled ? { receivedAt: new Date(), receivedBy: actor?.email } : {}),
            },
          },
          { returnDocument: 'after', ...(session ? { session } : {}) }
        );

        if (!txUpdated) {
          throw new Error('This stock transfer was updated concurrently. Please refresh and try again.');
        }

        const [txReceipt] = await StockTransferReceipt.create(
          [
            {
              receiptNumber: makeReceiptNumber(),
              stockTransfer: txUpdated._id,
              transferNumber: txUpdated.transferNumber,
              location: toLoc._id,
              locationCode: toLoc.code,
              idempotencyKey: data.idempotencyKey?.trim() || undefined,
              notes: data.notes?.trim() || '',
              receivedBy: actor?.email,
              receivedAt: new Date(),
              lines: receiptLines,
            },
          ],
          session ? { session } : undefined
        );

        for (const rl of receiptLines) {
          if (rl.receivedQty > 0) {
            await locationInventoryService.applyLocationStockMutation({
              location: toLoc,
              sku: rl.sku,
              onHandDelta: rl.receivedQty,
              availableDelta: rl.receivedQty,
              reservedDelta: 0,
              movementType: 'transfer_in',
              reason: `Transfer receipt ${txReceipt.receiptNumber} from ${transfer.fromLocationSnapshot.code} (${txUpdated.transferNumber})`,
              referenceType: 'stock_transfer',
              referenceId: txUpdated._id as mongoose.Types.ObjectId,
              referenceNumber: txUpdated.transferNumber,
              relatedLocation: fromLoc ?? undefined,
              actor,
              idempotencyKey: `trf-in:${txReceipt._id}:${rl.sku}`,
              session,
            });
          }

          if (rl.damagedQty + rl.missingQty > 0) {
            const bal = await locationInventoryService.ensureLocationBalanceForSku(rl.sku, toLoc, undefined, session);
            if (bal) {
              await InventoryMovement.create(
                [
                  {
                    variantSku: rl.sku,
                    product: bal.product,
                    size: rl.size,
                    color: rl.color,
                    location: toLoc._id,
                    locationCode: toLoc.code,
                    relatedLocation: fromLoc?._id,
                    relatedLocationCode: transfer.fromLocationSnapshot.code,
                    movementType: 'transfer_discrepancy',
                    quantityDelta: 0,
                    availableDelta: 0,
                    reservedDelta: 0,
                    onHandBefore: bal.onHand,
                    onHandAfter: bal.onHand,
                    availableBefore: bal.available,
                    availableAfter: bal.available,
                    reservedBefore: bal.reserved,
                    reservedAfter: bal.reserved,
                    reason: `Discrepancy on ${txUpdated.transferNumber}: ${rl.damagedQty} damaged, ${rl.missingQty} missing${rl.note ? ` — ${rl.note}` : ''}`,
                    referenceType: 'stock_transfer',
                    referenceId: txUpdated._id,
                    referenceNumber: txUpdated.transferNumber,
                    actorId: actor?.id && mongoose.isValidObjectId(actor.id) ? new mongoose.Types.ObjectId(actor.id) : undefined,
                    actorEmail: actor?.email?.toLowerCase(),
                    actorRole: actor?.role,
                    idempotencyKey: `trf-disc:${txReceipt._id}:${rl.sku}`,
                  },
                ],
                session ? { session } : undefined
              );
            }
          }
        }
        return { updated: txUpdated, receipt: txReceipt };
      });

      if (incomingGood > 0 && toLoc.fulfillsOnlineOrders) {
        const restockedSkus = receiptLines.filter((rl) => rl.receivedQty > 0).map((rl) => rl.sku);
        void stockAlertService.sweep(restockedSkus).catch(() => {});
      }

      await locationInventoryService.writeAuditLog({
        action: 'stock_transfer.received',
        entityType: 'stock_transfer',
        entityId: updated._id.toString(),
        entityNumber: updated.transferNumber,
        actor,
        summary: `Received ${incomingGood} good pairs at ${toLoc.code}${incomingDamaged + incomingMissing > 0 ? ` (${incomingDamaged} damaged, ${incomingMissing} missing)` : ''} on ${updated.transferNumber}`,
        before: { status: transfer.status, totalReceivedQty: transfer.totalReceivedQty },
        after: { status: updated.status, totalReceivedQty: updated.totalReceivedQty },
      });

      return { transfer: updated, receipt };
    });

    return { ...result, replayed };
  }

  /** Cancels a transfer only before dispatch; releases source reservations if approved. */
  async cancel(id: string, reason?: string, actor?: AuditActor) {
    if (!mongoose.isValidObjectId(id)) throw new Error('Stock transfer not found.');

    const before = await runInTransaction(async (session) => {
      const txBefore = await StockTransfer.findOneAndUpdate(
        { _id: id, status: { $in: ['draft', 'approved'] } },
        {
          $set: {
            status: 'cancelled',
            cancelledAt: new Date(),
            cancelledBy: actor?.email,
            cancelReason: reason?.trim() || 'Cancelled before dispatch',
          },
        },
        { returnDocument: 'before', ...(session ? { session } : {}) }
      );

      if (!txBefore) {
        const current = await StockTransfer.findById(id).session(session ?? null).lean();
        if (!current) throw new Error('Stock transfer not found.');
        throw new Error(`Transfer ${current.transferNumber} in '${current.status}' state cannot be cancelled after dispatch.`);
      }

      if (txBefore.status === 'approved') {
        const fromLoc = await Location.findById(txBefore.fromLocation).session(session ?? null);
        if (fromLoc) {
          for (const line of txBefore.lines) {
            await locationInventoryService.applyLocationStockMutation({
              location: fromLoc,
              sku: line.sku,
              onHandDelta: 0,
              availableDelta: line.requestedQty,
              reservedDelta: -line.requestedQty,
              movementType: 'transfer_release',
              reason: `Released reserved stock for cancelled transfer ${txBefore.transferNumber}`,
              referenceType: 'stock_transfer',
              referenceId: txBefore._id as mongoose.Types.ObjectId,
              referenceNumber: txBefore.transferNumber,
              actor,
              idempotencyKey: `trf-cancel:${txBefore._id}:${line.sku}`,
              session,
            });
          }
        }
      }
      return txBefore;
    });

    const cancelled = (await StockTransfer.findById(before._id).lean())!;
    await locationInventoryService.writeAuditLog({
      action: 'stock_transfer.cancelled',
      entityType: 'stock_transfer',
      entityId: before._id.toString(),
      entityNumber: before.transferNumber,
      actor,
      summary: `Cancelled transfer ${before.transferNumber} (${before.status} -> cancelled)`,
      before: { status: before.status },
      after: { status: 'cancelled' },
    });

    return cancelled;
  }
}

export const stockTransferService = new StockTransferService();
