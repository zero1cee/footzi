import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { connectDB } from '../config/db.js';
import { maskPersonalData } from '../middleware/auth.js';
import { emailService, testOutbox } from '../services/emailService.js';
import { Coupon } from '../models/Coupon.js';
import { couponService } from '../services/couponService.js';
import { Order } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { Inventory } from '../models/Inventory.js';
import { LocationInventory } from '../models/LocationInventory.js';
import { locationInventoryService } from '../services/locationInventoryService.js';
import { orderService } from '../services/orderService.js';
import { User } from '../models/User.js';
import { Setting } from '../models/Setting.js';

const app = createApp();
const stamp = Date.now();

describe('Phase 1 security, concurrency & integrity hardening', () => {
  const createdProductIds: any[] = [];
  const createdUserIds: any[] = [];
  const createdOrderIds: any[] = [];
  const createdCouponCodes: string[] = [];

  beforeAll(async () => {
    await connectDB();
  });

  beforeEach(() => {
    testOutbox.length = 0;
  });

  afterAll(async () => {
    if (createdOrderIds.length) await Order.deleteMany({ _id: { $in: createdOrderIds } });
    if (createdCouponCodes.length) await Coupon.deleteMany({ code: { $in: createdCouponCodes } });
    if (createdProductIds.length) {
      await LocationInventory.deleteMany({ product: { $in: createdProductIds } });
      await Inventory.deleteMany({ product: { $in: createdProductIds } });
      await Product.deleteMany({ _id: { $in: createdProductIds } });
    }
    if (createdUserIds.length) await User.deleteMany({ _id: { $in: createdUserIds } });
    await mongoose.connection.close();
  });

  it('sends password reset links with the token in the URL fragment (#token=), never query string', async () => {
    await emailService.passwordReset({ name: 'Test', email: 'buyer@example.com' }, 'a'.repeat(64), 60);
    const mail = testOutbox[0];
    expect(mail.html).toContain('/reset-password#token=');
    expect(mail.text).toContain('/reset-password#token=');
    expect(mail.html).not.toContain('/reset-password?token=');
    expect(mail.text).not.toContain('/reset-password?token=');
  });

  it('masks updatedBy, account.name, and addresses[].name for demo_admin', () => {
    const masked = maskPersonalData({
      updatedBy: 'owner@footzi.in',
      account: { name: 'Real Customer', email: 'real@example.com' },
      addresses: [{ name: 'Home Recipient', phone: '9876543210', addressLine: '12 Main St', pincode: '282001' }],
    });
    expect(masked.updatedBy).not.toBe('owner@footzi.in');
    expect(masked.account.name).toBe('••••••');
    expect(masked.account.email).toBe('r***@example.com');
    expect(masked.addresses[0].name).toBe('••••••');
    expect(masked.addresses[0].phone).toBe('••••••');
    expect(masked.addresses[0].addressLine).toBe('••••••');
  });

  it('masks customer PII on admin order endpoints for reports_viewer', async () => {
    const viewer = await User.create({
      name: 'Report Viewer',
      email: `rv-${stamp}@footzi.in`,
      passwordHash: 'hashed-pw-not-used',
      role: 'reports_viewer',
    });
    createdUserIds.push(viewer._id);
    const viewerToken = viewer.generateAuthToken();

    const order = await Order.create({
      orderNumber: `FTZ-P1-${stamp}`,
      isGuest: true,
      customerName: 'Aarav Sharma',
      customerEmail: `aarav-${stamp}@example.com`,
      customerPhone: '9876543210',
      items: [
        {
          product: new mongoose.Types.ObjectId(),
          name: 'Test Shoe',
          sku: `P1-SKU-${stamp}`,
          size: 'UK 8',
          color: 'Black',
          unitPrice: 2000,
          quantity: 1,
          lineTotal: 2000,
          image: '/images/products/test.jpg',
        },
      ],
      shippingAddress: {
        name: 'Aarav Sharma',
        phone: '9876543210',
        addressLine: '42 Civil Lines',
        city: 'Agra',
        state: 'Uttar Pradesh',
        pincode: '282001',
      },
      subtotal: 2000,
      discount: 0,
      shippingFee: 0,
      total: 2000,
      paymentStatus: 'paid',
      orderStatus: 'confirmed',
    });
    createdOrderIds.push(order._id);

    const listRes = await request(app).get('/api/admin/orders').set('Authorization', `Bearer ${viewerToken}`);
    expect(listRes.status).toBe(200);
    const found = (listRes.body.orders || []).find((o: any) => o.orderNumber === order.orderNumber);
    expect(found).toBeDefined();
    expect(found.customerName).toBe('••••••');
    expect(found.customerEmail).toContain('***');
    expect(found.shippingAddress.addressLine).toBe('••••••');

    const detailRes = await request(app).get(`/api/admin/orders/${order._id}`).set('Authorization', `Bearer ${viewerToken}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.order.customerName).toBe('••••••');
    expect(detailRes.body.order.shippingAddress.phone).toBe('••••••');

    const orderRes = await request(app).get(`/api/orders/${order._id}`).set('Authorization', `Bearer ${viewerToken}`);
    expect(orderRes.status).toBe(200);
    expect(orderRes.body.customerName).toBe('••••••');
    expect(orderRes.body.customerEmail).toContain('***');
  });

  it('atomically enforces coupon usageLimit via claimUsage and restores on releaseUsage', async () => {
    const code = `ONCE${String(stamp).slice(-6)}`;
    createdCouponCodes.push(code);
    await Coupon.create({
      code,
      type: 'flat',
      value: 200,
      usageLimit: 1,
      usedCount: 0,
      isActive: true,
    });

    const results = await Promise.all([couponService.claimUsage(code), couponService.claimUsage(code)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(results.filter((r) => !r)).toHaveLength(1);

    await couponService.releaseUsage(code);
    expect(await couponService.claimUsage(code)).toBe(true);
  });

  it('caps active unshipped COD orders per customer to prevent stock draining', async () => {
    const sku = `P1-COD-${stamp}`;
    const product = await Product.create({
      name: 'COD Cap Sneaker',
      slug: `cod-cap-${stamp}`,
      description: 'Sneaker for COD cap test',
      category: 'Sneakers',
      price: 2500,
      originalPrice: 3000,
      images: ['/images/products/test.jpg'],
      colors: [{ name: 'White', hex: '#ffffff', imageIndex: 0 }],
      sizes: ['UK 8'],
      variants: [{ sku, size: 'UK 8', color: 'White', colorHex: '#ffffff', stock: 20 }],
    });
    createdProductIds.push(product._id);

    const inv = await Inventory.create({
      product: product._id,
      variantSku: sku,
      size: 'UK 8',
      color: 'White',
      availableStock: 20,
      reservedStock: 0,
      reorderThreshold: 2,
    });
    await locationInventoryService.ensureLocationBalanceForSku(sku, undefined, {
      availableStock: inv.availableStock,
      reservedStock: 0,
    });

    const email = `cod-buyer-${stamp}@example.com`;
    const baseDto = {
      isGuest: true,
      customerName: 'COD Buyer',
      customerEmail: email,
      customerPhone: '9876543211',
      items: [{ productId: String(product._id), variantSku: sku, size: 'UK 8', color: 'White', quantity: 1 }],
      shippingAddress: {
        name: 'COD Buyer',
        phone: '9876543211',
        addressLine: '10 MG Road',
        city: 'Agra',
        state: 'Uttar Pradesh',
        pincode: '282001',
      },
      paymentMethod: 'cod' as const,
    };

    const existingCod = await Setting.findOne({ key: 'shop' }).lean();
    if (existingCod && existingCod.codEnabled === false) {
      await Setting.updateOne({ key: 'shop' }, { $set: { codEnabled: true } });
    }
    try {
      for (let i = 0; i < 3; i++) {
        const o = await orderService.createOrder(baseDto);
        createdOrderIds.push(o._id);
      }
      await expect(orderService.createOrder(baseDto)).rejects.toThrow(/active Cash on Delivery orders/i);
    } finally {
      if (existingCod && existingCod.codEnabled === false) {
        await Setting.updateOne({ key: 'shop' }, { $set: { codEnabled: false } });
      }
    }
  });
});
