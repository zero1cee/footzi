import crypto from 'crypto';
import mongoose from 'mongoose';
import { Order, IOrder, IOrderAllocation, IOrderItemSnapshot, IShippingAddressSnapshot } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { Inventory, IInventory } from '../models/Inventory.js';
import { Cart } from '../models/Cart.js';
import { SupplierOrder } from '../models/SupplierOrder.js';
import { Payment } from '../models/Payment.js';
import { ReturnRequest } from '../models/ReturnRequest.js';
import { escapeRegex } from './productService.js';
import { refundService } from './refundService.js';
import { couponService } from './couponService.js';
import { settingsService, shippingFor } from './settingsService.js';
import { emailService } from './emailService.js';
import { restock } from './returnService.js';
import { OrderActor, orderFilterFor, ownerFilter } from './orderAccess.js';
import {
  locationInventoryService,
  ReservedOnlineSlice,
  summarizeOrderAllocations,
} from './locationInventoryService.js';
import { runInTransaction } from '../utils/transaction.js';
import { cacheService } from '../utils/cache.js';
import { resolveColorImage } from '../utils/productImages.js';

const MAX_UNPAID_GUEST_ORDERS = 3;
const MAX_UNPAID_USER_ORDERS = 5;
const MAX_ACTIVE_COD_ORDERS = 3;

export interface CreateOrderDTO {
  /** Absent for a guest order. */
  userId?: string;
  isGuest?: boolean;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  items: {
    productId: string;
    variantSku: string;
    size: any;
    color: string;
    quantity: number;
  }[];
  shippingAddress: IShippingAddressSnapshot;
  couponCode?: string;
  paymentMethod?: 'razorpay' | 'cod';
}

export class OrderService {
  async createOrder(data: CreateOrderDTO): Promise<IOrder> {
    if (data.paymentMethod === 'cod') {
      const settings = await settingsService.get();
      if (!settings.codEnabled) {
        throw new Error('Cash on Delivery is currently disabled. Please pay online via Razorpay.');
      }

      // Cap active unshipped COD orders so automated or repeat requests cannot drain inventory.
      const cleanEmail = data.customerEmail.trim().toLowerCase();
      const cleanPhone = data.customerPhone.trim();
      const codOwnerFilter: Record<string, unknown> = data.userId
        ? { $or: [{ user: data.userId }, { customerEmail: cleanEmail }, ...(cleanPhone ? [{ customerPhone: cleanPhone }] : [])] }
        : { $or: [{ customerEmail: cleanEmail }, ...(cleanPhone ? [{ customerPhone: cleanPhone }] : [])] };
      const activeCod = await Order.countDocuments({
        ...codOwnerFilter,
        'paymentDetails.method': 'cod',
        orderStatus: { $in: ['confirmed', 'processing'] },
      });
      if (activeCod >= MAX_ACTIVE_COD_ORDERS) {
        throw new Error('You already have active Cash on Delivery orders awaiting dispatch. Please wait for shipment or pay online.');
      }
    }

    // Placing an order holds stock for 30 minutes without paying. Cap concurrent unpaid orders
    // for both guests and signed-in accounts so stock cannot be locked indefinitely.
    if (data.paymentMethod !== 'cod') {
      if (data.isGuest) {
        const waiting = await Order.countDocuments({
          isGuest: true,
          customerEmail: data.customerEmail.trim().toLowerCase(),
          orderStatus: 'pending_payment',
        });
        if (waiting >= MAX_UNPAID_GUEST_ORDERS) {
          throw new Error('You already have unpaid orders waiting. Please complete or cancel one before placing another.');
        }
      } else if (data.userId) {
        const waiting = await Order.countDocuments({
          user: data.userId,
          orderStatus: 'pending_payment',
        });
        if (waiting >= MAX_UNPAID_USER_ORDERS) {
          throw new Error('You already have unpaid orders waiting. Please complete or cancel one before placing another.');
        }
      }
    }

    const reservations: {
      inventory: IInventory;
      quantity: number;
      preAvailable: number;
      preReserved: number;
      reservedSlices: ReservedOnlineSlice[];
    }[] = [];

    let order: IOrder;
    let txUsedSession = false;
    let claimedCouponCode: string | undefined;
    try {
      order = await runInTransaction(async (session) => {
        txUsedSession = Boolean(session);
        reservations.length = 0;
        claimedCouponCode = undefined;
        return this.reserveAndCreateOrder(
          data,
          reservations,
          session,
          (code) => {
            claimedCouponCode = code;
          }
        );
      });
    } catch (error) {
      if (!txUsedSession) {
        if (claimedCouponCode) {
          await couponService.releaseUsage(claimedCouponCode).catch(() => {});
        }
        for (const { inventory, quantity, reservedSlices } of reservations) {
          await inventory.releaseStock(quantity).catch(() => false);
          if (reservedSlices.length > 0) {
            await locationInventoryService.releaseReservedSlices(reservedSlices).catch(() => {});
          }
        }
      }
      throw error;
    }

    if (data.paymentMethod === 'cod') {
      return this.confirmCodFulfillment(order);
    }

    return order;
  }

