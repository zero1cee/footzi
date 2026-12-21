import crypto from 'crypto';
import { razorpayInstance } from '../config/razorpay.js';
import { Order } from '../models/Order.js';
import { Payment } from '../models/Payment.js';
import { withIdempotency } from '../models/IdempotencyKey.js';
import { emailService } from './emailService.js';
import { isDemoMode } from './paymentService.js';
import { withRetry } from '../utils/retry.js';

export interface RefundResult {
  refundId: string;
  amount: number;
  simulated: boolean;
  /** True when this reference had already been refunded, so nothing new was sent to the gateway. */
  alreadyIssued: boolean;
}

export class RefundService {
  /**
   * Sends money back to the customer's original payment method (or records an
   * idempotent manual payout for delivered COD orders).
   *
   * `reference` identifies the business event (a return request, a cancellation)
   * and makes the call idempotent via atomic conditional claiming so retries or
   * concurrent requests can never over-refund an order.
   */
  async refundOrder(params: {
    orderId: unknown;
    reference: string;
    reason: string;
    /** Rupees. Defaults to everything still refundable. */
    amount?: number;
    notify?: boolean;
    /** False when refunding a duplicate secondary capture so the primary paid order is untouched. */
    adjustOrderRefundedAmount?: boolean;
  }): Promise<RefundResult> {
    const { orderId, reference, reason, notify = true, adjustOrderRefundedAmount = true } = params;

    const [payment, targetOrder] = await Promise.all([
      Payment.findOne({
        order: orderId as any,
        status: { $in: ['captured', 'refunded'] },
        gatewayPaymentId: { $exists: true, $ne: null },
      }).sort({ createdAt: -1 }),
      Order.findById(orderId).select('paymentStatus paymentDetails total refundedAmount orderNumber orderStatus').lean(),
    ]);

    if (!payment) {
      if (targetOrder && targetOrder.paymentDetails?.method === 'cod' && targetOrder.paymentStatus === 'paid') {
        return this.refundCodOrder({
          order: targetOrder,
          reference,
          reason,
          requestedAmount: params.amount,
          notify,
        });
      }
      throw new Error('No captured payment was found for this order, so there is nothing to refund.');
    }

    const existing = payment.refunds.find((r) => r.reference === reference);
    if (existing) {
      return { refundId: existing.refundId, amount: existing.amount, simulated: existing.simulated, alreadyIssued: true };
    }

    const alreadyRefundedPaise = payment.refunds.reduce((sum, r) => sum + Math.round(r.amount * 100), 0);
    const paymentPaise = Math.round(payment.amount * 100);
    const remainingPaise = Math.max(0, paymentPaise - alreadyRefundedPaise);
    const requestedPaise = params.amount !== undefined ? Math.round(params.amount * 100) : remainingPaise;
    const amountPaise = Math.min(requestedPaise, remainingPaise);
    const amount = amountPaise / 100;
    if (!(amountPaise > 0)) {
      throw new Error('This payment has already been refunded in full.');
    }

    const simulated = isDemoMode();

    // Claim the reference AND enforce remaining-balance ceiling in integer paise atomically before talking to the gateway
    const claim = await Payment.updateOne(
      {
        _id: payment._id,
        'refunds.reference': { $ne: reference },
        $expr: {
          $lte: [
            {
              $add: [
                { $round: [{ $multiply: [{ $sum: '$refunds.amount' }, 100] }, 0] },
                amountPaise,
              ],
            },
            { $round: [{ $multiply: ['$amount', 100] }, 0] },
          ],
        },
      },
      {
        $push: {
          refunds: { refundId: 'pending', amount, reason, reference, simulated, status: 'pending', createdAt: new Date() },
        },
      }
    );
    if (claim.modifiedCount === 0) {
      const current = await Payment.findById(payment._id);
      const mine = current?.refunds.find((r) => r.reference === reference);
      if (mine) {
        return { refundId: mine.refundId ?? 'pending', amount: mine.amount ?? amount, simulated, alreadyIssued: true };
      }
      throw new Error('This payment has already been refunded in full.');
    }

    let refundId: string;
    try {
      if (simulated) {
        refundId = `rfnd_demo_${crypto.randomBytes(6).toString('hex')}`;
      } else {
        const gateway: any = await withRetry(
          () =>
            razorpayInstance.payments.refund(payment.gatewayPaymentId!, {
              amount: Math.round(amount * 100),
              speed: 'normal',
              receipt: reference.slice(0, 40),
              notes: { reason: reason.slice(0, 200), reference },
            }),
          { maxAttempts: 3, baseDelayMs: 250 }
        );
        refundId = gateway.id;
      }
    } catch (err: any) {
      const statusCode = Number(err?.statusCode || err?.status || 0);
      const isDefiniteRejection = statusCode >= 400 && statusCode < 500 && statusCode !== 408 && statusCode !== 429;
      if (isDefiniteRejection) {
        // Only release the claim when Razorpay clearly rejected the request; ambiguous timeouts/5xx
        // stay claimed so retries cannot double-refund a customer whose refund already succeeded.
        await Payment.updateOne({ _id: payment._id }, { $pull: { refunds: { reference } } });
      } else {
        await Payment.updateOne(
          { _id: payment._id, 'refunds.reference': reference },
          { $set: { 'refunds.$.refundId': 'pending_reconciliation', 'refunds.$.status': 'failed' } }
        );
      }
      const detail = err?.error?.description || err?.message || 'unknown gateway error';
      console.error(`[Footzi Refund] Gateway refused refund for ${payment.orderNumber}: ${detail}`);
      throw new Error(`The payment gateway could not process the refund: ${detail}`);
    }

    const updatedPayment = await Payment.findOneAndUpdate(
      { _id: payment._id, 'refunds.reference': reference },
      { $set: { 'refunds.$.refundId': refundId, 'refunds.$.status': 'processed' } },
      { returnDocument: 'after' }
    );
    const totalRefundedOnPayment = (updatedPayment?.refunds || []).reduce((sum, r) => sum + r.amount, 0);
    if (totalRefundedOnPayment >= payment.amount) {
      await Payment.updateOne({ _id: payment._id }, { $set: { status: 'refunded' } });
    }

    // Only real paid orders move to paymentStatus='refunded'; late auto-refunds on expired/cancelled
    // orders or duplicate secondary captures must not alter the primary order's paid/refunded ledger.
    let order = null as any;
    if (adjustOrderRefundedAmount && targetOrder?.paymentStatus === 'paid') {
      order = await Order.findByIdAndUpdate(orderId, { $inc: { refundedAmount: amount } }, { returnDocument: 'after' });
      if (order && order.refundedAmount >= order.total) {
        order.paymentStatus = 'refunded';
        await order.save();
      }
    } else {
      order = await Order.findById(orderId);
    }

    if (order && notify) {
      void emailService.refundIssued(order, amount, reason);
    }

    return { refundId, amount, simulated, alreadyIssued: false };
  }

