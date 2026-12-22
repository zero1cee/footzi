import { Response } from 'express';
import mongoose from 'mongoose';
import { AuthRequest, hasPermission, maskPersonalData } from '../middleware/auth.js';
import { safeServerError } from '../middleware/errorHandler.js';
import { Order } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { Inventory } from '../models/Inventory.js';
import { Payment } from '../models/Payment.js';
import { SupplierOrder } from '../models/SupplierOrder.js';
import { ReturnRequest } from '../models/ReturnRequest.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { StockTransfer } from '../models/StockTransfer.js';
import { AuditLog } from '../models/AuditLog.js';
import { supplierFulfillmentService } from '../services/supplierFulfillmentService.js';
import { orderService } from '../services/orderService.js';
import { productService } from '../services/productService.js';
import { stockAlertService } from '../services/stockAlertService.js';
import { refundService } from '../services/refundService.js';
import { reportService } from '../services/reportService.js';
import { locationInventoryService } from '../services/locationInventoryService.js';
import { createProductSchema, updateProductSchema } from '../validators/productValidators.js';
import { cloudinaryService, UploadError } from '../services/cloudinaryService.js';
import { populateMissingProductReviews } from '../services/reviewSeedService.js';
import { getEmailDeliveryStatus } from '../services/emailService.js';
import { workerRegistry } from '../utils/workerRunner.js';

/** Authenticated diagnostics endpoint (moved off public /api/health to prevent leaking internals). */
export const getSystemHealthAdmin = async (_req: AuthRequest, res: Response): Promise<void> => {
  const emailStatus = getEmailDeliveryStatus();
  res.status(200).json({
    status: 'online',
    service: 'Footzi Luxury Footwear API',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
    uptimeSeconds: Math.round(process.uptime()),
    workers: workerRegistry.getStatus(),
    email: {
      provider: emailStatus.provider,
      ready: emailStatus.ready,
      sandboxOnly: emailStatus.sandboxOnly,
    },
  });
};

