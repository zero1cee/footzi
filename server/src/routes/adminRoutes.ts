import express, { Router } from 'express';
import {
  getDashboardAnalytics,
  getSystemHealthAdmin,
  getAllOrdersAdmin,
  getOrderDetailAdmin,
  cancelOrderAdmin,
  deleteOrderAdmin,
  getSupplierOrders,
  fulfillSupplierOrder,
  getInventoryOverview,
  updateInventoryStockAdmin,
  getProductsAdmin,
  createProductAdmin,
  updateProductAdmin,
  deleteProductAdmin,
  toggleProductActiveAdmin,
  uploadProductImageAdmin,
  populateProductReviewsAdmin,
  refundCancelledOrderAdmin,
} from '../controllers/adminController.js';
import {
  listLocationsAdmin,
  createLocationAdmin,
  updateLocationAdmin,
  adjustInventoryAtLocationAdmin,
  listInventoryMovementsAdmin,
  listSuppliersAdmin,
  createSupplierAdmin,
  updateSupplierAdmin,
  listPurchaseOrdersAdmin,
  getPurchaseOrderAdmin,
  createPurchaseOrderAdmin,
  updatePurchaseOrderAdmin,
  submitPurchaseOrderAdmin,
  receivePurchaseOrderAdmin,
  cancelPurchaseOrderAdmin,
  listStockTransfersAdmin,
  getStockTransferAdmin,
  createStockTransferAdmin,
  approveStockTransferAdmin,
  dispatchStockTransferAdmin,
  receiveStockTransferAdmin,
  cancelStockTransferAdmin,
  listAuditLogsAdmin,
} from '../controllers/procurementController.js';
import {
  getAllReturnsAdmin,
  updateReturnStatusAdmin,
} from '../controllers/returnController.js';
import { listCouponsAdmin, createCouponAdmin, updateCouponAdmin } from '../controllers/couponController.js';
import { getSalesReport, getCustomers, getCustomerDetail, exportOrdersCsv, exportCustomersCsv } from '../controllers/reportController.js';
import { getSettingsAdmin, updateSettingsAdmin, getEmailStatusAdmin, sendTestEmailAdmin } from '../controllers/settingsController.js';
import { listInquiriesAdmin, listNewsletterAdmin, resolveInquiryAdmin } from '../controllers/inquiryController.js';
import { listTeamMembersAdmin, createTeamMemberAdmin, updateTeamMemberRoleAdmin } from '../controllers/teamController.js';
import { authenticate, requireAdmin, requirePermission } from '../middleware/auth.js';

const router = Router();

// Protect all admin/staff endpoints
router.use(authenticate, requireAdmin);

// Analytics & Orders
router.get('/analytics', requirePermission('analytics:read'), getDashboardAnalytics);
router.get('/orders', requirePermission('orders:read'), getAllOrdersAdmin);
router.get('/orders/:id', requirePermission('orders:read'), getOrderDetailAdmin);
router.post('/orders/:id/cancel', requirePermission('orders:manage'), cancelOrderAdmin);
router.post('/orders/:id/refund', requirePermission('orders:refund'), refundCancelledOrderAdmin);
router.delete('/orders/:id', requirePermission('orders:delete'), deleteOrderAdmin);

// Shop settings & authenticated system diagnostics
router.get('/health', requirePermission('settings:read'), getSystemHealthAdmin);
router.get('/settings', requirePermission('settings:read'), getSettingsAdmin);
router.put('/settings', requirePermission('settings:write'), updateSettingsAdmin);
router.get('/email-status', requirePermission('settings:read'), getEmailStatusAdmin);
router.post('/email-test', requirePermission('settings:write'), sendTestEmailAdmin);

// Team & Staff RBAC management (owner / super admin only)
router.get('/team', requirePermission('team:read'), listTeamMembersAdmin);
router.post('/team', requirePermission('team:write'), createTeamMemberAdmin);
router.patch('/team/:id/role', requirePermission('team:write'), updateTeamMemberRoleAdmin);

// Sales reports, customers and spreadsheet exports
router.get('/reports/sales', requirePermission('reports:read'), getSalesReport);
router.get('/customers', requirePermission('customers:read'), getCustomers);
router.get('/customers/:email', requirePermission('customers:read'), getCustomerDetail);
router.get('/export/orders.csv', requirePermission('customers:export'), exportOrdersCsv);
router.get('/export/customers.csv', requirePermission('customers:export'), exportCustomersCsv);

