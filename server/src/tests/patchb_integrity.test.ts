import crypto from 'crypto';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { connectDB } from '../config/db.js';
import { RAZORPAY_CONFIG } from '../config/razorpay.js';
import { Product } from '../models/Product.js';
import { Inventory } from '../models/Inventory.js';
import { Location } from '../models/Location.js';
import { LocationInventory } from '../models/LocationInventory.js';
import { InventoryMovement } from '../models/InventoryMovement.js';
import { Order } from '../models/Order.js';
import { Payment } from '../models/Payment.js';
import { ReturnRequest } from '../models/ReturnRequest.js';
import { SupplierOrder } from '../models/SupplierOrder.js';
import { Supplier } from '../models/Supplier.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { AuditLog } from '../models/AuditLog.js';
import { Cart } from '../models/Cart.js';
import { IdempotencyKey } from '../models/IdempotencyKey.js';
import { WebhookEvent } from '../models/WebhookEvent.js';
import { User } from '../models/User.js';
import { locationInventoryService } from '../services/locationInventoryService.js';
import { orderService } from '../services/orderService.js';
import { refundService } from '../services/refundService.js';
import { supplierFulfillmentService } from '../services/supplierFulfillmentService.js';
import { cacheService } from '../utils/cache.js';

const app = createApp();
const stamp = Date.now();
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

const shippingAddress = {
  name: 'Integrity Tester',
  phone: '9811099887',
  addressLine: '42 Mall Road',
  city: 'Agra',
  state: 'Uttar Pradesh',
  pincode: '282001',
};