export const getDashboardAnalytics = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    // 1. All-time totals from paid orders (kept for backwards-compatible KPI summary)
    const revenueAgg = await Order.aggregate([
      { $match: { paymentStatus: 'paid' } },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: { $subtract: ['$total', { $ifNull: ['$refundedAmount', 0] }] } },
          refunded: { $sum: { $ifNull: ['$refundedAmount', 0] } },
          count: { $sum: 1 },
        },
      },
    ]);

    const totalRevenue = Math.round(revenueAgg[0]?.totalRevenue || 0);
    const refundedFromPaid = Math.round(revenueAgg[0]?.refunded || 0);
    const totalPaidOrders = revenueAgg[0]?.count || 0;
    const totalOrdersCount = await Order.countDocuments();

    // 2. Total active products
    const totalProducts = await Product.countDocuments({ isActive: true });

    const canReadOrders = hasPermission(req.user?.role, 'orders:read');
    const canReadCustomers = hasPermission(req.user?.role, 'customers:read');
    const canManageOrders = hasPermission(req.user?.role, 'orders:manage');
    const canReadTeam = hasPermission(req.user?.role, 'team:read');

    // 3. Low stock and out-of-stock variants
    const [lowStockVariants, outOfStockCount, activeSupplierOrders, totalReturnsCount, pendingReturnsCount, rawRecentOrders] =
      await Promise.all([
        Inventory.find({ availableStock: { $lte: 5 } }).populate('product', 'name category').lean(),
        Inventory.countDocuments({ availableStock: 0 }),
        SupplierOrder.countDocuments({ status: { $in: ['submitted', 'accepted', 'processing'] } }),
        ReturnRequest.countDocuments(),
        ReturnRequest.countDocuments({ status: { $in: ['requested', 'approved', 'pickup_scheduled', 'inspected'] } }),
        canReadOrders
          ? Order.find().select('-paymentDetails.gatewaySignature').sort({ createdAt: -1 }).limit(8).lean()
          : Promise.resolve([]),
      ]);

    const recentOrders = canReadCustomers || canManageOrders
      ? rawRecentOrders
      : rawRecentOrders.map((ord: any) => maskPersonalData(ord));

    const returnRatePercent =
      totalPaidOrders > 0 ? Number(((totalReturnsCount / totalPaidOrders) * 100).toFixed(1)) : 0;

    // 4. Period-filtered analytics, operational queues, location summary & recent activity
    const [
      periodSummary,
      ordersAwaitingFulfillment,
      ordersNeedingRefund,
      openPurchaseOrders,
      transfersAwaitingReceipt,
      openTransfers,
      locationSummary,
      rawRecentActivity,
    ] = await Promise.all([
      reportService.overviewPeriodSummary(req.query.days, req.query.from, req.query.to),
      Order.countDocuments({ orderStatus: { $in: ['confirmed', 'processing'] } }),
      Order.countDocuments({
        orderStatus: 'cancelled',
        paymentStatus: 'paid',
        $expr: { $lt: [{ $ifNull: ['$refundedAmount', 0] }, '$total'] },
      }),
      PurchaseOrder.countDocuments({ status: { $in: ['draft', 'submitted', 'partially_received'] } }),
      StockTransfer.countDocuments({ status: { $in: ['dispatched', 'partially_received'] } }),
      StockTransfer.countDocuments({ status: { $in: ['draft', 'approved', 'dispatched', 'partially_received'] } }),
      locationInventoryService.listLocations(false),
      AuditLog.find(canReadTeam ? {} : { entityType: { $ne: 'team' } }).sort({ createdAt: -1 }).limit(8).lean(),
    ]);

    const recentActivity = canReadTeam
      ? rawRecentActivity
      : rawRecentActivity.map((log: any) => ({
          ...log,
          actorEmail: log.actorEmail ? maskPersonalData({ actorEmail: log.actorEmail }).actorEmail : log.actorEmail,
        }));

    res.status(200).json({
      metrics: {
        totalRevenue,
        refundedFromPaid,
        totalPaidOrders,
        totalOrdersCount,
        totalProducts,
        lowStockCount: lowStockVariants.length,
        outOfStockCount,
        activeSupplierOrders,
        totalReturnsCount,
        pendingReturnsCount,
        returnRatePercent,
      },
      period: periodSummary.range,
      kpis: periodSummary.kpis,
      definitions: periodSummary.definitions,
      topVariants: periodSummary.topVariants,
      queues: {
        ordersAwaitingFulfillment,
        ordersNeedingRefund,
        pendingReturns: pendingReturnsCount,
        lowStockCount: lowStockVariants.filter((v) => v.availableStock > 0).length,
        outOfStockCount,
        openPurchaseOrders,
        transfersAwaitingReceipt,
        openTransfers,
      },
      locationSummary,
      recentActivity,
      lowStockVariants,
      recentOrders,
    });
  } catch (error: any) {
    const status = /date|range/i.test(error?.message || '') ? 400 : 500;
    const msg = status === 500 ? safeServerError(error, 'Failed to compute dashboard analytics') : error.message;
    res.status(status).json({ error: msg, message: msg });
  }
};

export const getAllOrdersAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const orders = await orderService.getAllOrders(req.query);
    const canSeePii = hasPermission(req.user?.role, 'customers:read') || hasPermission(req.user?.role, 'orders:manage');
    res.status(200).json(canSeePii ? orders : maskPersonalData(orders));
  } catch (error: any) {
    res.status(500).json({ error: safeServerError(error) });
  }
};

export const getSupplierOrders = async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const orders = await supplierFulfillmentService.getAllSupplierOrders();
    res.status(200).json(orders);
  } catch (error: any) {
    res.status(500).json({ error: safeServerError(error) });
  }
};

