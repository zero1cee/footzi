import { Response } from 'express';
import { AuthRequest, hasPermission, maskPersonalData } from '../middleware/auth.js';
import { safeServerError } from '../middleware/errorHandler.js';
import { locationInventoryService, AuditActor } from '../services/locationInventoryService.js';
import { supplierService } from '../services/supplierService.js';
import { purchaseOrderService } from '../services/purchaseOrderService.js';
import { stockTransferService } from '../services/stockTransferService.js';
import { AuditLog } from '../models/AuditLog.js';
import { stockAlertService } from '../services/stockAlertService.js';
import {
  createLocationSchema,
  updateLocationSchema,
  adjustInventorySchema,
  createSupplierSchema,
  updateSupplierSchema,
  createPurchaseOrderSchema,
  updatePurchaseOrderSchema,
  receivePurchaseOrderSchema,
  createStockTransferSchema,
  receiveStockTransferSchema,
  cancelReasonSchema,
} from '../validators/operationsValidators.js';

const actorFrom = (req: AuthRequest): AuditActor => ({
  id: req.user?.id,
  email: req.user?.email,
  role: req.user?.role,
});

const sendError = (res: Response, error: any, status = 400): void => {
  if (error?.name === 'ZodError') {
    res.status(400).json({ error: error.issues[0]?.message || 'Validation failed', details: error.issues });
    return;
  }
  const msg = error?.message || 'Operation failed';
  const resolvedStatus = /not found/i.test(msg) ? 404 : status;
  res.status(resolvedStatus).json({ error: resolvedStatus >= 500 ? safeServerError(error) : msg });
};

// ============================================================================
// Locations
// ============================================================================

export const listLocationsAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const includeInactive = req.query.includeInactive !== 'false';
    const locations = await locationInventoryService.listLocations(includeInactive);
    res.status(200).json({ locations });
  } catch (error: any) {
    sendError(res, error, 500);
  }
};

export const createLocationAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const data = createLocationSchema.parse(req.body);
    const location = await locationInventoryService.createLocation(data, actorFrom(req));
    res.status(201).json({
      message: `Location ${location.code} (${location.name}) created`,
      location,
    });
  } catch (error: any) {
    sendError(res, error);
  }
};

export const updateLocationAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const patch = updateLocationSchema.parse(req.body);
    const location = await locationInventoryService.updateLocation(req.params.id as string, patch, actorFrom(req));
    if (!location) {
      res.status(404).json({ error: 'Location not found' });
      return;
    }
    res.status(200).json({ message: `Location ${location.code} updated`, location });
  } catch (error: any) {
    sendError(res, error);
  }
};

// ============================================================================
// Location-Aware Inventory & Movements
// ============================================================================

export const adjustInventoryAtLocationAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const sku = String(req.params.sku || '').trim().toUpperCase();
    if (!sku) {
      res.status(400).json({ error: 'SKU is required' });
      return;
    }
    const payload = adjustInventorySchema.parse(req.body);
    const headerKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : undefined;
    const outcome = await locationInventoryService.adjustStock({
      sku,
      locationId: payload.locationId,
      mode: payload.mode,
      quantity: payload.quantity,
      reason: payload.reason,
      reorderThreshold: payload.reorderThreshold,
      actor: actorFrom(req),
      idempotencyKey: payload.idempotencyKey || headerKey,
    });

    if (outcome.inventory && outcome.inventory.availableStock > 0) {
      void stockAlertService.sweep([outcome.inventory.variantSku]).catch(() => {});
    }

    res.status(200).json({
      message: outcome.replayed
        ? `Adjustment already recorded for ${sku}`
        : `Inventory adjusted for ${sku}`,
      ...outcome,
    });
  } catch (error: any) {
    sendError(res, error);
  }
};

export const listInventoryMovementsAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const result = await locationInventoryService.listMovements(req.query);
    res.status(200).json(result);
  } catch (error: any) {
    sendError(res, error, 500);
  }
};

// ============================================================================
// Suppliers Directory
// ============================================================================

