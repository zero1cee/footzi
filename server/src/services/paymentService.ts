import crypto from 'crypto';
import { razorpayInstance, RAZORPAY_CONFIG } from '../config/razorpay.js';
import { Order } from '../models/Order.js';
import { Payment } from '../models/Payment.js';
import { Inventory } from '../models/Inventory.js';
import { Product } from '../models/Product.js';
import { SupplierOrder } from '../models/SupplierOrder.js';
import { WebhookEvent } from '../models/WebhookEvent.js';
import { supplierFulfillmentService } from './supplierFulfillmentService.js';
import { refundService } from './refundService.js';
import { emailService } from './emailService.js';
import { OrderActor, orderFilterFor } from './orderAccess.js';
import { locationInventoryService } from './locationInventoryService.js';
import { withRetry } from '../utils/retry.js';
import { isProduction } from '../config/env.js';

// Demo mode = the server is running on placeholder Razorpay credentials (disabled in production unless ALLOW_DEMO_PAYMENT=true).
export const isDemoMode = (): boolean => {
  if (isProduction && process.env.ALLOW_DEMO_PAYMENT !== 'true') {
    return false;
  }
  return RAZORPAY_CONFIG.key_id.includes('placeholder') || RAZORPAY_CONFIG.key_secret.includes('placeholder');
};

