import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { connectDB } from '../config/db.js';
import { User } from '../models/User.js';
import { Order } from '../models/Order.js';
import { IdempotencyKey, withIdempotency } from '../models/IdempotencyKey.js';
import { registerSchema, loginSchema } from '../validators/authValidators.js';
import { csvCell } from '../services/reportService.js';
import { productService } from '../services/productService.js';
import { paymentService } from '../services/paymentService.js';
import { RAZORPAY_CONFIG } from '../config/razorpay.js';

describe('Phase 3 Hardening: request limits, refund RBAC, validation, idempotency', () => {
  let app: any;
  let adminToken: string;
  let fulfOpToken: string;
  const createdUserIds: mongoose.Types.ObjectId[] = [];
  const createdOrderIds: mongoose.Types.ObjectId[] = [];
  const stamp = Date.now();

  beforeAll(async () => {
    if (mongoose.connection.readyState === 0) await connectDB();
    app = createApp();

    const admin = await User.create({
      name: 'P3 Admin',
      email: `p3-admin-${stamp}@example.com`,
      passwordHash: 'Password123!',
      role: 'admin',
    });
    const fulfOp = await User.create({
      name: 'P3 Fulfillment',
      email: `p3-fulf-${stamp}@example.com`,
      passwordHash: 'Password123!',
      role: 'fulfillment_operator',
    });
    createdUserIds.push(admin._id as mongoose.Types.ObjectId, fulfOp._id as mongoose.Types.ObjectId);
    adminToken = admin.generateAuthToken();
    fulfOpToken = fulfOp.generateAuthToken();
  });

  afterAll(async () => {
    await Order.deleteMany({ _id: { $in: createdOrderIds } });
    await User.deleteMany({ _id: { $in: createdUserIds } });
    await IdempotencyKey.deleteMany({ scope: `p3-lease-${stamp}` });
    await mongoose.connection.close();
  });

  it('keeps /api/health minimal and gates /api/admin/health behind auth + settings:read', async () => {
    const pub = await request(app).get('/api/health');
    expect(pub.status).toBe(200);
    expect(pub.body.status).toBe('online');
    expect(pub.body.workers).toBeUndefined();
    expect(pub.body.email).toBeUndefined();

    expect((await request(app).get('/api/admin/health')).status).toBe(401);
    expect((await request(app).get('/api/admin/health').set('Authorization', `Bearer ${fulfOpToken}`)).status).toBe(403);
    expect((await request(app).get('/api/admin/health').set('Authorization', `Bearer ${adminToken}`)).status).toBe(200);
  });

  it('rejects unauthenticated image uploads before the 8MB parser runs', async () => {
    const res = await request(app).post('/api/admin/products/upload-image').send({ image: 'data:image/png;base64,abc' });
    expect(res.status).toBe(401);
  });

  it('prevents fulfillment_operator from issuing refunds or cancelling paid orders', async () => {
    const order = await Order.create({
      orderNumber: `FTZ-P3-${stamp}`,
      user: createdUserIds[0],
      customerEmail: `buyer-${stamp}@example.com`,
      customerName: 'P3 Buyer',
      customerPhone: '9876543210',
      items: [
        {
          product: new mongoose.Types.ObjectId(),
          name: 'Oxford',
          sku: `P3-SKU-${stamp}`,
          size: 'UK 8',
          color: 'Black',
          unitPrice: 2999,
          quantity: 1,
          lineTotal: 2999,
          image: 'https://example.com/shoe.png',
        },
      ],
      shippingAddress: {
        name: 'P3 Buyer',
        phone: '9876543210',
        addressLine: '12 Test Street',
        city: 'Agra',
        state: 'Uttar Pradesh',
        pincode: '282001',
      },
      subtotal: 2999,
      shippingFee: 0,
      discount: 0,
      total: 2999,
      paymentStatus: 'paid',
      orderStatus: 'confirmed',
      paymentDetails: { method: 'razorpay', gatewayOrderId: `order_p3_${stamp}`, gatewayPaymentId: `pay_p3_${stamp}` },
    });
    createdOrderIds.push(order._id as mongoose.Types.ObjectId);

    const cancelRes = await request(app)
      .post(`/api/admin/orders/${order._id}/cancel`)
      .set('Authorization', `Bearer ${fulfOpToken}`)
      .send({ reason: 'test' });
    expect(cancelRes.status).toBe(403);
    expect(cancelRes.body.error).toMatch(/orders:refund/);

    const refundRes = await request(app)
      .post(`/api/admin/orders/${order._id}/refund`)
      .set('Authorization', `Bearer ${fulfOpToken}`)
      .send({});
    expect(refundRes.status).toBe(403);
    expect(refundRes.body.error).toMatch(/orders:refund/);
  });

  it('caps password length at 128 characters on register and login schemas', () => {
    const tooLong = 'a'.repeat(129);
    expect(registerSchema.safeParse({ name: 'Test User', email: 'a@b.com', password: tooLong }).success).toBe(false);
    expect(loginSchema.safeParse({ email: 'a@b.com', password: tooLong }).success).toBe(false);
  });

  it('escapes leading-whitespace CSV formula payloads', () => {
    expect(csvCell('  =SUM(A1:A2)')).toBe("'  =SUM(A1:A2)");
    expect(csvCell('\t@cmd')).toBe("'\t@cmd");
  });

  it('returns null from toggleProductActive for invalid ObjectIds', async () => {
    expect(await productService.toggleProductActive('not-an-object-id')).toBeNull();
  });

  it('rejects webhooks missing rawBody when webhook secret is configured', async () => {
    const prev = RAZORPAY_CONFIG.webhook_secret;
    RAZORPAY_CONFIG.webhook_secret = 'whsec_phase3_real_secret_123456';
    try {
      await expect(paymentService.handleWebhook({ event: 'payment.failed' }, 'sig', undefined, 'evt_raw_missing')).rejects.toThrow(
        /raw request body/i
      );
    } finally {
      RAZORPAY_CONFIG.webhook_secret = prev;
    }
  });

  it('reclaims a stale processing IdempotencyKey older than the lease window', async () => {
    const scope = `p3-lease-${stamp}`;
    const key = 'stale-key-1';
    const staleDate = new Date(Date.now() - 120 * 1000);
    await IdempotencyKey.collection.insertOne({ scope, key, status: 'processing', createdAt: staleDate });

    const out = await withIdempotency(scope, key, async () => ({ recovered: true }));
    expect(out.replayed).toBe(false);
    expect(out.result).toEqual({ recovered: true });
  });
});