  /** Moves a newly created COD order into workshop fulfillment and sends confirmation email. */
  private async confirmCodFulfillment(order: IOrder): Promise<IOrder> {
    for (const item of order.items) {
      const inv = await Inventory.findOne({ variantSku: item.sku });
      if (inv) {
        const preAvailable = inv.availableStock;
        const preReserved = inv.reservedStock;
        const confirmed = await inv.confirmFulfillment(item.quantity);
        if (confirmed) {
          await locationInventoryService.syncFromStorefrontEvent({
            sku: item.sku,
            movementType: 'order_fulfill',
            quantity: item.quantity,
            allocations: item.allocations,
            preAvailable,
            preReserved,
            reason: `COD order ${order.orderNumber} confirmed for fulfillment`,
            referenceType: 'customer_order',
            referenceId: order._id as any,
            referenceNumber: order.orderNumber,
          });
        }
      }
      await Product.updateOne(
        { _id: item.product, variants: { $elemMatch: { sku: item.sku, stock: { $gte: item.quantity } } } },
        { $inc: { 'variants.$.stock': -item.quantity } }
      );
    }
    cacheService.invalidatePrefix('products:');

    const { supplierFulfillmentService } = await import('./supplierFulfillmentService.js');
    const supplierOrder = await supplierFulfillmentService.createSupplierOrder(order);
    if (supplierOrder) {
      order.supplierOrderId = supplierOrder._id as any;
      order.trackingNumber = supplierOrder.trackingNumber;
      order.carrier = supplierOrder.carrier;
      order.orderStatus = 'processing';
      order.statusHistory.push({
        status: 'processing',
        timestamp: new Date(),
        note: `Supplier fulfillment order queued in Agra workshop. Tracking: ${supplierOrder.trackingNumber}`,
      });
      await order.save();
    }

    void emailService.orderConfirmed(order);
    return order;
  }