export const listSuppliersAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const suppliers = await supplierService.listSuppliers(req.query);
    res.status(200).json({ suppliers });
  } catch (error: any) {
    sendError(res, error, 500);
  }
};

export const createSupplierAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const data = createSupplierSchema.parse(req.body);
    const supplier = await supplierService.createSupplier(data, actorFrom(req));
    res.status(201).json({ message: `Supplier ${supplier.code} created`, supplier });
  } catch (error: any) {
    sendError(res, error);
  }
};

export const updateSupplierAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const patch = updateSupplierSchema.parse(req.body);
    const supplier = await supplierService.updateSupplier(req.params.id as string, patch, actorFrom(req));
    if (!supplier) {
      res.status(404).json({ error: 'Supplier not found' });
      return;
    }
    res.status(200).json({ message: `Supplier ${supplier.code} updated`, supplier });
  } catch (error: any) {
    sendError(res, error);
  }
};

// ============================================================================
// Bulk Factory Purchase Orders
// ============================================================================

export const listPurchaseOrdersAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    res.status(200).json(await purchaseOrderService.listPurchaseOrders(req.query));
  } catch (error: any) {
    sendError(res, error, 500);
  }
};

export const getPurchaseOrderAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const po = await purchaseOrderService.getPurchaseOrderById(req.params.id as string);
    if (!po) {
      res.status(404).json({ error: 'Purchase order not found' });
      return;
    }
    res.status(200).json({ purchaseOrder: po });
  } catch (error: any) {
    sendError(res, error, 500);
  }
};

export const createPurchaseOrderAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const data = createPurchaseOrderSchema.parse(req.body);
    const purchaseOrder = await purchaseOrderService.createDraft(data, actorFrom(req));
    res.status(201).json({
      message: `Draft purchase order ${purchaseOrder.poNumber} created`,
      purchaseOrder,
    });
  } catch (error: any) {
    sendError(res, error);
  }
};

export const updatePurchaseOrderAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const patch = updatePurchaseOrderSchema.parse(req.body);
    const purchaseOrder = await purchaseOrderService.updateDraft(req.params.id as string, patch, actorFrom(req));
    res.status(200).json({
      message: `Draft purchase order ${purchaseOrder.poNumber} updated`,
      purchaseOrder,
    });
  } catch (error: any) {
    sendError(res, error);
  }
};

export const submitPurchaseOrderAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const headerKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : undefined;
    const bodyKey = typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey : undefined;
    const purchaseOrder = await purchaseOrderService.submit(
      req.params.id as string,
      actorFrom(req),
      bodyKey || headerKey
    );
    res.status(200).json({
      message: `Purchase order ${purchaseOrder.poNumber} recorded as internally submitted (no supplier email sent)`,
      purchaseOrder,
    });
  } catch (error: any) {
    sendError(res, error);
  }
};

export const receivePurchaseOrderAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const payload = receivePurchaseOrderSchema.parse(req.body);
    const headerKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : undefined;
    const outcome = await purchaseOrderService.receive(
      req.params.id as string,
      { ...payload, idempotencyKey: payload.idempotencyKey || headerKey },
      actorFrom(req)
    );
    res.status(200).json({
      message: outcome.replayed
        ? `Receipt already recorded for ${outcome.purchaseOrder.poNumber}`
        : `Received goods for ${outcome.purchaseOrder.poNumber} (${outcome.purchaseOrder.status.replace(/_/g, ' ')})`,
      ...outcome,
    });
  } catch (error: any) {
    sendError(res, error);
  }
};

export const cancelPurchaseOrderAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { reason } = cancelReasonSchema.parse(req.body ?? {});
    const purchaseOrder = await purchaseOrderService.cancel(req.params.id as string, reason, actorFrom(req));
    res.status(200).json({
      message: `Purchase order ${purchaseOrder.poNumber} cancelled`,
      purchaseOrder,
    });
  } catch (error: any) {
    sendError(res, error);
  }
};

// ============================================================================
// Warehouse & Outlet Stock Transfers
// ============================================================================

export const listStockTransfersAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    res.status(200).json(await stockTransferService.listTransfers(req.query));
  } catch (error: any) {
    sendError(res, error, 500);
  }
};

