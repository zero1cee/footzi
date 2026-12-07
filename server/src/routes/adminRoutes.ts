import { Router } from 'express';
import {
  getDashboardAnalytics,
  getAllOrdersAdmin,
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
  getAllReturnsAdmin,
  updateReturnStatusAdmin,
} from '../controllers/returnController.js';
import { listCouponsAdmin, createCouponAdmin, updateCouponAdmin } from '../controllers/couponController.js';
import { getSalesReport, getCustomers, exportOrdersCsv, exportCustomersCsv } from '../controllers/reportController.js';
import { getSettingsAdmin, updateSettingsAdmin, getEmailStatusAdmin, sendTestEmailAdmin } from '../controllers/settingsController.js';
import { listInquiriesAdmin, listNewsletterAdmin, resolveInquiryAdmin } from '../controllers/inquiryController.js';
import { authenticate, requireAdmin } from '../middleware/auth.js';

const router = Router();

// Protect all admin endpoints
router.use(authenticate, requireAdmin);

// Analytics & Orders
router.get('/analytics', getDashboardAnalytics);
router.get('/orders', getAllOrdersAdmin);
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
router.get('/export/orders.csv', exportOrdersCsv);
router.get('/export/customers.csv', exportCustomersCsv);

// Inventory Control
router.get('/inventory', getInventoryOverview);
router.patch('/inventory/:sku', updateInventoryStockAdmin);

// Supplier Fulfillment Pipeline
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
