import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import { Order } from '../models/Order.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { StockTransfer } from '../models/StockTransfer.js';
import { ReturnRequest } from '../models/ReturnRequest.js';
import { Cart } from '../models/Cart.js';
import { Product } from '../models/Product.js';
import { User } from '../models/User.js';
import { reportService } from '../services/reportService.js';
import { authService } from '../services/authService.js';

describe('Phase 4: performance, indexes, bounded arrays & rating default', () => {
  const stamp = Date.now();
  let testUserId: mongoose.Types.ObjectId;

  beforeAll(async () => {
    if (mongoose.connection.readyState === 0) await connectDB();
    const user = await User.create({
      name: 'Addr Limit User',
      email: `p4-addr-${stamp}@example.com`,
      passwordHash: 'hash',
      role: 'customer',
      addresses: Array.from({ length: 20 }, (_, i) => ({
        name: `Addr ${i}`,
        phone: '9876543210',
        addressLine: `${i + 1} Test Street`,
        city: 'Agra',
        state: 'Uttar Pradesh',
        pincode: '282001',
        isDefault: i === 0,
      })),
    });
    testUserId = user._id as mongoose.Types.ObjectId;
  });

  afterAll(async () => {
    await User.deleteOne({ _id: testUserId });
    await mongoose.connection.close();
  });

  it('fetches allCustomers CSV rows in a single Order.aggregate call (no N+1 loop)', async () => {
    const aggSpy = vi.spyOn(Order, 'aggregate').mockResolvedValueOnce([
      { email: 'a@example.com', customerName: 'A', customerPhone: '', orders: 2, spent: 5000, hasAccount: true },
    ] as any);

    const rows = await reportService.allCustomers(500);
    expect(aggSpy).toHaveBeenCalledTimes(1);
    expect(rows).toHaveLength(1);
    const pipeline = aggSpy.mock.calls[0][0] as any[];
    expect(pipeline.some((stage) => stage.$limit === 500)).toBe(true);
    aggSpy.mockRestore();
  });

  it('defines Phase 4 MongoDB indexes for coupons, gateway orders, SKUs, and carts', () => {
    const hasIndex = (schema: mongoose.Schema, key: string) =>
      schema.indexes().some(([fields]) => Object.prototype.hasOwnProperty.call(fields, key));

    expect(hasIndex(Order.schema, 'couponCode')).toBe(true);
    expect(hasIndex(Order.schema, 'paymentDetails.gatewayOrderId')).toBe(true);
    expect(hasIndex(PurchaseOrder.schema, 'lines.sku')).toBe(true);
    expect(hasIndex(StockTransfer.schema, 'lines.sku')).toBe(true);
    expect(hasIndex(ReturnRequest.schema, 'items.sku')).toBe(true);
    expect(hasIndex(ReturnRequest.schema, 'items.replacementSku')).toBe(true);
    expect(hasIndex(Cart.schema, 'items.product')).toBe(true);
  });

  it('defaults Product.rating to 0 instead of a fabricated 4.8 when unreviewed', () => {
    const ratingPath = Product.schema.path('rating') as any;
    expect(ratingPath.defaultValue).toBe(0);
  });

  it('caps User.addresses at 20 entries to prevent unbounded document growth', async () => {
    await expect(
      authService.addAddress(testUserId.toString(), {
        name: 'Overflow Addr',
        phone: '9876543210',
        addressLine: '21 Overflow Road',
        city: 'Agra',
        state: 'Uttar Pradesh',
        pincode: '282001',
        isDefault: false,
      })
    ).rejects.toThrow(/up to 20/i);
  });
});
