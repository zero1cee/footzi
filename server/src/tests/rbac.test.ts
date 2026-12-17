import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { connectDB } from '../config/db.js';
import * as googleAuthService from '../services/googleAuthService.js';
import { authService } from '../services/authService.js';
import { User } from '../models/User.js';
import { Product } from '../models/Product.js';
import { Inventory } from '../models/Inventory.js';
import { LocationInventory } from '../models/LocationInventory.js';
import { InventoryMovement } from '../models/InventoryMovement.js';
import { AuditLog } from '../models/AuditLog.js';
import { Order } from '../models/Order.js';
import { ReturnRequest } from '../models/ReturnRequest.js';
import { Supplier } from '../models/Supplier.js';
import { SupplierOrder } from '../models/SupplierOrder.js';
import { locationInventoryService } from '../services/locationInventoryService.js';

const app = createApp();
const stamp = Date.now();
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('Scoped Staff RBAC & Team Management', () => {
  let adminToken = '';
  let demoAdminToken = '';
  let patronToken = '';
  let invOpToken = '';
  let procMgrToken = '';
  let fulfOpToken = '';
  let repViewToken = '';

  const staffEmails = {
    invOp: `rbac-inv-${stamp}@footzi.in`,
    procMgr: `rbac-proc-${stamp}@footzi.in`,
    fulfOp: `rbac-fulf-${stamp}@footzi.in`,
    repView: `rbac-rep-${stamp}@footzi.in`,
  };
  const staffIds: Record<string, string> = {};

  let defaultLoc: any;
  let product: any;
  let customerOrder: any;
  let customerReturn: any;
  const sku = `FTZ-RBAC-${stamp}`;

  const login = async (email: string, password = 'Footzi@2026') => {
    const res = await request(app).post('/api/auth/login').send({ email, password });
    expect(res.status).toBe(200);
    return { token: res.body.token as string, user: res.body.user };
  };

  beforeAll(async () => {
    await connectDB();
    defaultLoc = await locationInventoryService.ensureDefaultWarehouse();

    adminToken = (await login('admin@footzi.in')).token;
    demoAdminToken = (await login('demo-admin@footzi.in')).token;
    patronToken = (await login('patron@footzi.in')).token;

    product = await Product.create({
      name: `RBAC Loafer ${stamp}`,
      slug: `rbac-loafer-${stamp}`,
      description: 'RBAC test shoe',
      category: 'Oxfords',
      price: 5500,
      originalPrice: 6500,
      images: ['https://images.unsplash.com/photo-1614252235316-8c857d38b5f4'],
      colors: [{ name: 'Black', hex: '#141414', imageIndex: 0 }],
      sizes: ['UK 8'],
      variants: [{ sku, size: 'UK 8', color: 'Black', colorHex: '#141414', stock: 12 }],
    });
    await Inventory.create({
      variantSku: sku,
      product: product._id,
      size: 'UK 8',
      color: 'Black',
      availableStock: 12,
      reservedStock: 0,
    });

    const createOrderRes = await request(app)
      .post('/api/orders')
      .set(auth(patronToken))
      .send({
        customerName: 'RBAC Patron',
        customerEmail: 'patron@footzi.in',
        customerPhone: '9811011223',
        items: [{ productId: product.id, variantSku: sku, size: 'UK 8', color: 'Black', quantity: 1 }],
        shippingAddress: {
          name: 'RBAC Patron',
          phone: '9811011223',
          addressLine: '12 RBAC Enclave',
          city: 'New Delhi',
          state: 'Delhi',
          pincode: '110001',
        },
      });
    expect(createOrderRes.status).toBe(201);
    customerOrder = createOrderRes.body.order;

    // Create return record directly for IDOR return check
    customerReturn = await ReturnRequest.create({
      returnNumber: `RET-RBAC-${String(stamp).slice(-6)}`,
      order: customerOrder._id,
      user: customerOrder.user,
      type: 'exchange',
      status: 'requested',
      items: [
        {
          sku,
          productName: product.name,
          size: 'UK 8',
          color: 'Black',
          quantity: 1,
          price: 5500,
          reason: 'Fit issue - too tight',
          replacementSize: 'UK 9',
        },
      ],
      refundAmount: 5500,
    });

    // Provision one user per scoped staff role via owner API
    const createStaff = async (key: keyof typeof staffEmails, role: string, name: string) => {
      const res = await request(app)
        .post('/api/admin/team')
        .set(auth(adminToken))
        .send({
          name,
          email: staffEmails[key],
          password: 'StaffPassword@2026',
          role,
        });
      expect(res.status).toBe(201);
      staffIds[key] = res.body.member._id;
      return (await login(staffEmails[key], 'StaffPassword@2026')).token;
    };

    invOpToken = await createStaff('invOp', 'inventory_operator', 'Inventory Operator');
    procMgrToken = await createStaff('procMgr', 'procurement_manager', 'Procurement Manager');
    fulfOpToken = await createStaff('fulfOp', 'fulfillment_operator', 'Fulfillment Operator');
    repViewToken = await createStaff('repView', 'reports_viewer', 'Reports Viewer');
  });

  afterAll(async () => {
    await ReturnRequest.deleteMany({ _id: customerReturn?._id });
    if (customerOrder?._id) {
      await SupplierOrder.deleteMany({ customerOrder: customerOrder._id });
      await Order.deleteMany({ _id: customerOrder._id });
    }
    await InventoryMovement.deleteMany({ variantSku: sku });
    await LocationInventory.deleteMany({ variantSku: sku });
    await Inventory.deleteMany({ variantSku: sku });
    if (product?._id) await Product.deleteMany({ _id: product._id });
    await AuditLog.deleteMany({ entityNumber: { $in: Object.values(staffEmails) } });
    await Supplier.deleteMany({ code: `SUP-RB-${String(stamp).slice(-5)}` });
    await User.deleteMany({ email: { $in: Object.values(staffEmails) } });
    await mongoose.connection.close();
  });

  it('locks /api/admin/team strictly to admin and logs team creation in AuditLog', async () => {
    expect((await request(app).get('/api/admin/team').set(auth(adminToken))).status).toBe(200);
    expect((await request(app).get('/api/admin/team').set(auth(demoAdminToken))).status).toBe(403);
    expect((await request(app).get('/api/admin/team').set(auth(invOpToken))).status).toBe(403);
    expect((await request(app).get('/api/admin/team').set(auth(procMgrToken))).status).toBe(403);
    expect((await request(app).get('/api/admin/team').set(auth(fulfOpToken))).status).toBe(403);
    expect((await request(app).get('/api/admin/team').set(auth(repViewToken))).status).toBe(403);
    expect((await request(app).get('/api/admin/team').set(auth(patronToken))).status).toBe(403);

    // Duplicate email fails
    const dupRes = await request(app)
      .post('/api/admin/team')
      .set(auth(adminToken))
      .send({ name: 'Dup', email: staffEmails.invOp, password: 'StaffPassword@2026', role: 'reports_viewer' });
    expect(dupRes.status).toBe(400);

    // AuditLog recorded member creation
    const auditRes = await request(app)
      .get(`/api/admin/audit-logs?entityType=team&search=${encodeURIComponent(staffEmails.invOp)}`)
      .set(auth(adminToken));
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.logs.some((l: any) => l.entityNumber === staffEmails.invOp)).toBe(true);
  });

  it('protects shared demo account and owner self-demotion from role modification', async () => {
    const demoUser = await User.findOne({ email: 'demo-admin@footzi.in' }).lean();
    expect(demoUser).toBeTruthy();

    const demoMutate = await request(app)
      .patch(`/api/admin/team/${demoUser!._id}/role`)
      .set(auth(adminToken))
      .send({ role: 'admin' });
    expect(demoMutate.status).toBe(403);

    const ownerUser = await User.findOne({ email: 'admin@footzi.in' }).lean();
    expect(ownerUser).toBeTruthy();
    const selfDemote = await request(app)
      .patch(`/api/admin/team/${ownerUser!._id}/role`)
      .set(auth(adminToken))
      .send({ role: 'reports_viewer' });
    expect(selfDemote.status).toBe(400);
  });

  it('scopes inventory_operator to inventory/transfers and blocks finance, procurement, orders, settings', async () => {
    const invGet = await request(app).get('/api/admin/inventory').set(auth(invOpToken));
    expect(invGet.status).toBe(200);

    const adjRes = await request(app)
      .post(`/api/admin/inventory/${sku}/adjustments`)
      .set(auth(invOpToken))
      .send({
        locationId: defaultLoc._id.toString(),
        mode: 'delta',
        quantity: 2,
        reason: 'Cycle count by inventory operator',
        idempotencyKey: `rbac-adj-${stamp}`,
      });
    expect(adjRes.status).toBe(200);
    expect(adjRes.body.locationInventory.available).toBe(13);

    // Forbidden areas for inventory_operator
    expect((await request(app).get('/api/admin/customers').set(auth(invOpToken))).status).toBe(403);
    expect((await request(app).get('/api/admin/export/orders.csv').set(auth(invOpToken))).status).toBe(403);
    expect((await request(app).get('/api/admin/reports/sales').set(auth(invOpToken))).status).toBe(403);
    expect((await request(app).put('/api/admin/settings').set(auth(invOpToken)).send({})).status).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/admin/locations')
          .set(auth(invOpToken))
          .send({ code: 'LOC-X', name: 'X', type: 'outlet', address: '1', city: 'Delhi', state: 'Delhi', pincode: '110001' })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/admin/suppliers')
          .set(auth(invOpToken))
          .send({ name: 'Blocked Sup', code: 'SUP-BLK' })
      ).status
    ).toBe(403);
  });

  it('scopes procurement_manager to suppliers/POs and blocks stock adjustments & orders', async () => {
    const supCode = `SUP-RB-${String(stamp).slice(-5)}`;
    const supRes = await request(app)
      .post('/api/admin/suppliers')
      .set(auth(procMgrToken))
      .send({
        name: 'RBAC Leather Crafts',
        code: supCode,
        contactPerson: 'Rajesh Sharma',
        email: `sup-${stamp}@example.com`,
        phone: '+91 9811223344',
        address: '14 Taj Leather Enclave, Hing Ki Mandi',
        city: 'Agra',
        state: 'Uttar Pradesh',
      });
    expect(supRes.status).toBe(201);

    const poList = await request(app).get('/api/admin/purchase-orders').set(auth(procMgrToken));
    expect(poList.status).toBe(200);

    expect(
      (
        await request(app)
          .post(`/api/admin/inventory/${sku}/adjustments`)
          .set(auth(procMgrToken))
          .send({ locationId: defaultLoc._id.toString(), mode: 'delta', quantity: 1, reason: 'Blocked', idempotencyKey: `blk-${stamp}` })
      ).status
    ).toBe(403);
    expect((await request(app).get('/api/admin/customers').set(auth(procMgrToken))).status).toBe(403);
  });

  it('scopes fulfillment_operator to orders/returns/dropship without order deletion or exports', async () => {
    expect((await request(app).get('/api/admin/orders').set(auth(fulfOpToken))).status).toBe(200);
    expect((await request(app).get(`/api/orders/${customerOrder._id}`).set(auth(fulfOpToken))).status).toBe(200);
    expect((await request(app).get(`/api/returns/${customerReturn._id}`).set(auth(fulfOpToken))).status).toBe(200);
    expect((await request(app).get('/api/admin/returns').set(auth(fulfOpToken))).status).toBe(200);

    // Lacks destructive order delete & exports & inventory adjustments
    expect((await request(app).delete(`/api/admin/orders/${customerOrder._id}`).set(auth(fulfOpToken))).status).toBe(403);
    expect((await request(app).get('/api/admin/export/orders.csv').set(auth(fulfOpToken))).status).toBe(403);
    expect((await request(app).put('/api/admin/settings').set(auth(fulfOpToken)).send({})).status).toBe(403);
  });

  it('prevents cross-role storefront order/return IDOR for roles without orders:read / fulfillment:read', async () => {
    expect((await request(app).get(`/api/orders/${customerOrder._id}`).set(auth(invOpToken))).status).toBe(404);
    expect((await request(app).get(`/api/returns/${customerReturn._id}`).set(auth(invOpToken))).status).toBe(403);
    expect((await request(app).get(`/api/orders/${customerOrder._id}`).set(auth(procMgrToken))).status).toBe(404);
    expect((await request(app).get(`/api/returns/${customerReturn._id}`).set(auth(repViewToken))).status).toBe(403);
  });

  it('keeps reports_viewer read-only and blocks CSV exports & customer directory', async () => {
    expect((await request(app).get('/api/admin/analytics').set(auth(repViewToken))).status).toBe(200);
    expect((await request(app).get('/api/admin/reports/sales?days=7').set(auth(repViewToken))).status).toBe(200);
    expect((await request(app).get('/api/admin/audit-logs').set(auth(repViewToken))).status).toBe(200);

    expect((await request(app).get('/api/admin/customers').set(auth(repViewToken))).status).toBe(403);
    expect((await request(app).get('/api/admin/export/orders.csv').set(auth(repViewToken))).status).toBe(403);
    expect((await request(app).get('/api/admin/export/customers.csv').set(auth(repViewToken))).status).toBe(403);
    expect((await request(app).post(`/api/admin/orders/${customerOrder._id}/cancel`).set(auth(repViewToken)).send({})).status).toBe(403);
  });

  it('redacts customer PII, gatewaySignature, and team audit logs on analytics & orders for scoped staff', async () => {
    const invAnalytics = await request(app).get('/api/admin/analytics').set(auth(invOpToken));
    expect(invAnalytics.status).toBe(200);
    expect(invAnalytics.body.recentOrders).toEqual([]);
    expect(invAnalytics.body.recentActivity.some((l: any) => l.entityType === 'team')).toBe(false);

    const repAnalytics = await request(app).get('/api/admin/analytics').set(auth(repViewToken));
    expect(repAnalytics.status).toBe(200);
    expect(repAnalytics.body.recentOrders.length).toBeGreaterThanOrEqual(1);
    const sampleOrder = repAnalytics.body.recentOrders.find((o: any) => o.orderNumber === customerOrder.orderNumber);
    if (sampleOrder) {
      expect(sampleOrder.customerEmail).not.toBe('patron@footzi.in');
      expect(sampleOrder.paymentDetails?.gatewaySignature).toBeUndefined();
    }

    const repAuditTeam = await request(app).get('/api/admin/audit-logs?entityType=team').set(auth(repViewToken));
    expect(repAuditTeam.status).toBe(200);
    expect(repAuditTeam.body.logs).toEqual([]);

    const fulfOrders = await request(app).get('/api/admin/orders').set(auth(fulfOpToken));
    expect(fulfOrders.status).toBe(200);
    for (const ord of fulfOrders.body.orders || []) {
      expect(ord.paymentDetails?.gatewaySignature).toBeUndefined();
    }
  });

  it('blocks Google OAuth auto-linking and login for staff and admin accounts', async () => {
    const prevClientId = process.env.GOOGLE_CLIENT_ID;
    process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
    const spy = vi.spyOn(googleAuthService, 'verifyGoogleIdToken').mockResolvedValue({
      sub: `google-sub-${stamp}`,
      email: staffEmails.invOp,
      name: 'Staff User',
    });

    try {
      await expect(authService.authenticateWithGoogle('fake.jwt.token')).rejects.toThrow(
        /Staff and administrator accounts/i
      );
      await expect(
        authService.authenticateWithGoogle('fake.jwt.token')
      ).rejects.toThrow();
    } finally {
      spy.mockRestore();
      if (prevClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
      else process.env.GOOGLE_CLIENT_ID = prevClientId;
    }
  });

  it('immediately revokes admin access when an owner changes a staff member role back to customer', async () => {
    const updateRes = await request(app)
      .patch(`/api/admin/team/${staffIds.repView}/role`)
      .set(auth(adminToken))
      .send({ role: 'customer' });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.member.role).toBe('customer');

    const denied = await request(app).get('/api/admin/analytics').set(auth(repViewToken));
    expect(denied.status).toBe(403);
  });
});