describe('Patch B Integrity: Webhooks, COD Returns, Races, Inventory Sync & Catalog Failures', () => {
  let adminToken = '';
  let customerToken = '';
  let secondUserToken = '';
  let customerId = '';
  let defaultWh: any;
  let product: any;
  let sup: any;

  const sku = `FTZ-PB-${stamp}-UK8`;
  const skuEx = `FTZ-PB-${stamp}-UK9`;
  const skuSplit = `FTZ-PBS-${stamp}-UK8`;
  const customerEmail = `patchb-cust-${stamp}@example.com`;
  const secondEmail = `patchb-second-${stamp}@example.com`;
  const outletCode = `LOC-PB-${String(stamp).slice(-5)}`;
  const orderIds: string[] = [];
  const poIds: string[] = [];

  const login = async (email: string, password = 'Footzi@2026') => {
    const res = await request(app).post('/api/auth/login').send({ email, password });
    expect(res.status).toBe(200);
    return res.body.token as string;
  };

  const signWebhook = (payload: unknown, secret: string) =>
    crypto.createHmac('sha256', secret).update(JSON.stringify(payload)).digest('hex');

  beforeAll(async () => {
    await connectDB();
    defaultWh = await locationInventoryService.ensureDefaultWarehouse();
    adminToken = await login('admin@footzi.in');

    const reg1 = await request(app)
      .post('/api/auth/register')
      .send({ name: 'PatchB Patron', email: customerEmail, password: 'Password@123' });
    expect(reg1.status).toBe(201);
    customerToken = reg1.body.token;
    customerId = reg1.body.user._id;

    const reg2 = await request(app)
      .post('/api/auth/register')
      .send({ name: 'PatchB Buyer2', email: secondEmail, password: 'Password@123' });
    expect(reg2.status).toBe(201);
    secondUserToken = reg2.body.token;

    product = await Product.create({
      name: `PatchB Oxford ${stamp}`,
      slug: `patchb-oxford-${stamp}`,
      description: 'Integrity test footwear',
      category: 'Oxfords',
      price: 5000,
      originalPrice: 6000,
      images: ['https://images.unsplash.com/photo-1614252235316-8c857d38b5f4'],
      colors: [{ name: 'Black', hex: '#141414', imageIndex: 0 }],
      sizes: ['UK 8', 'UK 9'],
      variants: [
        { sku, size: 'UK 8', color: 'Black', colorHex: '#141414', stock: 10 },
        { sku: skuEx, size: 'UK 9', color: 'Black', colorHex: '#141414', stock: 10 },
        { sku: skuSplit, size: 'UK 8', color: 'Black', colorHex: '#141414', stock: 0 },
      ],
    });
    await Inventory.create([
      { variantSku: sku, product: product._id, size: 'UK 8', color: 'Black', availableStock: 10, reservedStock: 0 },
      { variantSku: skuEx, product: product._id, size: 'UK 9', color: 'Black', availableStock: 10, reservedStock: 0 },
      { variantSku: skuSplit, product: product._id, size: 'UK 8', color: 'Black', availableStock: 0, reservedStock: 0 },
    ]);

    sup = await Supplier.create({
      name: `PatchB Crafts ${stamp}`,
      code: `SUP-PB-${String(stamp).slice(-5)}`,
      contactPerson: 'Suresh',
      email: `sup-pb-${stamp}@example.com`,
      phone: '+91 9811122334',
      address: 'Agra Leather Cluster',
      city: 'Agra',
      state: 'Uttar Pradesh',
    });
  });

  afterAll(async () => {
    const oIds = orderIds.map((id) => new mongoose.Types.ObjectId(id));
    await ReturnRequest.deleteMany({ order: { $in: oIds } });
    await SupplierOrder.deleteMany({ customerOrder: { $in: oIds } });
    await Payment.deleteMany({ order: { $in: oIds } });
    await Order.deleteMany({ _id: { $in: oIds } });
    await PurchaseOrder.deleteMany({ _id: { $in: poIds } });
    if (sup?._id) await Supplier.deleteMany({ _id: sup._id });
    await Cart.deleteMany({ user: { $in: [customerId] } });
    await InventoryMovement.deleteMany({ variantSku: { $in: [sku, skuEx, skuSplit] } });
    await LocationInventory.deleteMany({ variantSku: { $in: [sku, skuEx, skuSplit] } });
    await Location.deleteMany({ code: outletCode });
    await Inventory.deleteMany({ variantSku: { $in: [sku, skuEx, skuSplit] } });
    if (product?._id) await Product.deleteMany({ _id: product._id });
    await AuditLog.deleteMany({ entityNumber: new RegExp(String(stamp)) });
    await IdempotencyKey.deleteMany({ key: new RegExp(oIds.map(String).join('|') || 'nomatch') });
    await WebhookEvent.deleteMany({ eventId: new RegExp(`wh-pb-${stamp}`) });
    await User.deleteMany({ email: { $in: [customerEmail, secondEmail] } });
    await mongoose.connection.close();
  });

  it('processes COD returns end-to-end including refund payout & idempotent ceiling', async () => {
    const createRes = await request(app)
      .post('/api/orders')
      .set(auth(customerToken))
      .send({
        customerName: 'COD Patron',
        customerEmail,
        customerPhone: '9811099887',
        paymentMethod: 'cod',
        items: [{ productId: product.id, variantSku: sku, size: 'UK 8', color: 'Black', quantity: 1 }],
        shippingAddress,
      });
    expect(createRes.status).toBe(201);
    const order = createRes.body.order;
    orderIds.push(order._id);

    const supOrder = await SupplierOrder.findOne({ customerOrder: order._id });
    expect(supOrder).toBeTruthy();

    // Advance workshop to delivered (sets COD order paymentStatus = 'paid')
    for (const status of ['processing', 'shipped', 'delivered'] as const) {
      const move = await request(app)
        .post(`/api/admin/supplier-orders/${supOrder!._id}/fulfill`)
        .set(auth(adminToken))
        .send({ status });
      expect(move.status).toBe(200);
    }

    const retRes = await request(app)
      .post('/api/returns')
      .set(auth(customerToken))
      .send({
        orderId: order._id,
        type: 'return',
        items: [{ sku, quantity: 1, reason: 'Changed mind' }],
      });
    expect(retRes.status).toBe(201);
    const retId = retRes.body.returnRequest._id;

    for (const status of ['approved', 'pickup_scheduled', 'inspected', 'refund_processed']) {
      const stepRes = await request(app)
        .patch(`/api/admin/returns/${retId}`)
        .set(auth(adminToken))
        .send({ status });
      expect(stepRes.status).toBe(200);
    }

    const updatedOrder = await Order.findById(order._id).lean();
    expect(updatedOrder!.refundedAmount).toBe(5000);
    expect(updatedOrder!.paymentStatus).toBe('refunded');

    // Replaying or over-refunding the same COD order cannot double refund
    await expect(
      refundService.refundOrder({ orderId: order._id, reference: 'extra-refund', reason: 'Over-refund attempt', amount: 100 })
    ).rejects.toThrow();
  });

  it('preserves webhook late-payment refund state without inflating sales metrics & prevents stale payment overwrite', async () => {
    const secret = 'whsec_patchb_test_secret';
    const origSecret = RAZORPAY_CONFIG.webhook_secret;
    RAZORPAY_CONFIG.webhook_secret = secret;

    try {
      const createRes = await request(app)
        .post('/api/orders')
        .set(auth(customerToken))
        .send({
          customerName: 'Late WH',
          customerEmail,
          customerPhone: '9811099887',
          items: [{ productId: product.id, variantSku: sku, size: 'UK 8', color: 'Black', quantity: 1 }],
          shippingAddress,
        });
      expect(createRes.status).toBe(201);
      const order = createRes.body.order;
      orderIds.push(order._id);

      const gw = await request(app).post('/api/payments/create-order').set(auth(customerToken)).send({ orderId: order._id });
      expect(gw.status).toBe(200);

      // Force expiration before webhook arrives
      await Order.collection.updateOne(
        { _id: new mongoose.Types.ObjectId(order._id) },
        { $set: { createdAt: new Date(Date.now() - 120 * 60 * 1000) } }
      );
      await orderService.expireStaleOrders(30);

      const payload = {
        event: 'payment.captured',
        payload: { payment: { entity: { id: `pay_wh_late_${stamp}`, order_id: gw.body.gatewayOrderId, amount: order.total * 100 } } },
      };
      const whRes = await request(app)
        .post('/api/payments/webhook')
        .set('Content-Type', 'application/json')
        .set('x-razorpay-signature', signWebhook(payload, secret))
        .set('x-razorpay-event-id', `wh-pb-${stamp}-late`)
        .send(JSON.stringify(payload));
      expect(whRes.status).toBe(200);

      const storedPayment = await Payment.findOne({ gatewayOrderId: gw.body.gatewayOrderId }).lean();
      expect(storedPayment!.status).toBe('refunded');
      expect(storedPayment!.refunds).toHaveLength(1);
      expect(storedPayment!.webhookEvents).toHaveLength(1);

      const storedOrder = await Order.findById(order._id).lean();
      expect(storedOrder!.orderStatus).toBe('cancelled');
      // Expired unpaid auto-refund must NOT be flagged paymentStatus='refunded' in sales reports
      expect(storedOrder!.paymentStatus).not.toBe('refunded');
    } finally {
      RAZORPAY_CONFIG.webhook_secret = origSecret;
    }
  });

  it('prevents ship-vs-cancel races and concurrent duplicate return submissions', async () => {
    const createRes = await request(app)
      .post('/api/orders')
      .set(auth(customerToken))
      .send({
        customerName: 'Race Patron',
        customerEmail,
        customerPhone: '9811099887',
        paymentMethod: 'cod',
        items: [{ productId: product.id, variantSku: sku, size: 'UK 8', color: 'Black', quantity: 1 }],
        shippingAddress,
      });
    expect(createRes.status).toBe(201);
    const order = createRes.body.order;
    orderIds.push(order._id);

    const supOrder = await SupplierOrder.findOne({ customerOrder: order._id });
    expect(supOrder).toBeTruthy();

    // Advance to processing, then cancel order -> concurrent transition to 'shipped' must fail
    await supplierFulfillmentService.transitionSupplierOrderStatus(supOrder!._id.toString(), 'processing');
    await orderService.cancelPaidOrder(order._id, { reason: 'Customer aborted' });

    await expect(
      supplierFulfillmentService.transitionSupplierOrderStatus(supOrder!._id.toString(), 'shipped')
    ).rejects.toThrow();

    const storedOrder = await Order.findById(order._id).lean();
    expect(storedOrder!.orderStatus).toBe('cancelled');

    // Concurrent duplicate return submissions on one delivered order
    const delOrderRes = await request(app)
      .post('/api/orders')
      .set(auth(customerToken))
      .send({
        customerName: 'Dup Return',
        customerEmail,
        customerPhone: '9811099887',
        paymentMethod: 'cod',
        items: [{ productId: product.id, variantSku: sku, size: 'UK 8', color: 'Black', quantity: 1 }],
        shippingAddress,
      });
    const delOrder = delOrderRes.body.order;
    orderIds.push(delOrder._id);
    const delSup = await SupplierOrder.findOne({ customerOrder: delOrder._id });
    await supplierFulfillmentService.transitionSupplierOrderStatus(delSup!._id.toString(), 'processing');
    await supplierFulfillmentService.transitionSupplierOrderStatus(delSup!._id.toString(), 'shipped');
    await supplierFulfillmentService.transitionSupplierOrderStatus(delSup!._id.toString(), 'delivered');

    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/returns')
        .set(auth(customerToken))
        .send({ orderId: delOrder._id, type: 'return', items: [{ sku, quantity: 1, reason: 'Changed mind' }] }),
      request(app)
        .post('/api/returns')
        .set(auth(customerToken))
        .send({ orderId: delOrder._id, type: 'return', items: [{ sku, quantity: 1, reason: 'Changed mind' }] }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 400]);
    expect(await ReturnRequest.countDocuments({ order: delOrder._id })).toBe(1);
  });

  it('restocks exact partial return quantity across split locations, blocks cart reservation over-add, and validates admin PATCH coercion', async () => {
    const outlet = await Location.create({
      code: outletCode,
      name: 'PatchB Outlet',
      type: 'outlet',
      address: '10 Test Road',
      city: 'Jaipur',
      state: 'Rajasthan',
      pincode: '302001',
      fulfillsOnlineOrders: true,
      isActive: true,
    });

    // Put 1 pair of skuSplit ONLY at outlet and 1 pair at default warehouse (so 2 pairs need SPLIT)
    await locationInventoryService.adjustStock({
      sku: skuSplit,
      locationId: outlet._id.toString(),
      mode: 'set',
      quantity: 1,
      reason: 'Seed outlet',
    });
    await locationInventoryService.adjustStock({
      sku: skuSplit,
      locationId: defaultWh._id.toString(),
      mode: 'set',
      quantity: 1,
      reason: 'Seed WH',
    });

    // Place a split COD order for 2 pairs (allocates 1 outlet + 1 WH)
    const ordRes = await request(app)
      .post('/api/orders')
      .set(auth(customerToken))
      .send({
        customerName: 'Split Patron',
        customerEmail,
        customerPhone: '9811099887',
        paymentMethod: 'cod',
        items: [{ productId: product.id, variantSku: skuSplit, size: 'UK 8', color: 'Black', quantity: 2 }],
        shippingAddress: { ...shippingAddress, city: 'Jaipur', state: 'Rajasthan', pincode: '302001' },
      });
    expect(ordRes.status).toBe(201);
    const ord = ordRes.body.order;
    orderIds.push(ord._id);

    // Move to delivered & return ONLY 1 pair
    const supOrd = await SupplierOrder.findOne({ customerOrder: ord._id });
    for (const s of ['processing', 'shipped', 'delivered'] as const) {
      await supplierFulfillmentService.transitionSupplierOrderStatus(supOrd!._id.toString(), s);
    }

    const ret = await request(app)
      .post('/api/returns')
      .set(auth(customerToken))
      .send({ orderId: ord._id, type: 'return', items: [{ sku: skuSplit, quantity: 1, reason: 'Changed mind' }] });
    expect(ret.status).toBe(201);
    for (const s of ['approved', 'pickup_scheduled', 'inspected', 'refund_processed']) {
      const m = await request(app).patch(`/api/admin/returns/${ret.body.returnRequest._id}`).set(auth(adminToken)).send({ status: s });
      expect(m.status).toBe(200);
    }

    // Total LocationInventory available for skuSplit across both hubs must equal 1 (NOT 2!)
    const locs = await LocationInventory.find({ variantSku: skuSplit }).lean();
    const totalAvailLoc = locs.reduce((s, l) => s + l.available, 0);
    expect(totalAvailLoc).toBe(1);

    // Buyer 2 adds that 1 remaining pair to an unpaid Razorpay checkout -> availableStock becomes 0
    const holdRes = await request(app)
      .post('/api/orders')
      .set(auth(secondUserToken))
      .send({
        customerName: 'Hold Buyer',
        customerEmail: secondEmail,
        customerPhone: '9811099887',
        items: [{ productId: product.id, variantSku: skuSplit, size: 'UK 8', color: 'Black', quantity: 1 }],
        shippingAddress,
      });
    expect(holdRes.status).toBe(201);
    orderIds.push(holdRes.body.order._id);

    // Customer cannot add reserved-only pair into cart even though Product.variants.stock reflects onHand
    const cartBlocked = await request(app)
      .post('/api/cart/items')
      .set(auth(customerToken))
      .send({ productId: product.id, variantSku: skuSplit, size: 'UK 8', color: 'Black', quantity: 1 });
    expect(cartBlocked.status).toBe(400);

    // Deactivating the sole online location holding skuSplit (once outlet is deactivated & WH balance zeroed/removed) zeroes storefront stock
    await locationInventoryService.updateLocation(
      outlet._id.toString(),
      { isActive: false },
      { email: 'admin@footzi.in', role: 'admin' }
    );
    await LocationInventory.deleteMany({ location: defaultWh._id, variantSku: skuSplit });
    await locationInventoryService.syncStorefrontInventoryForSku(skuSplit);
    const zeroInv = await Inventory.findOne({ variantSku: skuSplit }).lean();
    expect(zeroInv!.availableStock).toBe(0);

    // Admin PATCH coercion rejects empty string / boolean / null
    for (const bad of ['', null, false]) {
      const patchRes = await request(app)
        .patch(`/api/admin/inventory/${sku}`)
        .set(auth(adminToken))
        .send({ availableStock: bad });
      expect(patchRes.status).toBe(400);
    }
  });

  it('blocks product deletion with open PurchaseOrder & propagates catalog DB outages as 503 no-store', async () => {
    const poProd = await Product.create({
      name: `PatchB PO Guard ${stamp}`,
      slug: `patchb-po-guard-${stamp}`,
      description: 'PO deletion guard test product',
      category: 'Oxfords',
      price: 4500,
      originalPrice: 5000,
      images: ['https://images.unsplash.com/photo-1614252235316-8c857d38b5f4'],
      colors: [{ name: 'Tan', hex: '#8C4E28', imageIndex: 0 }],
      sizes: ['UK 8'],
      variants: [{ sku: `${sku}-PO`, size: 'UK 8', color: 'Tan', colorHex: '#8C4E28', stock: 3 }],
    });

    const po = await PurchaseOrder.create({
      poNumber: `PO-PB-${String(stamp).slice(-5)}`,
      supplier: sup._id,
      supplierSnapshot: {
        name: sup.name,
        code: sup.code,
        contactPerson: sup.contactPerson,
        email: sup.email,
        phone: sup.phone,
        address: sup.address,
        city: sup.city,
        state: sup.state,
      },
      destinationLocation: defaultWh._id,
      locationSnapshot: {
        code: defaultWh.code,
        name: defaultWh.name,
        type: defaultWh.type,
      },
      status: 'submitted',
      totalOrderedQty: 5,
      totalReceivedQty: 0,
      totalDamagedQty: 0,
      subtotalCost: 10000,
      lines: [
        {
          sku: `${sku}-PO`,
          product: poProd._id,
          productName: poProd.name,
          size: 'UK 8',
          color: 'Tan',
          orderedQty: 5,
          receivedQty: 0,
          damagedQty: 0,
          unitCost: 2000,
          lineTotal: 10000,
        },
      ],
    });
    poIds.push(po._id.toString());

    const delBlocked = await request(app)
      .delete(`/api/admin/products/${poProd._id}`)
      .set(auth(adminToken));
    expect(delBlocked.status).toBe(400);
    expect(delBlocked.body.error).toMatch(/purchase order/i);

    await PurchaseOrder.deleteOne({ _id: po._id });
    await Product.deleteOne({ _id: poProd._id });

    cacheService.invalidatePrefix('products:');
    const dbSpy = vi.spyOn(Product, 'find').mockImplementationOnce(() => {
      throw new Error('Simulated DB outage');
    });
    try {
      const outRes = await request(app).get(`/api/products?search=PatchB${stamp}`);
      expect(outRes.status).toBe(503);
      expect(outRes.headers['cache-control']).toBe('no-store');
    } finally {
      dbSpy.mockRestore();
    }
  });
});