  private async reserveAndCreateOrder(
    data: CreateOrderDTO,
    reservations: {
      inventory: IInventory;
      quantity: number;
      preAvailable: number;
      preReserved: number;
      reservedSlices: ReservedOnlineSlice[];
    }[],
    session?: mongoose.ClientSession,
    onCouponClaimed?: (code: string) => void
  ): Promise<IOrder> {
    const {
      userId,
      isGuest,
      customerName,
      customerEmail,
      customerPhone,
      items: requestedItems,
      shippingAddress,
      couponCode,
    } = data;

    if (!requestedItems || requestedItems.length === 0) {
      throw new Error('Your shopping bag contains no items to order.');
    }

    // Reject duplicate SKU lines so buyers cannot bypass the per-SKU quantity ceiling (10 pairs).
    const seenSkus = new Set<string>();
    for (const item of requestedItems) {
      const normSku = String(item.variantSku || '').trim().toUpperCase();
      if (seenSkus.has(normSku)) {
        throw new Error(`Duplicate SKU '${item.variantSku}' in order. Combine quantities into a single line.`);
      }
      seenSkus.add(normSku);
    }

    const orderNumber = `FTZ-AGR-${crypto.randomInt(100000, 1000000)}`;

    const orderItems: IOrderItemSnapshot[] = [];
    let subtotal = 0;

    // 1. Recalculate and validate prices & stock exclusively from database
    for (const reqItem of requestedItems) {
      const productQuery = Product.findById(reqItem.productId);
      if (session) productQuery.session(session);
      const product = await productQuery;
      if (!product || !product.isActive) {
        throw new Error(`Footwear product '${reqItem.productId}' is no longer available.`);
      }

      const variant = product.variants.find((v) => v.sku === reqItem.variantSku);
      if (!variant) {
        throw new Error(`Variant SKU '${reqItem.variantSku}' does not exist.`);
      }

      // Check Inventory
      const invQuery = Inventory.findOne({ variantSku: variant.sku });
      if (session) invQuery.session(session);
      let inventory = await invQuery;
      if (!inventory) {
        // Fallback: create inventory record if not initialized
        const newInv = new Inventory({
          variantSku: variant.sku,
          product: product._id,
          size: variant.size,
          color: variant.color,
          availableStock: variant.stock,
          reservedStock: 0,
        });
        await newInv.save(session ? { session } : undefined);
        inventory = newInv;
      }

      if (inventory.availableStock < reqItem.quantity) {
        throw new Error(
          `Insufficient stock for ${product.name} (${variant.size} - ${variant.color}). Only ${inventory.availableStock} pairs available.`
        );
      }

      // Atomic stock reservation
      const preAvailable = inventory.availableStock;
      const preReserved = inventory.reservedStock;
      const reserved = await inventory.reserveStock(reqItem.quantity, session);
      if (!reserved) {
        throw new Error(
          `Insufficient stock for ${product.name} (${variant.size} - ${variant.color}). It was just reserved by another patron.`
        );
      }
      const resEntry = {
        inventory,
        quantity: reqItem.quantity,
        preAvailable,
        preReserved,
        reservedSlices: [] as ReservedOnlineSlice[],
      };
      reservations.push(resEntry);

      const { allocations, reservedSlices } = await locationInventoryService.reserveForOnlineItem({
        sku: variant.sku,
        quantity: reqItem.quantity,
        shippingCity: shippingAddress.city,
        shippingState: shippingAddress.state,
        preAvailable,
        preReserved,
        session,
      });
      resEntry.reservedSlices = reservedSlices;

      const unitPrice = variant.priceOverride ?? product.price;
      const lineTotal = unitPrice * reqItem.quantity;
      subtotal += lineTotal;

      orderItems.push({
        product: product._id as any,
        name: product.name,
        sku: variant.sku,
        size: variant.size,
        color: variant.color,
        quantity: reqItem.quantity,
        unitPrice,
        discount: 0,
        lineTotal,
        image: resolveColorImage(product, variant.color),
        allocations,
      });
    }

    // 2. Validate Coupon & Discount (the server decides; an invalid code is an error, never a silent zero)
    let discount = 0;
    let cleanCoupon: string | undefined;
    if (couponCode && couponCode.trim()) {
      const check = await couponService.evaluate(couponCode, subtotal, userId, customerEmail, session);
      if (!check.ok) throw new Error(check.reason);
      const claimed = await couponService.claimUsage(check.coupon.code, session);
      if (!claimed) throw new Error('This coupon has been fully redeemed.');
      onCouponClaimed?.(check.coupon.code);
      discount = check.discount;
      cleanCoupon = check.coupon.code;
    }

    // 3. Shipping fee, from the shop's settings (free at or above the threshold)
    const shippingFee = shippingFor(subtotal, await settingsService.get());
    const total = Math.max(0, subtotal - discount + shippingFee);

    // 4. Create Order document with location fulfillment routing metadata
    const isCod = data.paymentMethod === 'cod';
    const initialStatus = isCod ? 'confirmed' : 'pending_payment';
    const hubSummary = summarizeOrderAllocations(orderItems);
    const order = new Order({
      orderNumber,
      user: userId,
      isGuest: Boolean(isGuest),
      customerName,
      customerEmail,
      customerPhone,
      items: orderItems,
      shippingAddress,
      subtotal,
      discount,
      couponCode: cleanCoupon,
      shippingFee,
      total,
      paymentStatus: 'pending',
      paymentDetails: isCod ? { method: 'cod' } : undefined,
      orderStatus: initialStatus,
      ...hubSummary,
      statusHistory: [
        {
          status: initialStatus,
          timestamp: new Date(),
          note: isCod
            ? 'Order confirmed with Cash on Delivery. Payment to be collected at delivery.'
            : 'Order initiated. Awaiting Razorpay payment gateway confirmation.',
        },
      ],
    });

    await order.save(session ? { session } : undefined);

    for (const r of reservations) {
      await locationInventoryService.recordOnlineReservationMovements(r.reservedSlices, {
        reason: `Stock reserved for order ${order.orderNumber}`,
        referenceType: 'customer_order',
        referenceId: order._id as any,
        referenceNumber: order.orderNumber,
        session,
      });
    }

    // Clear the customer's saved bag once the order is placed (guests keep their bag in the browser only)
    if (userId) {
      await Cart.findOneAndUpdate(
        { user: userId },
        { items: [], subtotal: 0 },
        session ? { session } : undefined
      );
    }

    return order;
  }

