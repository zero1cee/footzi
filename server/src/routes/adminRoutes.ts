import { Router } from 'express';
import {
  getDashboardAnalytics,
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
import { authenticate, requireAdmin } from '../middleware/auth.js';

const router = Router();

// Protect all admin endpoints
router.use(authenticate, requireAdmin);

// Analytics & Orders
router.get('/analytics', getDashboardAnalytics);
router.get('/orders', getAllOrdersAdmin);
router.get('/orders/:id', getOrderDetailAdmin);
router.post('/orders/:id/cancel', cancelOrderAdmin);
router.post('/orders/:id/refund', refundCancelledOrderAdmin);
router.delete('/orders/:id', deleteOrderAdmin);

// Shop settings (shipping rules, expiry, return window, announcement banner, email status)
router.get('/settings', getSettingsAdmin);
router.put('/settings', updateSettingsAdmin);
router.get('/email-status', getEmailStatusAdmin);
router.post('/email-test', sendTestEmailAdmin);

// Sales reports, customers and spreadsheet exports
router.get('/reports/sales', getSalesReport);
router.get('/customers', getCustomers);
router.get('/customers/:email', getCustomerDetail);
router.get('/export/orders.csv', exportOrdersCsv);
router.get('/export/customers.csv', exportCustomersCsv);

// Locations & Location-Aware Inventory Control
router.get('/locations', listLocationsAdmin);
router.post('/locations', createLocationAdmin);
router.patch('/locations/:id', updateLocationAdmin);
router.get('/inventory', getInventoryOverview);
router.get('/inventory/movements', listInventoryMovementsAdmin);
router.post('/inventory/:sku/adjustments', adjustInventoryAtLocationAdmin);
router.patch('/inventory/:sku', updateInventoryStockAdmin);

// Suppliers & Bulk Factory Purchase Orders
router.get('/suppliers', listSuppliersAdmin);
router.post('/suppliers', createSupplierAdmin);
router.patch('/suppliers/:id', updateSupplierAdmin);
router.get('/purchase-orders', listPurchaseOrdersAdmin);
router.post('/purchase-orders', createPurchaseOrderAdmin);
router.get('/purchase-orders/:id', getPurchaseOrderAdmin);
router.patch('/purchase-orders/:id', updatePurchaseOrderAdmin);
router.post('/purchase-orders/:id/submit', submitPurchaseOrderAdmin);
router.post('/purchase-orders/:id/receive', receivePurchaseOrderAdmin);
router.post('/purchase-orders/:id/cancel', cancelPurchaseOrderAdmin);

// Warehouse & Outlet Stock Transfers
router.get('/stock-transfers', listStockTransfersAdmin);
router.post('/stock-transfers', createStockTransferAdmin);
router.get('/stock-transfers/:id', getStockTransferAdmin);
router.post('/stock-transfers/:id/approve', approveStockTransferAdmin);
router.post('/stock-transfers/:id/dispatch', dispatchStockTransferAdmin);
router.post('/stock-transfers/:id/receive', receiveStockTransferAdmin);
router.post('/stock-transfers/:id/cancel', cancelStockTransferAdmin);

// Operations Audit Log
router.get('/audit-logs', listAuditLogsAdmin);

// Dropship Supplier Fulfillment Pipeline (per-customer-order)
router.get('/supplier-orders', getSupplierOrders);
router.post('/supplier-orders/:id/fulfill', fulfillSupplierOrder);

// Catalog & Product Operations
router.get('/products', getProductsAdmin);
router.post('/products', createProductAdmin);
router.put('/products/:id', updateProductAdmin);
router.delete('/products/:id', deleteProductAdmin);
router.patch('/products/:id/toggle-active', toggleProductActiveAdmin);
router.post('/products/upload-image', uploadProductImageAdmin);
router.post('/products/populate-reviews', populateProductReviewsAdmin);

// Coupons
router.get('/coupons', listCouponsAdmin);
router.post('/coupons', createCouponAdmin);
router.put('/coupons/:id', updateCouponAdmin);

// Returns & Exchanges Management
router.get('/returns', getAllReturnsAdmin);
router.patch('/returns/:id', updateReturnStatusAdmin);

// Newsletter & Concierge Inquiries
router.get('/newsletter', listNewsletterAdmin);
router.get('/inquiries', listInquiriesAdmin);
router.patch('/inquiries/:id/resolve', resolveInquiryAdmin);

export default router;