export const fulfillSupplierOrder = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    if (!mongoose.isValidObjectId(id)) {
      res.status(404).json({ error: 'Supplier order not found' });
      return;
    }
    const { status, note } = req.body;

    if (!status || typeof status !== 'string') {
      res.status(400).json({ error: 'Target supplier status is required' });
      return;
    }
    const cleanNote = typeof note === 'string' ? note.trim().slice(0, 500) : undefined;

    if (status === 'cancelled' && !hasPermission(req.user?.role, 'orders:refund')) {
      const existing = await SupplierOrder.findById(id).select('customerOrder').lean();
      if (existing) {
        const linked = await Order.findById(existing.customerOrder).select('paymentStatus').lean();
        if (linked?.paymentStatus === 'paid') {
          res.status(403).json({
            error: 'Insufficient permissions: requires orders:refund.',
            message: 'Cancelling a paid workshop order issues a refund and requires orders:refund permission.',
          });
          return;
        }
      }
    }

    const updated = await supplierFulfillmentService.transitionSupplierOrderStatus(id, status as any, cleanNote);
    res.status(200).json({
      message: `Supplier order successfully transitioned to ${status}`,
      supplierOrder: updated,
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const getInventoryOverview = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const wantsPaginated =
      req.query.paginated === '1' ||
      req.query.paginated === 'true' ||
      req.query.page !== undefined ||
      req.query.locationId !== undefined ||
      req.query.stockState !== undefined ||
      req.query.search !== undefined;

    if (wantsPaginated) {
      res.status(200).json(await locationInventoryService.listInventory(req.query));
      return;
    }

    const inventory = await Inventory.find()
      .populate('product', 'name category images price')
      .sort({ availableStock: 1 })
      .lean();

    res.status(200).json(inventory);
  } catch (error: any) {
    res.status(500).json({ error: safeServerError(error) });
  }
};

export const getOrderDetailAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    if (!mongoose.isValidObjectId(id)) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    const [order, payments, returns] = await Promise.all([
      Order.findById(id).populate('supplierOrderId').select('-paymentDetails.gatewaySignature').lean(),
      Payment.find({ order: id }).select('-gatewaySignature -webhookEvents').sort({ createdAt: -1 }).lean(),
      ReturnRequest.find({ order: id }).sort({ createdAt: -1 }).lean(),
    ]);
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    const payload = { order, payments, returns };
    const canSeePii = hasPermission(req.user?.role, 'customers:read') || hasPermission(req.user?.role, 'orders:manage');
    res.status(200).json(canSeePii ? payload : maskPersonalData(payload));
  } catch (error: any) {
    res.status(500).json({ error: safeServerError(error) });
  }
};

export const cancelOrderAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    if (!mongoose.isValidObjectId(id)) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    const order = await Order.findById(id);
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    const reason = typeof req.body?.reason === 'string' && req.body.reason.trim()
      ? req.body.reason.trim().slice(0, 200)
      : 'Cancelled by operations owner';

    let updated: any;
    const isCodConfirmed =
      order.paymentDetails?.method === 'cod' && ['confirmed', 'processing'].includes(order.orderStatus);
    if (order.paymentStatus === 'paid' && !hasPermission(req.user?.role, 'orders:refund')) {
      res.status(403).json({
        error: 'Insufficient permissions: requires orders:refund.',
        message: 'Cancelling a paid order issues a refund and requires orders:refund permission.',
      });
      return;
    }
    if (order.paymentStatus === 'paid' || isCodConfirmed) {
      updated = await orderService.cancelPaidOrder(order._id, { reason });
    } else {
      updated = await orderService.cancelUnpaidOrder(order._id, reason);
      if (!updated) {
        res.status(400).json({ error: `Order in '${order.orderStatus}' state cannot be cancelled.` });
        return;
      }
    }

    await locationInventoryService.writeAuditLog({
      action: 'order.cancelled',
      entityType: 'order',
      entityId: order._id.toString(),
      entityNumber: order.orderNumber,
      actor: { id: req.user?.id, email: req.user?.email, role: req.user?.role },
      summary: `Cancelled order ${order.orderNumber}: ${reason}`,
    });

    res.status(200).json({
      message: `Order ${order.orderNumber} cancelled`,
      order: updated,
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

const sendProductError = (res: Response, error: any): void => {
  if (error.name === 'ZodError') {
    res.status(400).json({ error: error.issues[0]?.message || 'Validation failed', details: error.issues });
    return;
  }
  res.status(400).json({ error: error.message });
};

/** Every product including archived ones, so an archived shoe can be brought back. */
export const getProductsAdmin = async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    res.status(200).json(await productService.getProducts({ limit: 200, includeInactive: true, sort: 'newest' }));
  } catch (error: any) {
    res.status(500).json({ error: safeServerError(error) });
  }
};

