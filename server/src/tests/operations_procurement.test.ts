import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { connectDB } from '../config/db.js';
import { Product } from '../models/Product.js';
import { Inventory } from '../models/Inventory.js';
import { Location } from '../models/Location.js';
import { LocationInventory } from '../models/LocationInventory.js';
import { InventoryMovement } from '../models/InventoryMovement.js';
import { AuditLog } from '../models/AuditLog.js';
import { IdempotencyKey } from '../models/IdempotencyKey.js';
import { Supplier } from '../models/Supplier.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { PurchaseOrderReceipt } from '../models/PurchaseOrderReceipt.js';
import { StockTransfer } from '../models/StockTransfer.js';
import { StockTransferReceipt } from '../models/StockTransferReceipt.js';
import { Order } from '../models/Order.js';
import { Payment } from '../models/Payment.js';
import { SupplierOrder } from '../models/SupplierOrder.js';
import { ReturnRequest } from '../models/ReturnRequest.js';
import { locationInventoryService } from '../services/locationInventoryService.js';

const app = createApp();
const stamp = Date.now();
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('Operations, Location Inventory, Procurement POs & Stock Transfers', () => {
  let adminToken = '';
  let demoAdminToken = '';
  let product: any;
  const skuA = `FTZ-OPS-${stamp}-A`;
  const skuB = `FTZ-OPS-${stamp}-B`;
  const supplierCode = `SUP-OPS-${String(stamp).slice(-6)}`;
  const outletCode = `LOC-OUT-${String(stamp).slice(-6)}`;
  const createdOrderIds: string[] = [];
  const createdPoIds: string[] = [];
  const createdTransferIds: string[] = [];
  let supplierDoc: any;
  let outletLoc: any;
  let defaultWarehouse: any;

  const login = async (email: string, password = 'Footzi@2026') => {
    const res = await request(app).post('/api/auth/login').send({ email, password });
    expect(res.status).toBe(200);
    return res.body.token as string;
  };

  beforeAll(async () => {
    await connectDB();
    adminToken = await login('admin@footzi.in');
    demoAdminToken = await login('demo-admin@footzi.in');

    defaultWarehouse = await locationInventoryService.ensureDefaultWarehouse();

    product = await Product.create({
      name: `Ops Heritage Derby ${stamp}`,
      slug: `ops-heritage-derby-${stamp}`,
      description: 'Hand-welted calfskin derby used in operational workflow tests',
      category: 'Oxfords',
      price: 5500,
      originalPrice: 6500,
      images: ['https://images.unsplash.com/photo-1614252235316-8c857d38b5f4'],
      colors: [{ name: 'Chestnut', hex: '#7B3F22', imageIndex: 0 }],
      sizes: ['UK 8', 'UK 9'],
      variants: [
        { sku: skuA, size: 'UK 8', color: 'Chestnut', colorHex: '#7B3F22', stock: 20 },
        { sku: skuB, size: 'UK 9', color: 'Chestnut', colorHex: '#7B3F22', stock: 12 },
      ],
    });

    await Inventory.create([
      { variantSku: skuA, product: product._id, size: 'UK 8', color: 'Chestnut', availableStock: 20, reservedStock: 2 },
      { variantSku: skuB, product: product._id, size: 'UK 9', color: 'Chestnut', availableStock: 12, reservedStock: 0 },
    ]);
  });

  afterAll(async () => {
    await PurchaseOrderReceipt.deleteMany({ purchaseOrder: { $in: createdPoIds } });
    await PurchaseOrder.deleteMany({ _id: { $in: createdPoIds } });
    await StockTransferReceipt.deleteMany({ stockTransfer: { $in: createdTransferIds } });
    await StockTransfer.deleteMany({ _id: { $in: createdTransferIds } });
    await SupplierOrder.deleteMany({ customerOrder: { $in: createdOrderIds } });
    await ReturnRequest.deleteMany({ order: { $in: createdOrderIds } });
    await Payment.deleteMany({ order: { $in: createdOrderIds } });
    await Order.deleteMany({ _id: { $in: createdOrderIds } });
    await InventoryMovement.deleteMany({ variantSku: { $in: [skuA, skuB] } });
    await LocationInventory.deleteMany({ variantSku: { $in: [skuA, skuB] } });
    await Inventory.deleteMany({ variantSku: { $in: [skuA, skuB] } });
    await AuditLog.deleteMany({
      $or: [
        { entityRef: { $in: [skuA, skuB, supplierCode, outletCode] } },
        { entityId: { $in: [...createdPoIds, ...createdTransferIds] } },
      ],
    });
    await IdempotencyKey.deleteMany({ key: new RegExp(`^ops-${stamp}`) });
    if (supplierDoc?._id) await Supplier.deleteOne({ _id: supplierDoc._id });
    if (outletLoc?._id) await Location.deleteOne({ _id: outletLoc._id });
    if (product?._id) await Product.deleteOne({ _id: product._id });
    await mongoose.connection.close();
  });

  it('backfills legacy global Inventory into default Agra warehouse idempotently without double-counting', async () => {
    const first = await locationInventoryService.backfillDefaultWarehouseInventory([skuA, skuB]);
    expect(first.totalGlobalSkus).toBe(2);
    expect(first.backfilled).toBe(2);

    const balA1 = await LocationInventory.findOne({ location: defaultWarehouse._id, variantSku: skuA });
    expect(balA1).toBeTruthy();
    expect(balA1!.available).toBe(20);
    expect(balA1!.reserved).toBe(2);
    expect(balA1!.onHand).toBe(22);

    // Run backfill a second time on the same SKUs — must be strictly idempotent
    const second = await locationInventoryService.backfillDefaultWarehouseInventory([skuA, skuB]);
    expect(second.backfilled).toBe(0);
    expect(second.alreadyMapped).toBe(2);
    const countA = await LocationInventory.countDocuments({ location: defaultWarehouse._id, variantSku: skuA });
    expect(countA).toBe(1);
    const backfillMovements = await InventoryMovement.countDocuments({
      location: defaultWarehouse._id,
      variantSku: skuA,
      movementType: 'opening_backfill',
    });
    expect(backfillMovements).toBe(1);
  });

  it('enforces required reason, idempotency, and concurrency-safe non-negative stock on manual adjustments', async () => {
    // Missing reason rejected
    const badReason = await request(app)
      .post(`/api/admin/inventory/${skuA}/adjustments`)
      .set(auth(adminToken))
      .send({ locationId: defaultWarehouse._id.toString(), mode: 'delta', quantity: -1, reason: 'no' });
    expect(badReason.status).toBe(400);

    // Idempotent adjustment replay
    const idemKey = `ops-${stamp}-adj-1`;
    const firstAdj = await request(app)
      .post(`/api/admin/inventory/${skuA}/adjustments`)
      .set(auth(adminToken))
      .set('Idempotency-Key', idemKey)
      .send({ locationId: defaultWarehouse._id.toString(), mode: 'delta', quantity: 5, reason: 'Recount found extra shelf cartons' });
    expect(firstAdj.status).toBe(200);
    expect(firstAdj.body.locationInventory.available).toBe(25);

    const replayAdj = await request(app)
      .post(`/api/admin/inventory/${skuA}/adjustments`)
      .set(auth(adminToken))
      .set('Idempotency-Key', idemKey)
      .send({ locationId: defaultWarehouse._id.toString(), mode: 'delta', quantity: 5, reason: 'Recount found extra shelf cartons' });
    expect(replayAdj.status).toBe(200);
    expect(replayAdj.body.replayed).toBe(true);
    expect(replayAdj.body.locationInventory.available).toBe(25);

    // Concurrent -10 adjustments against 25 available -> at most 2 succeed, 3rd rejected cleanly without negative stock
    const concurrentResults = await Promise.all([
      request(app)
        .post(`/api/admin/inventory/${skuA}/adjustments`)
        .set(auth(adminToken))
        .send({ locationId: defaultWarehouse._id.toString(), mode: 'delta', quantity: -10, reason: 'Parallel deduction 1' }),
      request(app)
        .post(`/api/admin/inventory/${skuA}/adjustments`)
        .set(auth(adminToken))
        .send({ locationId: defaultWarehouse._id.toString(), mode: 'delta', quantity: -10, reason: 'Parallel deduction 2' }),
      request(app)
        .post(`/api/admin/inventory/${skuA}/adjustments`)
        .set(auth(adminToken))
        .send({ locationId: defaultWarehouse._id.toString(), mode: 'delta', quantity: -10, reason: 'Parallel deduction 3' }),
    ]);

    const okCount = concurrentResults.filter((r) => r.status === 200).length;
    const failCount = concurrentResults.filter((r) => r.status === 400).length;
    expect(okCount).toBe(2);
    expect(failCount).toBe(1);

    const balAfter = await LocationInventory.findOne({ location: defaultWarehouse._id, variantSku: skuA });
    expect(balAfter!.available).toBe(5);
    expect(balAfter!.onHand).toBe(7);

    // Replenish +15 back to 20 available so later tests have clean stock
    await request(app)
      .post(`/api/admin/inventory/${skuA}/adjustments`)
      .set(auth(adminToken))
      .send({ locationId: defaultWarehouse._id.toString(), mode: 'delta', quantity: 15, reason: 'Restore test baseline stock' });
  });

  it('executes supplier PO draft -> internal submit -> partial/full receive with idempotency and over-receipt rejection', async () => {
    const supRes = await request(app)
      .post('/api/admin/suppliers')
      .set(auth(adminToken))
      .send({
        name: 'Taj Leather Guild Pvt Ltd',
        code: supplierCode,
        contactPerson: 'Farhan Qureshi',
        email: `supplier-${stamp}@tajleather.example.com`,
        phone: '9876501234',
        address: 'Plot 14, Sikandra Industrial Area',
        city: 'Agra',
        state: 'Uttar Pradesh',
        leadTimeDays: 10,
      });
    expect(supRes.status).toBe(201);
    supplierDoc = supRes.body.supplier;

    const beforeBal = await LocationInventory.findOne({ location: defaultWarehouse._id, variantSku: skuA });
    const stockBefore = beforeBal!.available;

    // Create draft PO
    const poRes = await request(app)
      .post('/api/admin/purchase-orders')
      .set(auth(adminToken))
      .send({
        supplierId: supplierDoc._id,
        destinationLocationId: defaultWarehouse._id.toString(),
        notes: 'Autumn batch production',
        lines: [
          { sku: skuA, orderedQty: 10, unitCost: 1850 },
          { sku: skuB, orderedQty: 4, unitCost: 1850 },
        ],
      });
    expect(poRes.status).toBe(201);
    const po = poRes.body.purchaseOrder;
    createdPoIds.push(po._id);
    expect(po.status).toBe('draft');
    expect(po.subtotalCost).toBe(10 * 1850 + 4 * 1850);

    // Draft does NOT alter inventory
    const midBal = await LocationInventory.findOne({ location: defaultWarehouse._id, variantSku: skuA });
    expect(midBal!.available).toBe(stockBefore);

    // Receiving draft directly must fail
    const badRecvDraft = await request(app)
      .post(`/api/admin/purchase-orders/${po._id}/receive`)
      .set(auth(adminToken))
      .send({ lines: [{ sku: skuA, receivedQty: 1, damagedQty: 0 }] });
    expect(badRecvDraft.status).toBe(400);

    // Submit internally (no supplier email sent; no stock added yet)
    const submitRes = await request(app)
      .post(`/api/admin/purchase-orders/${po._id}/submit`)
      .set(auth(adminToken))
      .send({ idempotencyKey: `ops-${stamp}-po-sub` });
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.purchaseOrder.status).toBe('submitted');
    expect(submitRes.body.purchaseOrder.submissionMode).toBe('internal_record');

    // Editing submitted PO must fail
    const badPatch = await request(app)
      .patch(`/api/admin/purchase-orders/${po._id}`)
      .set(auth(adminToken))
      .send({ notes: 'Should reject' });
    expect(badPatch.status).toBe(400);

    // Over-receipt must fail with zero side effects
    const overRecv = await request(app)
      .post(`/api/admin/purchase-orders/${po._id}/receive`)
      .set(auth(adminToken))
      .send({ lines: [{ sku: skuA, receivedQty: 11, damagedQty: 0 }] });
    expect(overRecv.status).toBe(400);

    // Partial receive: +4 good, +1 damaged on skuA -> only +4 enters sellable stock
    const recvKey = `ops-${stamp}-po-recv-1`;
    const partRes = await request(app)
      .post(`/api/admin/purchase-orders/${po._id}/receive`)
      .set(auth(adminToken))
      .set('Idempotency-Key', recvKey)
      .send({
        locationId: defaultWarehouse._id.toString(),
        notes: 'Challan #1',
        lines: [{ sku: skuA, receivedQty: 4, damagedQty: 1, note: '1 heel scuffed' }],
      });
    expect(partRes.status).toBe(200);
    expect(partRes.body.purchaseOrder.status).toBe('partially_received');

    const afterPartBal = await LocationInventory.findOne({ location: defaultWarehouse._id, variantSku: skuA });
    expect(afterPartBal!.available).toBe(stockBefore + 4);

    // Retry duplicate receipt with identical Idempotency-Key -> zero double increment
    const replayPart = await request(app)
      .post(`/api/admin/purchase-orders/${po._id}/receive`)
      .set(auth(adminToken))
      .set('Idempotency-Key', recvKey)
      .send({
        locationId: defaultWarehouse._id.toString(),
        lines: [{ sku: skuA, receivedQty: 4, damagedQty: 1 }],
      });
    expect(replayPart.status).toBe(200);
    expect(replayPart.body.replayed).toBe(true);
    const afterReplayBal = await LocationInventory.findOne({ location: defaultWarehouse._id, variantSku: skuA });
    expect(afterReplayBal!.available).toBe(stockBefore + 4);

    // Full receive remaining units across both lines
    const finalRes = await request(app)
      .post(`/api/admin/purchase-orders/${po._id}/receive`)
      .set(auth(adminToken))
      .send({
        locationId: defaultWarehouse._id.toString(),
        lines: [
          { sku: skuA, receivedQty: 5, damagedQty: 0 },
          { sku: skuB, receivedQty: 4, damagedQty: 0 },
        ],
      });
    expect(finalRes.status).toBe(200);
    expect(finalRes.body.purchaseOrder.status).toBe('received');

    const afterFinalBalA = await LocationInventory.findOne({ location: defaultWarehouse._id, variantSku: skuA });
    expect(afterFinalBalA!.available).toBe(stockBefore + 9);
    const invSyncA = await Inventory.findOne({ variantSku: skuA });
    expect(invSyncA!.availableStock).toBe(afterFinalBalA!.available);

    // Cancel on completed PO must be rejected
    const badCancel = await request(app)
      .post(`/api/admin/purchase-orders/${po._id}/cancel`)
      .set(auth(adminToken))
      .send({ reason: 'Too late' });
    expect(badCancel.status).toBe(400);
  });

  it('handles multi-location transfers safely (same-location rejection, reserve, in-transit exclusion, partial discrepancy, idempotency)', async () => {
    const locRes = await request(app)
      .post('/api/admin/locations')
      .set(auth(adminToken))
      .send({
        code: outletCode,
        name: 'Khan Market Flagship Outlet',
        type: 'outlet',
        address: 'Shop 42, Middle Lane',
        city: 'New Delhi',
        state: 'Delhi',
        pincode: '110003',
        fulfillsOnlineOrders: true,
        isDemo: false,
      });
    expect(locRes.status).toBe(201);
    outletLoc = locRes.body.location;

    // Same source and destination must fail
    const sameLocRes = await request(app)
      .post('/api/admin/stock-transfers')
      .set(auth(adminToken))
      .send({
        fromLocationId: defaultWarehouse._id.toString(),
        toLocationId: defaultWarehouse._id.toString(),
        reason: 'Invalid loop',
        lines: [{ sku: skuA, requestedQty: 2 }],
      });
    expect(sameLocRes.status).toBe(400);

    const startWhBal = await LocationInventory.findOne({ location: defaultWarehouse._id, variantSku: skuA });
    const whAvailBefore = startWhBal!.available;

    // Create draft transfer (WH -> Outlet for 5 pairs of skuA)
    const trRes = await request(app)
      .post('/api/admin/stock-transfers')
      .set(auth(adminToken))
      .send({
        fromLocationId: defaultWarehouse._id.toString(),
        toLocationId: outletLoc._id,
        reason: 'Outlet launch stock allocation',
        lines: [{ sku: skuA, requestedQty: 5 }],
      });
    expect(trRes.status).toBe(201);
    const tr = trRes.body.transfer;
    createdTransferIds.push(tr._id);

    // Approve reserves source available without changing onHand
    const appRes = await request(app)
      .post(`/api/admin/stock-transfers/${tr._id}/approve`)
      .set(auth(adminToken))
      .send({ idempotencyKey: `ops-${stamp}-tr-app` });
    expect(appRes.status).toBe(200);
    expect(appRes.body.transfer.status).toBe('approved');
    const whAfterApprove = await LocationInventory.findOne({ location: defaultWarehouse._id, variantSku: skuA });
    expect(whAfterApprove!.available).toBe(whAvailBefore - 5);
    expect(whAfterApprove!.reserved).toBe(startWhBal!.reserved + 5);

    // Dispatch deducts reserved & onHand at source, leaving 0 at destination while in transit
    const dspRes = await request(app)
      .post(`/api/admin/stock-transfers/${tr._id}/dispatch`)
      .set(auth(adminToken))
      .send({ idempotencyKey: `ops-${stamp}-tr-dsp` });
    expect(dspRes.status).toBe(200);
    expect(dspRes.body.transfer.status).toBe('dispatched');
    const whAfterDispatch = await LocationInventory.findOne({ location: defaultWarehouse._id, variantSku: skuA });
    expect(whAfterDispatch!.onHand).toBe(startWhBal!.onHand - 5);
    expect(whAfterDispatch!.reserved).toBe(startWhBal!.reserved);
    const outWhileInTransit = await LocationInventory.findOne({ location: outletLoc._id, variantSku: skuA });
    expect(outWhileInTransit?.available || 0).toBe(0);

    // Cancel after dispatch rejected
    const cancelAfterDispatch = await request(app)
      .post(`/api/admin/stock-transfers/${tr._id}/cancel`)
      .set(auth(adminToken))
      .send({ reason: 'Too late' });
    expect(cancelAfterDispatch.status).toBe(400);

    // Receive at destination: 3 good, 1 damaged, 1 missing -> +3 added to outlet available, status received
    const rcvKey = `ops-${stamp}-tr-rcv`;
    const rcvRes = await request(app)
      .post(`/api/admin/stock-transfers/${tr._id}/receive`)
      .set(auth(adminToken))
      .set('Idempotency-Key', rcvKey)
      .send({
        notes: '1 damaged box, 1 missing pair',
        lines: [{ sku: skuA, receivedQty: 3, damagedQty: 1, missingQty: 1, discrepancyNote: 'Seal torn' }],
      });
    expect(rcvRes.status).toBe(200);
    expect(rcvRes.body.transfer.status).toBe('received');

    const outAfterRecv = await LocationInventory.findOne({ location: outletLoc._id, variantSku: skuA });
    expect(outAfterRecv!.available).toBe(3);
    expect(outAfterRecv!.onHand).toBe(3);

    // Retry duplicate transfer receive with identical key -> zero double add
    const rcvReplay = await request(app)
      .post(`/api/admin/stock-transfers/${tr._id}/receive`)
      .set(auth(adminToken))
      .set('Idempotency-Key', rcvKey)
      .send({
        lines: [{ sku: skuA, receivedQty: 3, damagedQty: 1, missingQty: 1 }],
      });
    expect(rcvReplay.status).toBe(200);
    expect(rcvReplay.body.replayed).toBe(true);
    const outAfterReplay = await LocationInventory.findOne({ location: outletLoc._id, variantSku: skuA });
    expect(outAfterReplay!.available).toBe(3);
  });

  it('keeps storefront order placement & cancel compatible with location inventory and supports IST date-filtered analytics', async () => {
    const whBefore = await LocationInventory.findOne({ location: defaultWarehouse._id, variantSku: skuB });

    const orderRes = await request(app)
      .post('/api/orders/guest')
      .send({
        customerName: 'Aarav Ops',
        customerEmail: `ops-cust-${stamp}@example.com`,
        customerPhone: '9822334455',
        items: [{ productId: product.id, variantSku: skuB, size: 'UK 9', color: 'Chestnut', quantity: 2 }],
        shippingAddress: {
          name: 'Aarav Ops',
          phone: '9822334455',
          addressLine: '18 MG Road',
          city: 'Agra',
          state: 'Uttar Pradesh',
          pincode: '282001',
        },
      });
    expect(orderRes.status).toBe(201);
    const order = orderRes.body.order;
    createdOrderIds.push(order._id);

    const whAfterPlace = await LocationInventory.findOne({ location: defaultWarehouse._id, variantSku: skuB });
    expect(whAfterPlace!.reserved).toBe(whBefore!.reserved + 2);
    expect(whAfterPlace!.available).toBe(whBefore!.available - 2);

    // Mark order paid then partially refunded directly for analytics date range verification
    await Order.updateOne(
      { _id: order._id },
      { paymentStatus: 'paid', orderStatus: 'confirmed', refundedAmount: 500 }
    );

    const todayIst = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const ovRes = await request(app)
      .get(`/api/admin/analytics?from=${todayIst}&to=${todayIst}`)
      .set(auth(adminToken));
    expect(ovRes.status).toBe(200);
    expect(ovRes.body.kpis.grossSales).toBeGreaterThanOrEqual(order.total);
    expect(ovRes.body.kpis.refunds).toBeGreaterThanOrEqual(500);
    expect(ovRes.body.kpis.netSales).toBe(ovRes.body.kpis.grossSales - ovRes.body.kpis.refunds);
    expect(ovRes.body.locationSummary.length).toBeGreaterThanOrEqual(1);
    expect(ovRes.body.queues).toBeDefined();

    // Admin cancel via new endpoint returns stock & records audit
    const cancelRes = await request(app)
      .post(`/api/admin/orders/${order._id}/cancel`)
      .set(auth(adminToken))
      .send({ reason: 'Customer changed size preference' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.order.orderStatus).toBe('cancelled');
  });

  it('routes online orders to nearest fulfilling outlet or splits across hubs, fulfills from allocated hub, and restocks accurately on cancel', async () => {
    const outBefore = await LocationInventory.findOne({ location: outletLoc._id, variantSku: skuA });
    const whBefore = await LocationInventory.findOne({ location: defaultWarehouse._id, variantSku: skuA });
    expect(outBefore!.available).toBe(3);
    expect(whBefore!.available).toBeGreaterThanOrEqual(4);

    // 1. Order 2 units shipping to New Delhi -> should route strictly to matching Delhi outlet (outletLoc)
    const outletOrderRes = await request(app)
      .post('/api/orders/guest')
      .send({
        customerName: 'Riya Delhi',
        customerEmail: `delhi-cust-${stamp}@example.com`,
        customerPhone: '9811223344',
        items: [{ productId: product.id, variantSku: skuA, size: 'UK 8', color: 'Black', quantity: 2 }],
        shippingAddress: {
          name: 'Riya Delhi',
          phone: '9811223344',
          addressLine: '22 Khan Market',
          city: 'New Delhi',
          state: 'Delhi',
          pincode: '110003',
        },
      });
    expect(outletOrderRes.status).toBe(201);
    const outletOrder = outletOrderRes.body.order;
    createdOrderIds.push(outletOrder._id);

    expect(outletOrder.fulfillmentLocationCode).toBe(outletCode);
    expect(outletOrder.items[0].allocations).toHaveLength(1);
    expect(outletOrder.items[0].allocations[0].locationCode).toBe(outletCode);
    expect(outletOrder.items[0].allocations[0].quantity).toBe(2);

    const outAfterReserve = await LocationInventory.findOne({ location: outletLoc._id, variantSku: skuA });
    const whAfterReserve = await LocationInventory.findOne({ location: defaultWarehouse._id, variantSku: skuA });
    expect(outAfterReserve!.available).toBe(1);
    expect(outAfterReserve!.reserved).toBe(2);
    expect(whAfterReserve!.available).toBe(whBefore!.available);

    // Admin filter by fulfillment locationCode returns the outlet-routed order
    const filterRes = await request(app)
      .get(`/api/admin/orders?locationCode=${outletCode}`)
      .set(auth(adminToken));
    expect(filterRes.status).toBe(200);
    expect(filterRes.body.orders.some((o: any) => o._id === outletOrder._id)).toBe(true);

    // Simulate payment capture on allocated outlet and verify paid cancellation restocks back into outletLoc
    const invDoc = await Inventory.findOne({ variantSku: skuA });
    expect(await invDoc!.confirmFulfillment(2)).toBe(true);
    await locationInventoryService.syncFromStorefrontEvent({
      sku: skuA,
      movementType: 'order_fulfill',
      quantity: 2,
      allocations: outletOrder.items[0].allocations,
      reason: `Payment captured for ${outletOrder.orderNumber}`,
      referenceType: 'customer_order',
      referenceId: outletOrder._id,
      referenceNumber: outletOrder.orderNumber,
    });
    await Order.updateOne({ _id: outletOrder._id }, { paymentStatus: 'paid', orderStatus: 'confirmed' });

    const outAfterFulfill = await LocationInventory.findOne({ location: outletLoc._id, variantSku: skuA });
    expect(outAfterFulfill!.onHand).toBe(outBefore!.onHand - 2);
    expect(outAfterFulfill!.reserved).toBe(0);

    const cancelPaidRes = await request(app)
      .post(`/api/admin/orders/${outletOrder._id}/cancel`)
      .set(auth(adminToken))
      .send({ reason: 'Customer cancelled paid outlet order' });
    expect(cancelPaidRes.status).toBe(200);

    const outAfterCancelRestock = await LocationInventory.findOne({ location: outletLoc._id, variantSku: skuA });
    expect(outAfterCancelRestock!.onHand).toBe(outBefore!.onHand);
    expect(outAfterCancelRestock!.available).toBe(3);

    // 2. Order 5 units shipping to New Delhi while LOC-AGR-WH holds >= 5 units and outlet holds 3 -> single-hub LOC-AGR-WH preferred over split
    const singleHubRes = await request(app)
      .post('/api/orders/guest')
      .send({
        customerName: 'Vikram SingleHub',
        customerEmail: `single-hub-${stamp}@example.com`,
        customerPhone: '9811223350',
        items: [{ productId: product.id, variantSku: skuA, size: 'UK 8', color: 'Black', quantity: 5 }],
        shippingAddress: {
          name: 'Vikram SingleHub',
          phone: '9811223350',
          addressLine: '5 Lodhi Road',
          city: 'New Delhi',
          state: 'Delhi',
          pincode: '110003',
        },
      });
    expect(singleHubRes.status).toBe(201);
    const singleHubOrder = singleHubRes.body.order;
    createdOrderIds.push(singleHubOrder._id);
    expect(singleHubOrder.fulfillmentLocationCode).toBe('LOC-AGR-WH');
    await request(app)
      .post(`/api/admin/orders/${singleHubOrder._id}/cancel`)
      .set(auth(adminToken))
      .send({ reason: 'Release single-hub reservation' });

    // 3. Lower LOC-AGR-WH stock to 4 so neither hub can fulfill 5 alone -> triggers split (3 at outlet + 2 at Agra WH)
    await request(app)
      .post(`/api/admin/inventory/${skuA}/adjustments`)
      .set(auth(adminToken))
      .send({
        locationId: defaultWarehouse._id.toString(),
        mode: 'set',
        quantity: 4,
        reason: 'Setup split fulfillment test ceiling',
      });

    const splitOrderRes = await request(app)
      .post('/api/orders/guest')
      .send({
        customerName: 'Karan Split',
        customerEmail: `split-cust-${stamp}@example.com`,
        customerPhone: '9811223355',
        items: [{ productId: product.id, variantSku: skuA, size: 'UK 8', color: 'Black', quantity: 5 }],
        shippingAddress: {
          name: 'Karan Split',
          phone: '9811223355',
          addressLine: '9 Connaught Place',
          city: 'New Delhi',
          state: 'Delhi',
          pincode: '110001',
        },
      });
    expect(splitOrderRes.status).toBe(201);
    const splitOrder = splitOrderRes.body.order;
    createdOrderIds.push(splitOrder._id);

    expect(splitOrder.fulfillmentLocationCode).toBe('SPLIT');
    expect(splitOrder.items[0].allocations).toHaveLength(2);
    const allocByCode = Object.fromEntries(
      splitOrder.items[0].allocations.map((a: any) => [a.locationCode, a.quantity])
    );
    expect(allocByCode[outletCode]).toBe(3);
    expect(allocByCode['LOC-AGR-WH']).toBe(2);

    const splitFilterRes = await request(app)
      .get('/api/admin/orders?locationCode=SPLIT')
      .set(auth(adminToken));
    expect(splitFilterRes.status).toBe(200);
    expect(splitFilterRes.body.orders.some((o: any) => o._id === splitOrder._id)).toBe(true);

    // Cancelling unpaid split order releases reserved stock back to BOTH hubs accurately
    const cancelSplitRes = await request(app)
      .post(`/api/admin/orders/${splitOrder._id}/cancel`)
      .set(auth(adminToken))
      .send({ reason: 'Release split test reservation' });
    expect(cancelSplitRes.status).toBe(200);

    const outFinal = await LocationInventory.findOne({ location: outletLoc._id, variantSku: skuA });
    const whFinal = await LocationInventory.findOne({ location: defaultWarehouse._id, variantSku: skuA });
    expect(outFinal!.available).toBe(3);
    expect(outFinal!.reserved).toBe(0);
    expect(whFinal!.available).toBe(4);
    expect(whFinal!.reserved).toBe(whBefore!.reserved);

    // Restore original warehouse stock cleanly for subsequent tests
    await request(app)
      .post(`/api/admin/inventory/${skuA}/adjustments`)
      .set(auth(adminToken))
      .send({
        locationId: defaultWarehouse._id.toString(),
        mode: 'set',
        quantity: whBefore!.available,
        reason: 'Restore warehouse stock after split test',
      });
  });

  it('blocks all demo_admin write operations with 403 and masks supplier/audit contact details', async () => {
    const poWrite = await request(app)
      .post('/api/admin/purchase-orders')
      .set(auth(demoAdminToken))
      .send({ supplierId: supplierDoc._id, lines: [{ sku: skuA, orderedQty: 1, unitCost: 100 }] });
    expect(poWrite.status).toBe(403);

    const adjWrite = await request(app)
      .post(`/api/admin/inventory/${skuA}/adjustments`)
      .set(auth(demoAdminToken))
      .send({ mode: 'delta', quantity: 1, reason: 'Blocked test' });
    expect(adjWrite.status).toBe(403);

    const trWrite = await request(app)
      .post('/api/admin/stock-transfers')
      .set(auth(demoAdminToken))
      .send({
        fromLocationId: defaultWarehouse._id.toString(),
        toLocationId: outletLoc._id,
        reason: 'Blocked',
        lines: [{ sku: skuA, requestedQty: 1 }],
      });
    expect(trWrite.status).toBe(403);

    const supListDemo = await request(app).get('/api/admin/suppliers').set(auth(demoAdminToken));
    expect(supListDemo.status).toBe(200);
    const rawSupDemo = JSON.stringify(supListDemo.body);
    expect(rawSupDemo).not.toContain('9876501234');
    expect(rawSupDemo).not.toContain('Farhan Qureshi');
    expect(rawSupDemo).not.toContain('Plot 14, Sikandra Industrial Area');

    const poListDemo = await request(app).get('/api/admin/purchase-orders').set(auth(demoAdminToken));
    expect(poListDemo.status).toBe(200);
    expect(JSON.stringify(poListDemo.body)).not.toContain(`supplier-${stamp}@tajleather.example.com`);
  });
});