  /**
   * Moves a guest order into the account of a signed-in customer who holds the order's link. Possession of the
   * link (it was emailed to the address on the order) is the proof, so no email matching is needed. Once claimed,
   * the guest link stops working and the account owns the order.
   */
  async claimGuestOrder(orderId: string, userId: string, token: string): Promise<IOrder> {
    const filter = orderFilterFor(orderId, { guestToken: token });
    const claimed = filter
      ? await Order.findOneAndUpdate(filter, { $set: { user: userId, isGuest: false }, $push: { statusHistory: { status: 'claimed', timestamp: new Date(), note: 'Order added to a customer account.' } } }, { returnDocument: 'after' })
      : null;
    if (!claimed) throw new Error('This order link is not valid, or the order already belongs to an account.');
    return claimed;
  }

  /**
   * Emails a way back to an order. The reply never says whether the order exists, so this cannot be used to
   * find out which emails or order numbers are real.
   */
  async sendOrderLink(orderNumber: string, email: string): Promise<void> {
    const order = await Order.findOne({ orderNumber: orderNumber.trim().toUpperCase(), customerEmail: email.trim().toLowerCase() });
    if (order) await emailService.orderLink(order);
  }

  async getUserOrders(userId: string): Promise<any[]> {
    return Order.find({ user: userId }).select('-paymentDetails.gatewaySignature').sort({ createdAt: -1 }).lean();
  }

  /**
   * One order. With no actor the caller is staff and sees everything. A customer (signed in, or a guest
   * holding the order's link) sees only their own order, with tracking but not the supplier's wholesale
   * costs or the payment signature.
   */
  async getOrderById(orderId: string, actor?: OrderActor): Promise<any | null> {
    if (!mongoose.isValidObjectId(orderId)) return null;
    const query = actor ? orderFilterFor(orderId, actor) : { _id: orderId };
    if (!query) return null;

    const supplierFields = actor ? 'status trackingNumber carrier shipmentEvents shippedAt deliveredAt' : undefined;
    const order = await Order.findOne(query).populate('supplierOrderId', supplierFields).lean();
    if (order && actor && order.paymentDetails) {
      delete (order.paymentDetails as any).gatewaySignature;
    }
    return order;
  }