// Locations & Location-Aware Inventory Control
router.get('/locations', requirePermission('locations:read'), listLocationsAdmin);
router.post('/locations', requirePermission('locations:write'), createLocationAdmin);
router.patch('/locations/:id', requirePermission('locations:write'), updateLocationAdmin);
router.get('/inventory', requirePermission('inventory:read'), getInventoryOverview);
router.get('/inventory/movements', requirePermission('inventory:read'), listInventoryMovementsAdmin);
router.post('/inventory/:sku/adjustments', requirePermission('inventory:write'), adjustInventoryAtLocationAdmin);
router.patch('/inventory/:sku', requirePermission('inventory:write'), updateInventoryStockAdmin);

// Suppliers & Bulk Factory Purchase Orders
router.get('/suppliers', requirePermission('suppliers:read'), listSuppliersAdmin);
router.post('/suppliers', requirePermission('suppliers:write'), createSupplierAdmin);
router.patch('/suppliers/:id', requirePermission('suppliers:write'), updateSupplierAdmin);
router.get('/purchase-orders', requirePermission('purchase_orders:read'), listPurchaseOrdersAdmin);
router.post('/purchase-orders', requirePermission('purchase_orders:write'), createPurchaseOrderAdmin);
router.get('/purchase-orders/:id', requirePermission('purchase_orders:read'), getPurchaseOrderAdmin);
router.patch('/purchase-orders/:id', requirePermission('purchase_orders:write'), updatePurchaseOrderAdmin);
router.post('/purchase-orders/:id/submit', requirePermission('purchase_orders:write'), submitPurchaseOrderAdmin);
router.post('/purchase-orders/:id/receive', requirePermission('purchase_orders:write'), receivePurchaseOrderAdmin);
router.post('/purchase-orders/:id/cancel', requirePermission('purchase_orders:write'), cancelPurchaseOrderAdmin);

// Warehouse & Outlet Stock Transfers
router.get('/stock-transfers', requirePermission('transfers:read'), listStockTransfersAdmin);
router.post('/stock-transfers', requirePermission('transfers:write'), createStockTransferAdmin);
router.get('/stock-transfers/:id', requirePermission('transfers:read'), getStockTransferAdmin);
router.post('/stock-transfers/:id/approve', requirePermission('transfers:write'), approveStockTransferAdmin);
router.post('/stock-transfers/:id/dispatch', requirePermission('transfers:write'), dispatchStockTransferAdmin);
router.post('/stock-transfers/:id/receive', requirePermission('transfers:write'), receiveStockTransferAdmin);
router.post('/stock-transfers/:id/cancel', requirePermission('transfers:write'), cancelStockTransferAdmin);

// Operations Audit Log
router.get('/audit-logs', requirePermission('audit:read'), listAuditLogsAdmin);

// Dropship Supplier Fulfillment Pipeline (per-customer-order)
router.get('/supplier-orders', requirePermission('fulfillment:read'), getSupplierOrders);
router.post('/supplier-orders/:id/fulfill', requirePermission('fulfillment:write'), fulfillSupplierOrder);

// Catalog & Product Operations
router.get('/products', requirePermission('catalog:read'), getProductsAdmin);
router.post('/products', requirePermission('catalog:write'), createProductAdmin);
router.put('/products/:id', requirePermission('catalog:write'), updateProductAdmin);
router.delete('/products/:id', requirePermission('catalog:write'), deleteProductAdmin);
router.patch('/products/:id/toggle-active', requirePermission('catalog:write'), toggleProductActiveAdmin);
router.post(
  '/products/upload-image',
  requirePermission('catalog:write'),
  express.json({ limit: '8mb' }),
  uploadProductImageAdmin
);
router.post('/products/populate-reviews', requirePermission('catalog:write'), populateProductReviewsAdmin);

// Coupons
router.get('/coupons', requirePermission('coupons:read'), listCouponsAdmin);
router.post('/coupons', requirePermission('coupons:write'), createCouponAdmin);
router.put('/coupons/:id', requirePermission('coupons:write'), updateCouponAdmin);

// Returns & Exchanges Management
router.get('/returns', requirePermission('fulfillment:read'), getAllReturnsAdmin);
router.patch('/returns/:id', requirePermission('fulfillment:write'), updateReturnStatusAdmin);

// Newsletter & Concierge Inquiries
router.get('/newsletter', requirePermission('customers:read'), listNewsletterAdmin);
router.get('/inquiries', requirePermission('customers:read'), listInquiriesAdmin);
router.patch('/inquiries/:id/resolve', requirePermission('customers:read', 'settings:write'), resolveInquiryAdmin);

export default router;