export const createProductAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const product = await productService.createProduct(createProductSchema.parse(req.body));
    res.status(201).json({
      message: 'Product handcrafted and added to catalog successfully',
      product,
    });
  } catch (error: any) {
    sendProductError(res, error);
  }
};

export const updateProductAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const updated = await productService.updateProduct(id, updateProductSchema.parse(req.body));
    if (!updated) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    res.status(200).json({
      message: 'Product specifications and inventory updated successfully',
      product: updated,
    });
  } catch (error: any) {
    sendProductError(res, error);
  }
};

export const deleteProductAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const success = await productService.deleteProduct(id);
    if (!success) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    res.status(200).json({ message: 'Product deleted permanently' });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const toggleProductActiveAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const product = await productService.toggleProductActive(id);
    if (!product) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    res.status(200).json({
      message: `Product is now ${product.isActive ? 'active in catalog' : 'deactivated'}`,
      isActive: product.isActive,
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const updateInventoryStockAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const sku = req.params.sku as string;
    const { availableStock, reason, locationId } = req.body;
    const parsedStock =
      typeof availableStock === 'number'
        ? availableStock
        : typeof availableStock === 'string' && availableStock.trim().length > 0
          ? Number(availableStock.trim())
          : NaN;

    if (!Number.isInteger(parsedStock) || parsedStock < 0) {
      res.status(400).json({ error: 'Valid non-negative whole stock number required' });
      return;
    }

    const updated = await productService.updateInventoryStock(
      sku,
      parsedStock,
      { id: req.user?.id, email: req.user?.email, role: req.user?.role },
      typeof reason === 'string' ? reason : undefined,
      typeof locationId === 'string' ? locationId : undefined
    );
    // Anyone waiting on this size hears about it straight away rather than at the next sweep
    if (updated && parsedStock > 0) void stockAlertService.sweep([updated.variantSku]).catch(() => {});
    if (!updated) {
      res.status(404).json({ error: `Variant with SKU ${sku} not found` });
      return;
    }

    res.status(200).json({
      message: `Inventory stock updated for variant ${sku}`,
      inventory: updated,
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const uploadProductImageAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { image } = req.body;
    if (!image || typeof image !== 'string') {
      res.status(400).json({ error: 'Image data or URL string is required for Cloudinary upload' });
      return;
    }

    const uploadResult = await cloudinaryService.uploadProductImage(image, 'footzi/products');

    res.status(200).json({
      message: 'Product image successfully uploaded and optimized via Cloudinary CDN',
      ...uploadResult,
    });
  } catch (error: any) {
    res.status(error instanceof UploadError ? error.status : 500).json({ error: error.message });
  }
};

/** Retries the refund for a cancelled order whose automatic refund failed. Safe to repeat. */
export const refundCancelledOrderAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    if (!mongoose.isValidObjectId(id)) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    const order = await Order.findById(id);
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    if (order.orderStatus !== 'cancelled' || order.paymentStatus === 'pending') {
      res.status(400).json({ error: 'Only cancelled orders that were paid can be refunded here.' });
      return;
    }

    const result = await refundService.refundOrder({
      orderId: order._id,
      reference: `cancel:${order._id}`,
      reason: `Cancelled order ${order.orderNumber}`,
    });
    res.status(200).json({
      message: result.alreadyIssued ? 'This order was already refunded.' : `Refund of ₹${result.amount} issued.`,
      refund: result,
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const deleteOrderAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const deleted = await orderService.deleteOrderAdmin(req.params.id as string);
    if (!deleted) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    res.status(200).json({ message: 'Order deleted permanently' });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const populateProductReviewsAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const productIds = Array.isArray(req.body?.productIds)
      ? req.body.productIds.filter((id: unknown): id is string => typeof id === 'string')
      : undefined;
    const refreshSeeded = Boolean(req.body?.refreshSeeded);
    const { updatedCount } = await populateMissingProductReviews({ productIds, refreshSeeded });
    res.status(200).json({
      updatedCount,
      message:
        updatedCount > 0
          ? `Added 5–9 relevant reviews to ${updatedCount} shoe${updatedCount === 1 ? '' : 's'}.`
          : 'All shoes already have reviews.',
    });
  } catch (error: any) {
    res.status(500).json({ error: safeServerError(error, 'Could not populate reviews') });
  }
};