  private async refundCodOrder(params: {
    order: any;
    reference: string;
    reason: string;
    requestedAmount?: number;
    notify: boolean;
  }): Promise<RefundResult> {
    const { order, reference, reason, requestedAmount, notify } = params;
    const { result, replayed } = await withIdempotency<RefundResult>(
      'cod-refund',
      `${order._id}:${reference}`,
      async () => {
        const latest = await Order.findById(order._id)
          .select('paymentStatus total refundedAmount orderStatus')
          .lean();
        if (!latest || latest.paymentStatus !== 'paid') {
          throw new Error('This COD order is not eligible for a refund.');
        }

        const remaining = Math.max(0, Math.round((latest.total - (latest.refundedAmount || 0)) * 100) / 100);
        const amount = Math.min(requestedAmount ?? remaining, remaining);
        if (!(amount > 0)) {
          throw new Error('This COD order has already been refunded in full.');
        }

        const updatedOrder = await Order.findOneAndUpdate(
          {
            _id: order._id,
            paymentStatus: 'paid',
            $expr: {
              $lte: [{ $add: [{ $ifNull: ['$refundedAmount', 0] }, amount] }, '$total'],
            },
          },
          {
            $inc: { refundedAmount: amount },
            $push: {
              statusHistory: {
                status: latest.orderStatus,
                timestamp: new Date(),
                note: `COD return refund payout of ₹${amount} approved (${reason}).`,
              },
            },
          },
          { returnDocument: 'after' }
        );
        if (!updatedOrder) {
          throw new Error('This COD order has already been refunded in full.');
        }

        if (updatedOrder.refundedAmount >= updatedOrder.total) {
          updatedOrder.paymentStatus = 'refunded';
          await updatedOrder.save();
        }

        if (notify) {
          void emailService.refundIssued(updatedOrder, amount, reason);
        }

        return {
          refundId: `rfnd_cod_${crypto.randomBytes(6).toString('hex')}`,
          amount,
          simulated: true,
          alreadyIssued: false,
        };
      }
    );

    return replayed ? { ...result, alreadyIssued: true } : result;
  }
}

export const refundService = new RefundService();