  /**
   * Cancels an order that has not been paid and releases its reserved stock.
   * The status change is a single conditional update, so when a patron cancel,
   * the expiry job and a payment verification race, exactly one of them wins and
   * the stock is released exactly once.
   */
  async cancelUnpaidOrder(
    orderId: unknown,
    note: string,
    extraFilter: Record<string, unknown> = {}
  ): Promise<IOrder | null> {
    const order = await Order.findOneAndUpdate(
      // Built from several optional pieces, so Mongoose 9's strict filter typing cannot check it statically
      { _id: orderId, orderStatus: 'pending_payment', paymentStatus: { $ne: 'paid' }, ...extraFilter } as any,
      {
        $set: { orderStatus: 'cancelled' },
        $push: { statusHistory: { status: 'cancelled', timestamp: new Date(), note } },
      },
      { returnDocument: 'after' }
    );
    if (!order) return null;

    if (order.couponCode) {
      await couponService.releaseUsage(order.couponCode).catch(() => {});
    }

    for (const item of order.items) {
      const inv = await Inventory.findOne({ variantSku: item.sku });
      if (inv) {
        const preAvailable = inv.availableStock;
        const preReserved = inv.reservedStock;
        const released = await inv.releaseStock(item.quantity);
        if (released) {
          await locationInventoryService.syncFromStorefrontEvent({
            sku: item.sku,
            movementType: 'order_release',
            quantity: item.quantity,
            allocations: item.allocations,
            preAvailable,
            preReserved,
            reason: note || `Released reservation for cancelled unpaid order ${order.orderNumber}`,
            referenceType: 'customer_order',
            referenceId: order._id as any,
            referenceNumber: order.orderNumber,
          });
        }
      }
    }
    cacheService.invalidatePrefix('products:');
    return order;
  }

  async cancelOrder(orderId: string, actor: OrderActor, reason?: string): Promise<IOrder & { refund?: { amount: number; pending: boolean } }> {
    const filter = orderFilterFor(orderId, actor);
    const order = filter ? await Order.findOne(filter) : null;
    if (!order) {
      throw new Error('Order not found.');
    }

    // Paid orders and confirmed COD orders can be cancelled until they ship
    const isCodConfirmed = order.paymentDetails?.method === 'cod' && ['confirmed', 'processing'].includes(order.orderStatus);
    if (order.paymentStatus === 'paid' || isCodConfirmed) {
      return this.cancelPaidOrder(order._id, { actor, reason });
    }

    const cancelled = await this.cancelUnpaidOrder(
      order._id,
      reason || 'Customer requested order cancellation.',
      ownerFilter(actor)
    );
    if (!cancelled) {
      const current = await Order.findById(order._id);
      throw new Error(`Order in '${current?.orderStatus ?? order.orderStatus}' state cannot be cancelled.`);
    }
    return cancelled;
  }