export const getStockTransferAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const transfer = await stockTransferService.getTransferById(req.params.id as string);
    if (!transfer) {
      res.status(404).json({ error: 'Stock transfer not found' });
      return;
    }
    res.status(200).json({ transfer });
  } catch (error: any) {
    sendError(res, error, 500);
  }
};

export const createStockTransferAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const data = createStockTransferSchema.parse(req.body);
    const transfer = await stockTransferService.createDraft(data, actorFrom(req));
    res.status(201).json({
      message: `Draft stock transfer ${transfer.transferNumber} created`,
      transfer,
    });
  } catch (error: any) {
    sendError(res, error);
  }
};

export const approveStockTransferAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const headerKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : undefined;
    const bodyKey = typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey : undefined;
    const outcome = await stockTransferService.approve(req.params.id as string, actorFrom(req), bodyKey || headerKey);
    res.status(200).json({
      message: `Transfer ${outcome.transfer.transferNumber} approved and source stock reserved`,
      ...outcome,
    });
  } catch (error: any) {
    sendError(res, error);
  }
};

export const dispatchStockTransferAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const headerKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : undefined;
    const bodyKey = typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey : undefined;
    const outcome = await stockTransferService.dispatch(req.params.id as string, actorFrom(req), bodyKey || headerKey);
    res.status(200).json({
      message: `Transfer ${outcome.transfer.transferNumber} dispatched (in transit)`,
      ...outcome,
    });
  } catch (error: any) {
    sendError(res, error);
  }
};

export const receiveStockTransferAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const payload = receiveStockTransferSchema.parse(req.body);
    const headerKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : undefined;
    const outcome = await stockTransferService.receive(
      req.params.id as string,
      { ...payload, idempotencyKey: payload.idempotencyKey || headerKey },
      actorFrom(req)
    );
    res.status(200).json({
      message: outcome.replayed
        ? `Receipt already recorded for ${outcome.transfer.transferNumber}`
        : `Transfer ${outcome.transfer.transferNumber} updated (${outcome.transfer.status.replace(/_/g, ' ')})`,
      ...outcome,
    });
  } catch (error: any) {
    sendError(res, error);
  }
};

export const cancelStockTransferAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { reason } = cancelReasonSchema.parse(req.body ?? {});
    const transfer = await stockTransferService.cancel(req.params.id as string, reason, actorFrom(req));
    res.status(200).json({
      message: `Transfer ${transfer.transferNumber} cancelled`,
      transfer,
    });
  } catch (error: any) {
    sendError(res, error);
  }
};

// ============================================================================
// Audit Logs
// ============================================================================

export const listAuditLogsAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const canReadTeam = hasPermission(req.user?.role, 'team:read');
    const requestedType = typeof req.query.entityType === 'string' ? req.query.entityType : 'all';

    if (!canReadTeam && requestedType === 'team') {
      res.status(200).json({ logs: [], total: 0, page: 1, totalPages: 1 });
      return;
    }

    const filter: Record<string, unknown> = {};
    if (requestedType !== 'all') {
      filter.entityType = requestedType;
    } else if (!canReadTeam) {
      filter.entityType = { $ne: 'team' };
    }
    if (typeof req.query.search === 'string' && req.query.search.trim()) {
      const rx = new RegExp(req.query.search.trim().slice(0, 60).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ summary: rx }, { entityNumber: rx }, { action: rx }];
    }

    const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
    const limit = Math.min(100, Math.max(1, Math.floor(Number(req.query.limit)) || 25));

    const [total, rawLogs] = await Promise.all([
      AuditLog.countDocuments(filter),
      AuditLog.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    ]);

    const logs = canReadTeam
      ? rawLogs
      : rawLogs.map((log: any) => ({
          ...log,
          actorEmail: log.actorEmail ? maskPersonalData({ actorEmail: log.actorEmail }).actorEmail : log.actorEmail,
        }));

    res.status(200).json({
      logs,
      total,
      page,
      totalPages: Math.ceil(total / limit) || 1,
    });
  } catch (error: any) {
    sendError(res, error, 500);
  }
};