const safeEqual = (a: string, b: string): boolean => {
  const x = Buffer.from(a, 'utf8');
  const y = Buffer.from(b, 'utf8');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

export class PaymentService {
  // Create Razorpay Gateway Order
  async createGatewayOrder(orderId: string, actor: OrderActor) {
    const filter = orderFilterFor(orderId, actor);
    const order = filter ? await Order.findOne(filter) : null;
    if (!order) {
      throw new Error('Order not found.');
    }

    if (order.paymentStatus === 'paid') {
      throw new Error('This order has already been paid for.');
    }

    if (order.orderStatus !== 'pending_payment') {
      throw new Error(`Order in '${order.orderStatus}' state cannot be paid for.`);
    }

    const amountInPaise = Math.round(order.total * 100);

    let gatewayOrderId = `order_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

    // With real credentials a gateway failure is a real failure; only demo mode simulates
    if (!isDemoMode()) {
      try {
        const rzpOrder = await withRetry(
          () =>
            razorpayInstance.orders.create({
              amount: amountInPaise,
              currency: 'INR',
              receipt: order.orderNumber,
              notes: {
                orderNumber: order.orderNumber,
                customerEmail: order.customerEmail,
              },
            }),
          { maxAttempts: 3, baseDelayMs: 250 }
        );
        gatewayOrderId = rzpOrder.id;
      } catch (err: any) {
        const reason = err?.error?.description || err?.message || 'unknown gateway error';
        console.error('[Razorpay API] Order creation failed:', reason);
        throw new Error('The payment gateway is unavailable right now. Please try again.');
      }
    }

    // Save payment record
    const payment = await Payment.create({
      order: order._id,
      orderNumber: order.orderNumber,
      gateway: 'razorpay',
      gatewayOrderId,
      amount: order.total,
      currency: 'INR',
      status: 'created',
      signatureVerified: false,
    });

    order.paymentDetails = {
      gatewayOrderId,
      method: 'razorpay',
    };
    await order.save();

    return {
      orderId: order._id,
      orderNumber: order.orderNumber,
      gatewayOrderId,
      amount: order.total,
      amountInPaise,
      currency: 'INR',
      keyId: RAZORPAY_CONFIG.key_id,
      demoMode: isDemoMode(),
      customer: {
        name: order.customerName,
        email: order.customerEmail,
        phone: order.customerPhone,
      },
    };
  }

  // Cryptographically verify Razorpay signature
  async verifyPaymentSignature(params: {
    orderId: string;
    actor: OrderActor;
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }) {
    const { orderId, actor, razorpayOrderId, razorpayPaymentId, razorpaySignature } = params;

    // Only the customer who placed the order (or the guest holding its link) may verify its payment
    const filter = orderFilterFor(orderId, actor);
    const order = filter ? await Order.findOne(filter) : null;
    if (!order) {
      throw new Error('Order not found.');
    }

    const payment = await Payment.findOne({ order: order._id, gatewayOrderId: razorpayOrderId });
    if (!payment) {
      throw new Error('Associated payment record not found.');
    }

    // Compute HMAC SHA256 signature BEFORE idempotent replay so unauthenticated callers
    // cannot probe paid order payloads using only an orderId + gatewayOrderId.
    const generatedSignature = crypto
      .createHmac('sha256', RAZORPAY_CONFIG.key_secret)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');

    // The mock signature is honoured only in demo mode, i.e. while the server
    // is running on placeholder Razorpay credentials. With real keys configured,
    // nothing but a genuine HMAC is accepted.
    const isSignatureValid =
      safeEqual(generatedSignature, razorpaySignature) ||
      (isDemoMode() && razorpaySignature === 'mock_valid_signature_test_mode');

    // Idempotency: a repeated verified verification of an already-paid order changes nothing
    if (order.paymentStatus === 'paid') {
      if (!isSignatureValid) {
        return {
          verified: false,
          message: 'Payment verification failed: Signature mismatch.',
        };
      }
      return this.alreadyPaidResult(order);
    }

    if (order.orderStatus !== 'pending_payment') {
      // A genuine payment for an order that expired or was cancelled meanwhile: the
      // customer was charged for nothing, so it is refunded rather than just rejected.
      if (isSignatureValid && order.orderStatus === 'cancelled') {
        return this.rejectLatePayment(payment, razorpayPaymentId);
      }
      throw new Error(`Order in '${order.orderStatus}' state cannot be paid for.`);
    }

    if (!isSignatureValid) {
      await Payment.updateOne(
        { _id: payment._id, status: { $ne: 'captured' } },
        { $set: { status: 'failed', failureReason: 'Cryptographic signature mismatch' } }
      );

      // Conditionally claim pending_payment so a bad signature never overwrites or releases stock on an order just paid by webhook
      const failedOrder = await Order.findOneAndUpdate(
        { _id: order._id, orderStatus: 'pending_payment', paymentStatus: { $ne: 'paid' } },
        {
          $set: { paymentStatus: 'failed', orderStatus: 'cancelled' },
          $push: {
            statusHistory: {
              status: 'cancelled',
              timestamp: new Date(),
              note: 'Payment signature verification failed. Order cancelled and stock released.',
            },
          },
        },
        { returnDocument: 'after' }
      );

      if (failedOrder) {
        for (const item of failedOrder.items) {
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
                reason: `Released stock after signature verification failure on ${failedOrder.orderNumber}`,
                referenceType: 'customer_order',
                referenceId: failedOrder._id as any,
                referenceNumber: failedOrder.orderNumber,
              });
            }
          }
        }
      }

      return {
        verified: false,
        message: 'Payment verification failed: Signature mismatch. Potential tampering detected.',
      };
    }

    const outcome = await this.fulfillPaidOrder(order, payment, razorpayOrderId, razorpayPaymentId, razorpaySignature);
    if (outcome.status === 'already_paid') {
      return this.alreadyPaidResult(order);
    }
    if (outcome.status === 'not_payable') {
      // The order expired or was cancelled while the customer was paying
      return this.rejectLatePayment(payment, razorpayPaymentId);
    }

    return {
      verified: true,
      message: 'Payment successfully verified. Order confirmed and supplier queued in Agra.',
      order: outcome.order,
      supplierOrder: outcome.supplierOrder,
    };
  }

  /**
   * Moves an unpaid order to paid and starts fulfilment. Used by both the client's
   * verify call and the Razorpay webhook. The first step is a single conditional
   * update, so however many verifications and webhooks arrive for one payment,
   * only one of them confirms the order, deducts stock and creates the supplier order.
   */
  private async fulfillPaidOrder(
    order: any,
    payment: any,
    gatewayOrderId: string,
    gatewayPaymentId: string,
    gatewaySignature: string
  ): Promise<
    | { status: 'fulfilled'; order: any; supplierOrder: any }
    | { status: 'already_paid' }
    | { status: 'not_payable' }
  > {
    const claim = await Order.updateOne(
      { _id: order._id, orderStatus: 'pending_payment', paymentStatus: { $ne: 'paid' } },
      { $set: { paymentStatus: 'paid' } }
    );
    if (claim.modifiedCount === 0) {
      const current = await Order.findById(order._id).select('paymentStatus');
      return { status: current?.paymentStatus === 'paid' ? 'already_paid' : 'not_payable' };
    }

    payment.status = 'captured';
    payment.signatureVerified = true;
    payment.gatewayPaymentId = gatewayPaymentId;
    payment.gatewaySignature = gatewaySignature;
    await payment.save();

    // Reload so the update below does not overwrite the claim made above
    const fresh = await Order.findById(order._id);
    if (!fresh) return { status: 'not_payable' };

    fresh.orderStatus = 'confirmed';
    fresh.paymentDetails = {
      gatewayOrderId,
      gatewayPaymentId,
      gatewaySignature,
      method: 'razorpay',
      paidAt: new Date(),
    };
    fresh.statusHistory.push({
      status: 'confirmed',
      timestamp: new Date(),
      note: 'Payment verified and captured via Razorpay. Order confirmed.',
    });
    await fresh.save();

    for (const item of fresh.items) {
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
            reason: `Payment captured for order ${fresh.orderNumber}`,
            referenceType: 'customer_order',
            referenceId: fresh._id as any,
            referenceNumber: fresh.orderNumber,
          });
        }
      }
      // Keep the catalog's displayed stock in step with the sold inventory
      await Product.updateOne(
        { _id: item.product, variants: { $elemMatch: { sku: item.sku, stock: { $gte: item.quantity } } } },
        { $inc: { 'variants.$.stock': -item.quantity } }
      );
    }

    const supplierOrder = await supplierFulfillmentService.createSupplierOrder(fresh);
    if (supplierOrder) {
      fresh.supplierOrderId = supplierOrder._id as any;
      fresh.trackingNumber = supplierOrder.trackingNumber;
      fresh.carrier = supplierOrder.carrier;
      fresh.orderStatus = 'processing';
      fresh.statusHistory.push({
        status: 'processing',
        timestamp: new Date(),
        note: `Supplier fulfillment order queued in Agra workshop. Tracking: ${supplierOrder.trackingNumber}`,
      });
      await fresh.save();
    }

    void emailService.orderConfirmed(fresh);
    return { status: 'fulfilled', order: fresh, supplierOrder };
  }

  /**
   * A genuine payment arrived for an order that had already expired or been
   * cancelled. The customer was charged for nothing, so the money goes straight back.
   */
  private async rejectLatePayment(payment: any, gatewayPaymentId: string): Promise<never> {
    payment.status = 'captured';
    payment.gatewayPaymentId = gatewayPaymentId;
    await payment.save();
    const outcome = await this.refundLatePayment(payment);
    await Payment.updateOne({ _id: payment._id }, { $set: { failureReason: outcome } });
    throw new Error(
      'This order expired before the payment completed. Your payment is being refunded to your original payment method.'
    );
  }

  private async refundLatePayment(
    payment: any,
    reference = `late-payment:${payment._id}`,
    reason = `Payment received after order ${payment.orderNumber} expired`
  ): Promise<string> {
    try {
      await refundService.refundOrder({
        orderId: payment.order,
        reference,
        reason,
      });
      return 'Payment received after the order was cancelled; refunded automatically';
    } catch (error: any) {
      console.error(`[Footzi Payment] Auto-refund failed for ${payment.orderNumber}: ${error.message}`);
      return 'Payment received after the order was cancelled; automatic refund failed, refund required';
    }
  }

  private async alreadyPaidResult(order: any) {
    const fresh = await Order.findById(order._id);
    const supplierOrder = await SupplierOrder.findOne({ customerOrder: order._id });
    return {
      verified: true,
      message: 'Payment was already verified for this order.',
      order: fresh,
      supplierOrder,
    };
  }

  // Handle Webhook Events
  async handleWebhook(body: any, webhookSignature: string, rawBody?: Buffer, headerEventId?: string) {
    const secret = RAZORPAY_CONFIG.webhook_secret;
    const hasRealSecret = Boolean(secret) && !secret.includes('placeholder');

    if (hasRealSecret) {
      // Razorpay signs the exact bytes it sent, so verify against the raw body
      const expectedSignature = crypto
        .createHmac('sha256', secret)
        .update(rawBody ?? Buffer.from(JSON.stringify(body)))
        .digest('hex');

      if (!safeEqual(expectedSignature, webhookSignature)) {
        throw new Error('Webhook signature verification failed');
      }
    } else if (!isDemoMode()) {
      // Real payments are live but webhooks cannot be authenticated: reject them
      throw new Error('Webhook secret is not configured');
    }

    const event = body.event || 'unknown';
    const paymentEntity = body.payload?.payment?.entity;

    // Atomic webhook idempotency deduplication
    const eventId =
      headerEventId?.trim() ||
      crypto
        .createHash('sha256')
        .update(`${event}:${paymentEntity?.id || ''}:${paymentEntity?.order_id || ''}:${body.created_at || ''}`)
        .digest('hex')
        .slice(0, 32);

    let webhookRecordId: any;
    try {
      const record = await WebhookEvent.create({
        eventId,
        gateway: 'razorpay',
        eventType: event,
        status: 'processing',
      });
      webhookRecordId = record._id;
    } catch (err: any) {
      if (err?.code === 11000) {
        return { status: 'duplicate_ignored', event, eventId };
      }
      throw err;
    }

    try {
      console.log(`[Razorpay Webhook] Received event: ${event} (${eventId})`);

      if (!paymentEntity?.order_id) {
        await WebhookEvent.updateOne({ _id: webhookRecordId }, { $set: { status: 'processed', processedAt: new Date() } });
        return { status: 'processed', event, eventId };
      }

      const payment = await Payment.findOne({ gatewayOrderId: paymentEntity.order_id });
      if (!payment) {
        await WebhookEvent.updateOne({ _id: webhookRecordId }, { $set: { status: 'processed', processedAt: new Date() } });
        return { status: 'processed', event, eventId };
      }

      // Append webhook audit payload atomically so late refunds never get overwritten by stale in-memory saves
      await Payment.updateOne({ _id: payment._id }, { $push: { webhookEvents: body } });

      if (event === 'payment.captured') {
        const order = await Order.findById(payment.order);

        // Only an authenticated webhook may confirm an order. In demo mode the
        // webhook is unauthenticated, so it is recorded but never trusted to pay.
        if (hasRealSecret && order) {
          if (paymentEntity.amount !== Math.round(order.total * 100)) {
            await Payment.updateOne(
              { _id: payment._id },
              { $set: { failureReason: 'Captured amount does not match the order total' } }
            );
            console.error(`[Razorpay Webhook] Amount mismatch on order ${order.orderNumber}`);
          } else if (order.paymentStatus !== 'paid') {
            const outcome = await this.fulfillPaidOrder(
              order,
              payment,
              paymentEntity.order_id,
              paymentEntity.id,
              'confirmed-by-webhook'
            );
            if (outcome.status === 'not_payable') {
              await Payment.updateOne(
                { _id: payment._id },
                { $set: { status: 'captured', gatewayPaymentId: paymentEntity.id } }
              );
              payment.status = 'captured';
              payment.gatewayPaymentId = paymentEntity.id;
              const failureReason = await this.refundLatePayment(payment);
              await Payment.updateOne({ _id: payment._id }, { $set: { failureReason } });
              console.error(`[Razorpay Webhook] Payment for cancelled order ${order.orderNumber}: ${failureReason}`);
            }
          } else if (
            order.paymentDetails?.gatewayOrderId &&
            order.paymentDetails.gatewayOrderId !== paymentEntity.order_id &&
            payment.status !== 'captured'
          ) {
            // A second gateway order for an already-paid order was captured: record and refund the duplicate charge
            await Payment.updateOne(
              { _id: payment._id },
              { $set: { status: 'captured', gatewayPaymentId: paymentEntity.id } }
            );
            payment.status = 'captured';
            payment.gatewayPaymentId = paymentEntity.id;
            const failureReason = await this.refundLatePayment(
              payment,
              `duplicate-payment:${payment._id}`,
              `Duplicate payment captured for already-paid order ${order.orderNumber}`
            );
            await Payment.updateOne({ _id: payment._id }, { $set: { failureReason } });
            console.error(`[Razorpay Webhook] Duplicate payment for paid order ${order.orderNumber}: ${failureReason}`);
          }
        } else {
          await Payment.updateOne({ _id: payment._id }, { $set: { status: 'captured' } });
        }
      } else if (event === 'payment.failed') {
        await Payment.updateOne(
          { _id: payment._id, status: { $ne: 'captured' } },
          { $set: { status: 'failed', failureReason: paymentEntity.error_description || 'Gateway failed' } }
        );
      }

      await WebhookEvent.updateOne({ _id: webhookRecordId }, { $set: { status: 'processed', processedAt: new Date() } });

      return { status: 'processed', event, eventId };
    } catch (error: any) {
      await WebhookEvent.deleteOne({ _id: webhookRecordId }).catch(() => {});
      throw error;
    }
  }
}

export const paymentService = new PaymentService();
