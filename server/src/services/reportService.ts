import { Order } from '../models/Order.js';
import { User } from '../models/User.js';
import { ReturnRequest } from '../models/ReturnRequest.js';

const TZ = 'Asia/Kolkata';
const DAY = 86_400_000;

/** A date as YYYY-MM-DD on the shop's calendar (India), which is what a day of sales means to the owner. */
const istDay = (date: Date): string => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(date);

// The moment an order was paid; older or unpaid-then-paid orders without a timestamp fall back to when they were placed
const paidDate = { $ifNull: ['$paymentDetails.paidAt', '$createdAt'] };

const clampDays = (days: unknown): number => {
  const n = Math.floor(Number(days));
  return [7, 30, 90, 365].includes(n) ? n : 30;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function resolveIstRange(daysInput?: unknown, fromInput?: unknown, toInput?: unknown): {
  days: number;
  fromKey: string;
  toKey: string;
  since: Date;
  until: Date;
  keys: string[];
  prevSince: Date;
  prevUntil: Date;
  prevFromKey: string;
  prevToKey: string;
} {
  if (typeof fromInput === 'string' && fromInput.trim() && typeof toInput === 'string' && toInput.trim()) {
    const fromKey = fromInput.trim();
    const toKey = toInput.trim();
    if (!DATE_RE.test(fromKey) || !DATE_RE.test(toKey)) {
      throw new Error('Use YYYY-MM-DD dates for custom ranges.');
    }
    const since = new Date(`${fromKey}T00:00:00+05:30`);
    const until = new Date(`${toKey}T23:59:59.999+05:30`);
    if (Number.isNaN(since.getTime()) || Number.isNaN(until.getTime())) {
      throw new Error('Use valid YYYY-MM-DD dates.');
    }
    if (since > until) {
      throw new Error('Start date must be on or before end date.');
    }
    const days = Math.round((until.getTime() - since.getTime() + 1) / DAY);
    if (days > 366) {
      throw new Error('Choose a date range of 366 days or less.');
    }
    const keys: string[] = [];
    for (let i = 0; i < days; i++) {
      keys.push(istDay(new Date(since.getTime() + i * DAY + 12 * 3_600_000)));
    }
    const prevUntil = new Date(since.getTime() - 1);
    const prevSince = new Date(since.getTime() - days * DAY);
    return {
      days,
      fromKey,
      toKey,
      since,
      until,
      keys,
      prevSince,
      prevUntil,
      prevFromKey: istDay(new Date(prevSince.getTime() + 12 * 3_600_000)),
      prevToKey: istDay(new Date(prevUntil.getTime() - 12 * 3_600_000)),
    };
  }

  const days = clampDays(daysInput);
  const keys: string[] = [];
  for (let i = days - 1; i >= 0; i--) keys.push(istDay(new Date(Date.now() - i * DAY)));
  const fromKey = keys[0];
  const toKey = keys[keys.length - 1];
  const since = new Date(`${fromKey}T00:00:00+05:30`);
  const until = new Date(`${toKey}T23:59:59.999+05:30`);
  const prevUntil = new Date(since.getTime() - 1);
  const prevSince = new Date(since.getTime() - days * DAY);
  return {
    days,
    fromKey,
    toKey,
    since,
    until,
    keys,
    prevSince,
    prevUntil,
    prevFromKey: istDay(new Date(prevSince.getTime() + 12 * 3_600_000)),
    prevToKey: istDay(new Date(prevUntil.getTime() - 12 * 3_600_000)),
  };
}

export class ReportService {
  /**
   * Sales for the last N days or a custom IST date range. "Revenue" is money kept:
   * what customers paid minus what was refunded. Cancelled-and-refunded orders net to zero.
   */
  async sales(daysInput: unknown, fromInput?: unknown, toInput?: unknown) {
    const { days, fromKey, toKey, since, until, keys } = resolveIstRange(daysInput, fromInput, toInput);
    const settled = { paymentStatus: { $in: ['paid', 'refunded'] } };

    const [daily, products, coupons, funnel] = await Promise.all([
      Order.aggregate([
        { $match: settled },
        { $addFields: { paidOn: paidDate } },
        { $match: { paidOn: { $gte: since, $lte: until } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$paidOn', timezone: TZ } },
            gross: { $sum: '$total' },
            refunded: { $sum: '$refundedAmount' },
            orders: { $sum: 1 },
          },
        },
      ]),
      Order.aggregate([
        { $match: { paymentStatus: 'paid' } },
        { $addFields: { paidOn: paidDate } },
        { $match: { paidOn: { $gte: since, $lte: until } } },
        { $unwind: '$items' },
        {
          $group: {
            _id: { product: '$items.product', name: '$items.name' },
            units: { $sum: '$items.quantity' },
            revenue: { $sum: '$items.lineTotal' },
          },
        },
        { $sort: { revenue: -1 } },
        { $limit: 8 },
        { $project: { _id: 0, productId: '$_id.product', name: '$_id.name', units: 1, revenue: 1 } },
      ]),
      Order.aggregate([
        { $match: { paymentStatus: 'paid', couponCode: { $exists: true, $nin: [null, ''] } } },
        { $addFields: { paidOn: paidDate } },
        { $match: { paidOn: { $gte: since, $lte: until } } },
        { $group: { _id: '$couponCode', uses: { $sum: 1 }, discountGiven: { $sum: '$discount' }, revenue: { $sum: '$total' } } },
        { $sort: { uses: -1 } },
        { $limit: 8 },
        { $project: { _id: 0, code: '$_id', uses: 1, discountGiven: 1, revenue: 1 } },
      ]),
      // Of the orders started in this period, how many were paid, and how many were abandoned or cancelled unpaid
      Order.aggregate([
        { $match: { createdAt: { $gte: since, $lte: until } } },
        {
          $group: {
            _id: null,
            started: { $sum: 1 },
            paid: { $sum: { $cond: [{ $in: ['$paymentStatus', ['paid', 'refunded']] }, 1, 0] } },
            abandoned: { $sum: { $cond: [{ $and: [{ $eq: ['$orderStatus', 'cancelled'] }, { $eq: ['$paymentStatus', 'pending'] }] }, 1, 0] } },
            guest: { $sum: { $cond: ['$isGuest', 1, 0] } },
          },
        },
      ]),
    ]);

    const byDay = new Map<string, { gross: number; refunded: number; orders: number }>(daily.map((d) => [d._id as string, d]));
    const series = keys.map((date) => {
      const d = byDay.get(date);
      const gross = d?.gross ?? 0;
      const refunded = d?.refunded ?? 0;
      return { date, orders: d?.orders ?? 0, revenue: Math.round(gross - refunded), refunded: Math.round(refunded) };
    });

    const orders = series.reduce((sum, d) => sum + d.orders, 0);
    const revenue = series.reduce((sum, d) => sum + d.revenue, 0);
    const refunded = series.reduce((sum, d) => sum + d.refunded, 0);
    const grossSales = Math.round(revenue + refunded);
    const f = funnel[0] ?? { started: 0, paid: 0, abandoned: 0, guest: 0 };

    return {
      days,
      from: fromKey,
      to: toKey,
      timezone: TZ,
      series,
      totals: {
        grossSales,
        revenue,
        orders,
        refunded,
        averageOrderValue: orders > 0 ? Math.round(grossSales / orders) : 0,
      },
      funnel: {
        started: f.started,
        paid: f.paid,
        abandoned: f.abandoned,
        guestOrders: f.guest,
        conversionPercent: f.started > 0 ? Math.round((f.paid / f.started) * 1000) / 10 : 0,
      },
      topProducts: products,
      coupons,
    };
  }

  /**
   * Returns period-scoped KPIs plus the immediately preceding comparison window of equal length
   * and top-selling variants for the owner overview.
   */
  async overviewPeriodSummary(daysInput?: unknown, fromInput?: unknown, toInput?: unknown) {
    const r = resolveIstRange(daysInput, fromInput, toInput);
    const settled = { paymentStatus: { $in: ['paid', 'refunded'] } };

    const aggregateWindow = (since: Date, until: Date) =>
      Promise.all([
        Order.aggregate([
          { $match: settled },
          { $addFields: { paidOn: paidDate } },
          { $match: { paidOn: { $gte: since, $lte: until } } },
          {
            $group: {
              _id: null,
              grossSales: { $sum: '$total' },
              refunds: { $sum: { $ifNull: ['$refundedAmount', 0] } },
              paidOrders: { $sum: 1 },
            },
          },
        ]),
        Order.countDocuments({ createdAt: { $gte: since, $lte: until } }),
        ReturnRequest.countDocuments({ createdAt: { $gte: since, $lte: until } }),
      ]);

    const [[currAgg, currOrdersCount, currReturnsCount], [prevAgg, prevOrdersCount, prevReturnsCount], topVariants] =
      await Promise.all([
        aggregateWindow(r.since, r.until),
        aggregateWindow(r.prevSince, r.prevUntil),
        Order.aggregate([
          { $match: { paymentStatus: 'paid' } },
          { $addFields: { paidOn: paidDate } },
          { $match: { paidOn: { $gte: r.since, $lte: r.until } } },
          { $unwind: '$items' },
          {
            $group: {
              _id: { sku: '$items.sku', name: '$items.name', size: '$items.size', color: '$items.color' },
              units: { $sum: '$items.quantity' },
              revenue: { $sum: '$items.lineTotal' },
            },
          },
          { $sort: { revenue: -1, units: -1 } },
          { $limit: 6 },
          {
            $project: {
              _id: 0,
              sku: '$_id.sku',
              name: '$_id.name',
              size: '$_id.size',
              color: '$_id.color',
              units: 1,
              revenue: 1,
            },
          },
        ]),
      ]);

    const fmt = (agg: any[], ordersCount: number, returnsCount: number) => {
      const grossSales = Math.round(agg[0]?.grossSales ?? 0);
      const refunds = Math.round(agg[0]?.refunds ?? 0);
      const netSales = Math.round(grossSales - refunds);
      const paidOrders = agg[0]?.paidOrders ?? 0;
      return {
        grossSales,
        refunds,
        netSales,
        paidOrders,
        ordersCount,
        returnsCount,
        averageOrderValue: paidOrders > 0 ? Math.round(grossSales / paidOrders) : 0,
      };
    };

    const current = fmt(currAgg, currOrdersCount, currReturnsCount);
    const previous = fmt(prevAgg, prevOrdersCount, prevReturnsCount);
    const pctDelta = (now: number, prev: number): number | null => {
      if (prev <= 0) return now > 0 ? 100 : 0;
      return Math.round(((now - prev) / prev) * 1000) / 10;
    };

    return {
      range: {
        days: r.days,
        from: r.fromKey,
        to: r.toKey,
        comparisonFrom: r.prevFromKey,
        comparisonTo: r.prevToKey,
        timezone: TZ,
      },
      kpis: {
        ...current,
        previous,
        netSalesDeltaPercent: pctDelta(current.netSales, previous.netSales),
        ordersDeltaPercent: pctDelta(current.paidOrders, previous.paidOrders),
      },
      topVariants,
      definitions: {
        grossSales: 'Sum of order totals for orders paid or refunded in the selected IST date range (before refunds).',
        netSales: 'Gross sales minus refunded amounts on settled orders in the selected IST date range.',
        paidOrders: 'Settled orders (paid or refunded) with payment/order date inside the selected IST date range.',
        averageOrderValue: 'Gross sales divided by paid orders in the selected IST date range.',
        comparisonPeriod: `Immediately preceding ${r.days}-day IST window (${r.prevFromKey} to ${r.prevToKey}).`,
      },
    };
  }

  /**
   * Single customer detail view: lifetime spend using the exact same report definition,
   * recent orders, returns/exchanges, and optional User profile (masked for demo_admin).
   */
  async customerDetail(emailInput: string) {
    const email = emailInput.trim().toLowerCase();
    if (!email || !email.includes('@')) {
      throw new Error('Valid customer email is required');
    }

    const [summaryAgg, orders, account] = await Promise.all([
      Order.aggregate([
        { $match: { paymentStatus: { $in: ['paid', 'refunded'] } } },
        { $addFields: { emailLower: { $toLower: '$customerEmail' } } },
        { $match: { emailLower: email } },
        { $sort: { createdAt: 1 } },
        {
          $group: {
            _id: '$emailLower',
            customerName: { $last: '$customerName' },
            customerPhone: { $last: '$customerPhone' },
            orders: { $sum: 1 },
            spent: { $sum: { $subtract: ['$total', { $ifNull: ['$refundedAmount', 0] }] } },
            refunded: { $sum: { $ifNull: ['$refundedAmount', 0] } },
            firstOrderAt: { $min: '$createdAt' },
            lastOrderAt: { $max: '$createdAt' },
            hasAccount: { $max: { $cond: [{ $eq: ['$isGuest', true] }, 0, 1] } },
          },
        },
      ]),
      Order.find({ customerEmail: { $regex: new RegExp(`^${email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') } })
        .select('-paymentDetails.gatewaySignature')
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
      User.findOne({ email }).select('name email phone role addresses createdAt').lean(),
    ]);

    const orderIds = orders.map((o) => o._id);
    const returns = orderIds.length
      ? await ReturnRequest.find({ order: { $in: orderIds } }).sort({ createdAt: -1 }).lean()
      : [];

    const summary = summaryAgg[0]
      ? {
          email,
          customerName: summaryAgg[0].customerName,
          customerPhone: summaryAgg[0].customerPhone,
          orders: summaryAgg[0].orders,
          spent: Math.round(summaryAgg[0].spent),
          refunded: Math.round(summaryAgg[0].refunded),
          firstOrderAt: summaryAgg[0].firstOrderAt,
          lastOrderAt: summaryAgg[0].lastOrderAt,
          hasAccount: summaryAgg[0].hasAccount === 1 || Boolean(account),
        }
      : {
          email,
          customerName: orders[0]?.customerName || account?.name || 'Customer',
          customerPhone: orders[0]?.customerPhone || account?.phone || '',
          orders: 0,
          spent: 0,
          refunded: 0,
          firstOrderAt: orders[orders.length - 1]?.createdAt || account?.createdAt || null,
          lastOrderAt: orders[0]?.createdAt || null,
          hasAccount: Boolean(account),
        };

    return { customer: summary, account, orders, returns };
  }

  /**
   * Everyone who has paid for an order, grouped by email so that a person who ordered as a guest and later
   * with an account counts once. Name and email fields use the keys the demo-admin masking already hides.
   */
  async customers(params: { search?: unknown; sort?: unknown; page?: unknown; limit?: unknown }) {
    const search = typeof params.search === 'string' ? params.search.trim().slice(0, 60) : '';
    const sortKey = ({ spent: 'spent', orders: 'orders', recent: 'lastOrderAt' } as Record<string, string>)[String(params.sort)] ?? 'spent';
    const page = Math.max(1, Math.floor(Number(params.page)) || 1);
    const limit = Math.min(100, Math.max(1, Math.floor(Number(params.limit)) || 20));

    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pipeline: any[] = [
      { $match: { paymentStatus: { $in: ['paid', 'refunded'] } } },
      { $sort: { createdAt: 1 } },
      {
        $group: {
          _id: { $toLower: '$customerEmail' },
          customerName: { $last: '$customerName' },
          customerPhone: { $last: '$customerPhone' },
          orders: { $sum: 1 },
          spent: { $sum: { $subtract: ['$total', '$refundedAmount'] } },
          firstOrderAt: { $min: '$createdAt' },
          lastOrderAt: { $max: '$createdAt' },
          hasAccount: { $max: { $cond: [{ $eq: ['$isGuest', true] }, 0, 1] } },
        },
      },
      { $project: { _id: 0, email: '$_id', customerName: 1, customerPhone: 1, orders: 1, spent: { $round: ['$spent', 0] }, firstOrderAt: 1, lastOrderAt: 1, hasAccount: { $eq: ['$hasAccount', 1] } } },
      ...(search ? [{ $match: { $or: [{ email: { $regex: escaped, $options: 'i' } }, { customerName: { $regex: escaped, $options: 'i' } }] } }] : []),
      { $sort: { [sortKey]: -1, email: 1 } },
      {
        $facet: {
          rows: [{ $skip: (page - 1) * limit }, { $limit: limit }],
          total: [{ $count: 'n' }],
        },
      },
    ];

    const [result] = await Order.aggregate(pipeline);
    const total: number = result?.total?.[0]?.n ?? 0;
    const accounts = await User.countDocuments({ role: 'customer' });
    return { customers: result?.rows ?? [], total, page, totalPages: Math.ceil(total / limit) || 1, accounts };
  }

  /** Every customer, for the spreadsheet: single aggregation pass capped at `max` rows (avoids N+1 re-aggregation). */
  async allCustomers(max = 20_000) {
    const cap = Math.max(1, Math.min(50_000, Math.floor(max)));
    return Order.aggregate([
      { $match: { paymentStatus: { $in: ['paid', 'refunded'] } } },
      { $sort: { createdAt: 1 } },
      {
        $group: {
          _id: { $toLower: '$customerEmail' },
          customerName: { $last: '$customerName' },
          customerPhone: { $last: '$customerPhone' },
          orders: { $sum: 1 },
          spent: { $sum: { $subtract: ['$total', '$refundedAmount'] } },
          firstOrderAt: { $min: '$createdAt' },
          lastOrderAt: { $max: '$createdAt' },
          hasAccount: { $max: { $cond: [{ $eq: ['$isGuest', true] }, 0, 1] } },
        },
      },
      {
        $project: {
          _id: 0,
          email: '$_id',
          customerName: 1,
          customerPhone: 1,
          orders: 1,
          spent: { $round: ['$spent', 0] },
          firstOrderAt: 1,
          lastOrderAt: 1,
          hasAccount: { $eq: ['$hasAccount', 1] },
        },
      },
      { $sort: { spent: -1, email: 1 } },
      { $limit: cap },
    ]);
  }

  /** Orders as spreadsheet rows, newest first. Capped so one request cannot pull the whole database. */
  async orderRows(fromInput?: unknown, toInput?: unknown) {
    const to = toInput ? new Date(`${String(toInput)}T23:59:59.999+05:30`) : new Date();
    const from = fromInput ? new Date(`${String(fromInput)}T00:00:00+05:30`) : new Date(to.getTime() - 30 * DAY);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) throw new Error('Use dates like 2026-11-30.');
    if (to.getTime() - from.getTime() > 366 * DAY) throw new Error('Choose a range of a year or less.');
    return Order.find({ createdAt: { $gte: from, $lte: to } }).sort({ createdAt: -1 }).limit(20_000).lean();
  }
}

export const reportService = new ReportService();

/**
 * A spreadsheet cell. A value that starts with = + - @ would be run as a formula when the file is opened,
 * and customers choose their own names, so those are defused with a leading apostrophe.
 */
export const csvCell = (value: unknown): string => {
  let text = value instanceof Date ? value.toISOString() : String(value ?? '');
  if (/^[ \t]*[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const toCsv = (header: string[], rows: unknown[][]): string =>
  [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