  /**
   * Cancels a paid order that has not shipped yet: one atomic claim, then the pairs
   * go back on the shelf, the workshop job is cancelled and the money is refunded.
   * If the gateway refuses the refund the order stays cancelled (the stock is already
   * back) and is flagged for an admin to retry, rather than leaving a half-done state.
   */
  async cancelPaidOrder(orderId: unknown, opts: { actor?: OrderActor; reason?: string; byWorkshop?: boolean } = {}) {
    const note = opts.reason || (opts.byWorkshop ? 'Cancelled by the workshop before dispatch.' : 'Customer cancelled before dispatch.');
    const filter: Record<string, unknown> = {
      _id: orderId,
      $or: [
        { paymentStatus: 'paid' },
        { paymentStatus: 'pending', 'paymentDetails.method': 'cod' },
      ],
      orderStatus: { $in: ['confirmed', 'processing'] },
    };
    if (opts.actor) Object.assign(filter, ownerFilter(opts.actor));

    // Serialize against concurrent workshop dispatch: claim SupplierOrder before cancelling Order
    const workshopEvent = {
      timestamp: new Date(),
      status: 'CANCELLED',
      location: 'Footzi Central Atelier, Agra',
      note: opts.byWorkshop ? 'Cancelled by the workshop before dispatch.' : 'Cancelled by the customer before dispatch.',
    };
    const existingSup = await SupplierOrder.findOne({ customerOrder: orderId as any })
      .select('_id status')
      .lean<{ _id: any; status: string }>();
    let cancelledSupPrevStatus: string | undefined;
    if (existingSup) {
      if (existingSup.status === 'shipped' || existingSup.status === 'delivered') {
        throw new Error(
          `Order can no longer be cancelled after workshop dispatch (${existingSup.status}). Request a return after delivery.`
        );
      }
      const supClaim = await SupplierOrder.findOneAndUpdate(
        { _id: existingSup._id, status: { $nin: ['shipped', 'delivered', 'cancelled'] } },
        { $set: { status: 'cancelled' }, $push: { shipmentEvents: workshopEvent } },
        { returnDocument: 'before' }
      ).lean();
      if (!supClaim && existingSup.status !== 'cancelled') {
        throw new Error('Order was just dispatched by the workshop and can no longer be cancelled.');
      }
      cancelledSupPrevStatus = supClaim?.status;
    }

    const order = await Order.findOneAndUpdate(
      filter,
      { $set: { orderStatus: 'cancelled' }, $push: { statusHistory: { status: 'cancelled', timestamp: new Date(), note } } },
      { returnDocument: 'after' }
    );
    if (!order) {
      if (cancelledSupPrevStatus && existingSup) {
        await SupplierOrder.updateOne(
          { _id: existingSup._id, status: 'cancelled' },
          { $set: { status: cancelledSupPrevStatus } }
        ).catch(() => {});
      }
      const current = await Order.findById(orderId);
      throw new Error(
        `Order in '${current?.orderStatus}' state can no longer be cancelled. Once an order has shipped, request a return after delivery.`
      );
    }

    if (order.couponCode) {
      await couponService.releaseUsage(order.couponCode).catch(() => {});
    }

    for (const item of order.items) {
      await restock(item.sku, item.quantity, {
        reason: note || `Restocked from cancelled order ${order.orderNumber}`,
        type: 'customer_order',
        id: order._id as any,
        number: order.orderNumber,
        allocations: item.allocations,
      });
    }

    let refund: { amount: number; pending: boolean } | undefined;
    if (order.paymentStatus === 'paid') {
      try {
        const result = await refundService.refundOrder({
          orderId: order._id,
          reference: `cancel:${order._id}`,
          reason: `Cancelled order ${order.orderNumber}`,
          notify: false,
        });
        refund = { amount: result.amount, pending: false };
      } catch (error: any) {
        refund = { amount: 0, pending: true };
        await Order.updateOne(
          { _id: order._id },
          { $push: { statusHistory: { status: 'cancelled', timestamp: new Date(), note: `Refund could not be issued automatically (${error.message}). Awaiting manual retry.` } } }
        );
      }
    }

    const fresh = (await Order.findById(order._id))!;
    void emailService.orderCancelled(fresh, refund?.amount ?? 0);
    return refund ? Object.assign(fresh, { refund }) : fresh;
  }

  /**
   * Cancels orders that were created but never paid within the window, so an
   * abandoned checkout cannot hold stock forever. Safe to run from several
   * instances at once.
   */
  async expireStaleOrders(maxAgeInput?: number): Promise<number> {
    const maxAgeMinutes = maxAgeInput ?? (await settingsService.get()).orderExpiryMinutes;
    const cutoff = new Date(Date.now() - maxAgeMinutes * 60 * 1000);
    const stale = await Order.find({
      orderStatus: 'pending_payment',
      paymentStatus: { $ne: 'paid' },
      createdAt: { $lt: cutoff },
    })
      .select('_id')
      .limit(200)
      .lean();

    let expired = 0;
    for (const { _id } of stale) {
      const cancelled = await this.cancelUnpaidOrder(
        _id,
        `Payment was not completed within ${maxAgeMinutes} minutes. Order expired and stock released.`
      );
      if (cancelled) expired += 1;
    }
    return expired;
  }

