import { parseApiJson } from '@/lib/utils';

export const adminService = {
  async getAnalytics(token: string, params?: { days?: number; from?: string; to?: string }) {
    const q = new URLSearchParams();
    if (params?.from && params?.to) {
      q.set('from', params.from);
      q.set('to', params.to);
    } else if (params?.days) {
      q.set('days', String(params.days));
    }
    const qs = q.toString();
    const res = await fetch(`/api/admin/analytics${qs ? `?${qs}` : ''}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return parseApiJson(res, 'Failed to retrieve admin analytics');
  },

  async getSupplierOrders(token: string) {
    const res = await fetch('/api/admin/supplier-orders', {
      headers: { Authorization: `Bearer ${token}` },
    });
    return parseApiJson(res, 'Failed to retrieve supplier orders');
  },

  async fulfillSupplierOrder(id: string, status: string, note: string | undefined, token: string) {
    const res = await fetch(`/api/admin/supplier-orders/${id}/fulfill`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status, note }),
    });

    return parseApiJson(res, 'Failed to update supplier status');
  },

  async getInventory(token: string) {
    const res = await fetch('/api/admin/inventory', {
      headers: { Authorization: `Bearer ${token}` },
    });
    return parseApiJson(res, 'Failed to retrieve inventory');
  },

  async getPaginatedInventory(
    params: { locationId?: string; search?: string; stockState?: string; category?: string; page?: number; limit?: number },
    token: string
  ) {
    const q = new URLSearchParams({ paginated: '1' });
    if (params.locationId && params.locationId !== 'all') q.set('locationId', params.locationId);
    if (params.search) q.set('search', params.search);
    if (params.stockState && params.stockState !== 'all') q.set('stockState', params.stockState);
    if (params.category && params.category !== 'All') q.set('category', params.category);
    q.set('page', String(params.page ?? 1));
    q.set('limit', String(params.limit ?? 20));
    const res = await fetch(`/api/admin/inventory?${q.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return parseApiJson(res, 'Failed to load location inventory');
  },

  async adjustInventoryAtLocation(
    sku: string,
    payload: {
      locationId?: string;
      mode: 'delta' | 'set';
      quantity: number;
      reason: string;
      reorderThreshold?: number;
      idempotencyKey?: string;
    },
    token: string
  ) {
    const res = await fetch(`/api/admin/inventory/${encodeURIComponent(sku)}/adjustments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(payload.idempotencyKey ? { 'Idempotency-Key': payload.idempotencyKey } : {}),
      },
      body: JSON.stringify(payload),
    });
    return parseApiJson(res, 'Failed to adjust inventory');
  },

  async getInventoryMovements(
    params: { sku?: string; locationId?: string; movementType?: string; page?: number; limit?: number },
    token: string
  ) {
    const q = new URLSearchParams();
    if (params.sku) q.set('sku', params.sku);
    if (params.locationId && params.locationId !== 'all') q.set('locationId', params.locationId);
    if (params.movementType && params.movementType !== 'all') q.set('movementType', params.movementType);
    q.set('page', String(params.page ?? 1));
    q.set('limit', String(params.limit ?? 20));
    const res = await fetch(`/api/admin/inventory/movements?${q.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return parseApiJson(res, 'Failed to load inventory movements');
  },

  async updateInventoryStock(sku: string, availableStock: number, token: string, reason?: string) {
    const res = await fetch(`/api/admin/inventory/${sku}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ availableStock, ...(reason ? { reason } : {}) }),
    });
    return parseApiJson(res, 'Failed to update inventory stock');
  },

  async getLocations(token: string, includeInactive = true) {
    const res = await fetch(`/api/admin/locations?includeInactive=${includeInactive ? 'true' : 'false'}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return parseApiJson(res, 'Failed to load locations');
  },

  async createLocation(data: Record<string, unknown>, token: string) {
    const res = await fetch('/api/admin/locations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(data),
    });
    return parseApiJson(res, 'Failed to create location');
  },

  async updateLocation(id: string, data: Record<string, unknown>, token: string) {
    const res = await fetch(`/api/admin/locations/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(data),
    });
    return parseApiJson(res, 'Failed to update location');
  },

  async getSuppliers(token: string, params?: { search?: string; activeOnly?: boolean }) {
    const q = new URLSearchParams();
    if (params?.search) q.set('search', params.search);
    if (params?.activeOnly) q.set('activeOnly', 'true');
    const qs = q.toString();
    const res = await fetch(`/api/admin/suppliers${qs ? `?${qs}` : ''}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return parseApiJson(res, 'Failed to load suppliers');
  },

  async createSupplier(data: Record<string, unknown>, token: string) {
    const res = await fetch('/api/admin/suppliers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(data),
    });
    return parseApiJson(res, 'Failed to create supplier');
  },

  async updateSupplier(id: string, data: Record<string, unknown>, token: string) {
    const res = await fetch(`/api/admin/suppliers/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(data),
    });
    return parseApiJson(res, 'Failed to update supplier');
  },

  async getPurchaseOrders(params: { status?: string; search?: string; page?: number }, token: string) {
    const q = new URLSearchParams();
    if (params.status && params.status !== 'all') q.set('status', params.status);
    if (params.search) q.set('search', params.search);
    q.set('page', String(params.page ?? 1));
    q.set('limit', '15');
    const res = await fetch(`/api/admin/purchase-orders?${q.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return parseApiJson(res, 'Failed to load purchase orders');
  },

  async getPurchaseOrder(id: string, token: string) {
    const res = await fetch(`/api/admin/purchase-orders/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return parseApiJson(res, 'Failed to load purchase order details');
  },

  async createPurchaseOrder(data: Record<string, unknown>, token: string) {
    const res = await fetch('/api/admin/purchase-orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(data),
    });
    return parseApiJson(res, 'Failed to create purchase order');
  },

  async updatePurchaseOrder(id: string, data: Record<string, unknown>, token: string) {
    const res = await fetch(`/api/admin/purchase-orders/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(data),
    });
    return parseApiJson(res, 'Failed to update purchase order');
  },

  async submitPurchaseOrder(id: string, token: string, idempotencyKey?: string) {
    const res = await fetch(`/api/admin/purchase-orders/${id}/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body: JSON.stringify({ idempotencyKey }),
    });
    return parseApiJson(res, 'Failed to submit purchase order');
  },

  async receivePurchaseOrder(
    id: string,
    payload: {
      locationId?: string;
      notes?: string;
      idempotencyKey?: string;
      lines: { sku: string; receivedQty: number; damagedQty?: number; note?: string }[];
    },
    token: string
  ) {
    const res = await fetch(`/api/admin/purchase-orders/${id}/receive`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(payload.idempotencyKey ? { 'Idempotency-Key': payload.idempotencyKey } : {}),
      },
      body: JSON.stringify(payload),
    });
    return parseApiJson(res, 'Failed to receive purchase order shipment');
  },

  async cancelPurchaseOrder(id: string, reason: string | undefined, token: string) {
    const res = await fetch(`/api/admin/purchase-orders/${id}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ reason }),
    });
    return parseApiJson(res, 'Failed to cancel purchase order');
  },

  async getStockTransfers(params: { status?: string; search?: string; page?: number }, token: string) {
    const q = new URLSearchParams();
    if (params.status && params.status !== 'all') q.set('status', params.status);
    if (params.search) q.set('search', params.search);
    q.set('page', String(params.page ?? 1));
    q.set('limit', '15');
    const res = await fetch(`/api/admin/stock-transfers?${q.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return parseApiJson(res, 'Failed to load stock transfers');
  },

  async getStockTransfer(id: string, token: string) {
    const res = await fetch(`/api/admin/stock-transfers/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return parseApiJson(res, 'Failed to load stock transfer details');
  },

  async createStockTransfer(data: Record<string, unknown>, token: string) {
    const res = await fetch('/api/admin/stock-transfers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(data),
    });
    return parseApiJson(res, 'Failed to create stock transfer');
  },

  async approveStockTransfer(id: string, token: string, idempotencyKey?: string) {
    const res = await fetch(`/api/admin/stock-transfers/${id}/approve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body: JSON.stringify({ idempotencyKey }),
    });
    return parseApiJson(res, 'Failed to approve stock transfer');
  },

  async dispatchStockTransfer(id: string, token: string, idempotencyKey?: string) {
    const res = await fetch(`/api/admin/stock-transfers/${id}/dispatch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body: JSON.stringify({ idempotencyKey }),
    });
    return parseApiJson(res, 'Failed to dispatch stock transfer');
  },

  async receiveStockTransfer(
    id: string,
    payload: {
      notes?: string;
      idempotencyKey?: string;
      lines: { sku: string; receivedQty: number; damagedQty?: number; missingQty?: number; discrepancyNote?: string }[];
    },
    token: string
  ) {
    const res = await fetch(`/api/admin/stock-transfers/${id}/receive`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(payload.idempotencyKey ? { 'Idempotency-Key': payload.idempotencyKey } : {}),
      },
      body: JSON.stringify(payload),
    });
    return parseApiJson(res, 'Failed to receive stock transfer');
  },

  async cancelStockTransfer(id: string, reason: string | undefined, token: string) {
    const res = await fetch(`/api/admin/stock-transfers/${id}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ reason }),
    });
    return parseApiJson(res, 'Failed to cancel stock transfer');
  },

  async getAuditLogs(params: { entityType?: string; search?: string; page?: number }, token: string) {
    const q = new URLSearchParams();
    if (params.entityType && params.entityType !== 'all') q.set('entityType', params.entityType);
    if (params.search) q.set('search', params.search);
    q.set('page', String(params.page ?? 1));
    q.set('limit', '20');
    const res = await fetch(`/api/admin/audit-logs?${q.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return parseApiJson(res, 'Failed to load audit logs');
  },

  async getReturns(token: string) {
    const res = await fetch('/api/admin/returns', {
      headers: { Authorization: `Bearer ${token}` },
    });
    return parseApiJson(res, 'Failed to retrieve returns');
  },

  async updateReturnStatus(
    id: string,
    status: string,
    adminNotes: string | undefined,
    replacementTrackingNumber: string | undefined,
    token: string
  ) {
    const res = await fetch(`/api/admin/returns/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status, adminNotes, replacementTrackingNumber }),
    });
    return parseApiJson(res, 'Failed to update return request');
  },

  async createProduct(productData: any, token: string) {
    const res = await fetch('/api/admin/products', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(productData),
    });
    return parseApiJson(res, 'Failed to create product');
  },

  async toggleProductActive(id: string, token: string) {
    const res = await fetch(`/api/admin/products/${id}/toggle-active`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
    });
    return parseApiJson(res, 'Failed to toggle product status');
  },

  async uploadProductImage(image: string, token: string) {
    const res = await fetch('/api/admin/products/upload-image', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ image, folder: 'footzi/products' }),
    });
    return parseApiJson(res, 'Failed to upload product image to Cloudinary');
  },

  async getOrders(params: { status?: string; locationCode?: string; search?: string; page?: number }, token: string) {
    const q = new URLSearchParams();
    if (params.status && params.status !== 'all') q.set('status', params.status);
    if (params.locationCode && params.locationCode !== 'all') q.set('locationCode', params.locationCode);
    if (params.search) q.set('search', params.search);
    q.set('page', String(params.page ?? 1));
    q.set('limit', '15');
    const res = await fetch(`/api/admin/orders?${q.toString()}`, { headers: { Authorization: `Bearer ${token}` } });
    return parseApiJson(res, 'Failed to retrieve orders');
  },

  async getOrderDetail(id: string, token: string) {
    const res = await fetch(`/api/admin/orders/${id}`, { headers: { Authorization: `Bearer ${token}` } });
    return parseApiJson(res, 'Failed to load order details');
  },

  async cancelOrder(id: string, reason: string | undefined, token: string) {
    const res = await fetch(`/api/admin/orders/${id}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ reason }),
    });
    return parseApiJson(res, 'Failed to cancel order');
  },

  async refundCancelledOrder(id: string, token: string) {
    const res = await fetch(`/api/admin/orders/${id}/refund`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    return parseApiJson(res, 'Failed to refund the order');
  },

  async deleteOrder(id: string, token: string) {
    const res = await fetch(`/api/admin/orders/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    return parseApiJson(res, 'Failed to delete the order');
  },

  async getCoupons(token: string) {
    const res = await fetch('/api/admin/coupons', { headers: { Authorization: `Bearer ${token}` } });
    return parseApiJson(res, 'Failed to retrieve coupons');
  },

  async createCoupon(data: Record<string, unknown>, token: string) {
    const res = await fetch('/api/admin/coupons', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(data),
    });
    return parseApiJson(res, 'Failed to create the coupon');
  },

  async updateCoupon(id: string, data: Record<string, unknown>, token: string) {
    const res = await fetch(`/api/admin/coupons/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(data),
    });
    return parseApiJson(res, 'Failed to update the coupon');
  },

  /** Every product, including archived ones. */
  async getAllProducts(token: string) {
    const res = await fetch('/api/admin/products', { headers: { Authorization: `Bearer ${token}` } });
    return parseApiJson(res, 'Failed to retrieve the catalog');
  },

  async updateProduct(id: string, data: Record<string, unknown>, token: string) {
    const res = await fetch(`/api/admin/products/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(data),
    });
    return parseApiJson(res, 'Failed to update the product');
  },

  async deleteProduct(id: string, token: string) {
    const res = await fetch(`/api/admin/products/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    return parseApiJson(res, 'Failed to delete the product');
  },

  async populateProductReviews(token: string, refreshSeeded = false) {
    const res = await fetch('/api/admin/products/populate-reviews', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ refreshSeeded }),
    });
    return parseApiJson<{ updatedCount: number; message: string }>(res, 'Failed to populate reviews');
  },

  async getSalesReport(params: number | { days?: number; from?: string; to?: string }, token: string) {
    const q = new URLSearchParams();
    if (typeof params === 'number') {
      q.set('days', String(params));
    } else if (params.from && params.to) {
      q.set('from', params.from);
      q.set('to', params.to);
    } else {
      q.set('days', String(params.days ?? 30));
    }
    const res = await fetch(`/api/admin/reports/sales?${q.toString()}`, { headers: { Authorization: `Bearer ${token}` } });
    return parseApiJson(res, 'Failed to load the sales report');
  },

  async getCustomers(params: { search?: string; sort?: string; page?: number }, token: string) {
    const q = new URLSearchParams();
    if (params.search) q.set('search', params.search);
    if (params.sort) q.set('sort', params.sort);
    q.set('page', String(params.page ?? 1));
    q.set('limit', '20');
    const res = await fetch(`/api/admin/customers?${q.toString()}`, { headers: { Authorization: `Bearer ${token}` } });
    return parseApiJson(res, 'Failed to load customers');
  },

  async getCustomerDetail(email: string, token: string) {
    const res = await fetch(`/api/admin/customers/${encodeURIComponent(email)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return parseApiJson(res, 'Failed to load customer details');
  },

  /** Downloads a spreadsheet. It goes through fetch so the sign-in token is sent, then saves the file. */
  async downloadCsv(path: string, token: string): Promise<void> {
    const res = await fetch(path, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) {
      let message = 'The export failed';
      try {
        message = (await res.json()).error || message;
      } catch {
        // Keep the generic message
      }
      throw new Error(message);
    }
    const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') || '')?.[1] || 'footzi-export.csv';
    const url = URL.createObjectURL(await res.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },

  async getSettings(token: string) {
    const res = await fetch('/api/admin/settings', { headers: { Authorization: `Bearer ${token}` } });
    return parseApiJson(res, 'Failed to load the settings');
  },

  async updateSettings(data: Record<string, unknown>, token: string) {
    const res = await fetch('/api/admin/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(data),
    });
    return parseApiJson(res, 'Failed to save the settings');
  },

  async sendTestEmail(to: string | undefined, token: string) {
    const res = await fetch('/api/admin/email-test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(to ? { to } : {}),
    });
    return parseApiJson<{ message: string; emailStatus?: any }>(res, 'Email delivery check failed');
  },

  async getTeamMembers(token: string) {
    const res = await fetch('/api/admin/team', { headers: { Authorization: `Bearer ${token}` } });
    return parseApiJson<{ members: any[]; roles: Record<string, any> }>(res, 'Failed to load team members');
  },

  async createTeamMember(
    data: { name: string; email: string; password: string; role: string; phone?: string },
    token: string
  ) {
    const res = await fetch('/api/admin/team', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(data),
    });
    return parseApiJson<{ message: string; member: any }>(res, 'Could not create team member');
  },

  async updateTeamMemberRole(id: string, role: string, token: string) {
    const res = await fetch(`/api/admin/team/${id}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ role }),
    });
    return parseApiJson<{ message: string; member: any }>(res, 'Could not update team member role');
  },
};