  async getAllOrders(query: any = {}) {
    const status = typeof query.status === 'string' ? query.status : undefined;
    const paymentStatus = typeof query.paymentStatus === 'string' ? query.paymentStatus : undefined;
    const search = typeof query.search === 'string' ? escapeRegex(query.search) : undefined;
    const page = Math.max(1, Math.floor(Number(query.page)) || 1);
    const limit = Math.min(100, Math.max(1, Math.floor(Number(query.limit)) || 20));
    const filter: any = {};

    if (status && status !== 'all') {
      filter.orderStatus = status;
    }

    if (paymentStatus && paymentStatus !== 'all') {
      filter.paymentStatus = paymentStatus;
    }

    const locationCode = typeof query.locationCode === 'string' ? query.locationCode.trim().toUpperCase() : undefined;
    const andClauses: any[] = [];
    if (search) {
      andClauses.push({
        $or: [
          { orderNumber: { $regex: search, $options: 'i' } },
          { customerName: { $regex: search, $options: 'i' } },
          { customerEmail: { $regex: search, $options: 'i' } },
        ],
      });
    }
    if (locationCode && locationCode !== 'ALL') {
      if (locationCode === 'SPLIT') {
        andClauses.push({ fulfillmentLocationCode: 'SPLIT' });
      } else {
        andClauses.push({
          $or: [
            { fulfillmentLocationCode: locationCode },
            { 'items.allocations.locationCode': locationCode },
          ],
        });
      }
    }
    if (andClauses.length === 1) {
      Object.assign(filter, andClauses[0]);
    } else if (andClauses.length > 1) {
      filter.$and = andClauses;
    }

    const total = await Order.countDocuments(filter);
    const orders = await Order.find(filter)
      .select('-paymentDetails.gatewaySignature')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    return {
      orders,
      total,
      page,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  /**
   * Permanently removes an order and its linked payment, workshop, and return records.
   * Any stock still held for an unpaid order is released back to inventory first.
   */
  async deleteOrderAdmin(orderId: string): Promise<boolean> {
    if (!mongoose.isValidObjectId(orderId)) return false;
    const order = await Order.findById(orderId);
    if (!order) return false;

    if (order.orderStatus === 'pending_payment') {
      await this.cancelUnpaidOrder(order._id, 'Order deleted by administrator');
    } else if (order.orderStatus === 'confirmed' || order.orderStatus === 'processing') {
      for (const item of order.items) {
        await restock(item.sku, item.quantity, {
          reason: `Restocked after admin deleted order ${order.orderNumber}`,
          type: 'customer_order',
          id: order._id as any,
          number: order.orderNumber,
          allocations: item.allocations,
        });
      }
    }

    // Release any held replacement stock for pending exchange return requests tied to this order
    const activeExchanges = await ReturnRequest.find({
      order: order._id,
      type: 'exchange',
      status: { $in: ['requested', 'approved', 'pickup_scheduled', 'inspected'] },
    }).lean();
    for (const ret of activeExchanges) {
      for (const item of ret.items) {
        if (!item.replacementSku) continue;
        const inv = await Inventory.findOne({ variantSku: item.replacementSku });
        if (inv && (await inv.releaseStock(item.quantity).catch(() => false))) {
          if (item.replacementAllocations && item.replacementAllocations.length > 0) {
            await locationInventoryService.releaseReservedSlices(
              item.replacementAllocations.map((a) => ({
                sku: item.replacementSku!,
                product: inv.product,
                size: item.replacementSize || item.size,
                color: item.replacementColor || item.color,
                location: a.location,
                locationCode: a.locationCode,
                quantity: a.quantity,
                onHandBefore: 0,
                onHandAfter: 0,
                availableBefore: 0,
                availableAfter: 0,
                reservedBefore: 0,
                reservedAfter: 0,
              }))
            ).catch(() => {});
          }
        }
      }
    }

    await Promise.all([
      Payment.deleteMany({ order: order._id }),
      SupplierOrder.deleteMany({ customerOrder: order._id }),
      ReturnRequest.deleteMany({ order: order._id }),
      Order.deleteOne({ _id: order._id }),
      locationInventoryService.writeAuditLog({
        action: 'order.deleted',
        entityType: 'order',
        entityId: order._id.toString(),
        entityNumber: order.orderNumber,
        summary: `Deleted order ${order.orderNumber} (status: ${order.orderStatus})`,
        before: { orderStatus: order.orderStatus, paymentStatus: order.paymentStatus, total: order.total },
      }),
    ]);

    cacheService.invalidatePrefix('products:');
    return true;
  }
}

export const orderService = new OrderService();
