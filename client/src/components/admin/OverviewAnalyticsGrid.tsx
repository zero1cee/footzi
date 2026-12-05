import React, { useMemo, useState } from 'react';
import {
  TrendingUp,
  ShoppingBag,
  Truck,
  MoreHorizontal,
  Calendar,
  ChevronDown,
  RotateCcw,
  PackageCheck,
  AlertTriangle,
  ArrowUpRight,
} from 'lucide-react';
import { formatINR } from '@/lib/utils';

type AdminTab =
  | 'overview'
  | 'sales'
  | 'orders'
  | 'customers'
  | 'suppliers'
  | 'products'
  | 'coupons'
  | 'returns'
  | 'inventory'
  | 'settings';

interface Props {
  analytics: any;
  productsList: any[];
  returnsList: any[];
  salesSeries: { date: string; revenue: number; orders?: number }[];
  salesPeriod: 7 | 30;
  onChangeSalesPeriod: (days: 7 | 30) => void;
  onNavigate: (tab: AdminTab) => void;
}

const CARD = 'bg-white rounded-[24px] p-6 shadow-[0_4px_24px_rgba(0,0,0,0.03)] border border-[#E5E8E3]/80 transition-transform duration-300';
const DONUT_COLORS = ['#98C19F', '#E8D9B5', '#C3D8E0', '#B4B3D8'];

const compactINR = (v: number): string =>
  v >= 100_000
    ? `₹${(v / 100_000).toFixed(1)}L`
    : v >= 1000
      ? `₹${(v / 1000).toFixed(v >= 10_000 ? 0 : 1)}k`
      : `₹${Math.round(v)}`;

const shortDayLabel = (iso: string): string => {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { weekday: 'short' });
};

const shortDateTime = (v?: string): string => {
  if (!v) return 'Just now';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

export const OverviewAnalyticsGrid: React.FC<Props> = ({
  analytics,
  productsList,
  returnsList,
  salesSeries,
  salesPeriod,
  onChangeSalesPeriod,
  onNavigate,
}) => {
  const metrics = analytics?.metrics || {};
  const recentOrders: any[] = analytics?.recentOrders || [];
  const lowStockVariants: any[] = analytics?.lowStockVariants || [];

  // Build 7 clean daily bars from the live sales series (or aggregate recentOrders as graceful fallback)
  const chartBars = useMemo(() => {
    if (salesSeries.length > 0) {
      if (salesPeriod === 7) {
        return salesSeries.slice(-7).map((d) => ({
          key: d.date,
          label: shortDayLabel(d.date),
          fullDate: d.date,
          value: d.revenue,
        }));
      }
      // Group 30-day series into 7 even buckets for the bar silhouette
      const chunkSize = Math.max(1, Math.ceil(salesSeries.length / 7));
      const buckets: { key: string; label: string; fullDate: string; value: number }[] = [];
      for (let i = 0; i < salesSeries.length; i += chunkSize) {
        const chunk = salesSeries.slice(i, i + chunkSize);
        const start = new Date(`${chunk[0].date}T00:00:00`);
        buckets.push({
          key: chunk[0].date,
          label: Number.isNaN(start.getTime()) ? chunk[0].date : start.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
          fullDate: `${chunk[0].date} – ${chunk[chunk.length - 1].date}`,
          value: chunk.reduce((sum, item) => sum + (item.revenue || 0), 0),
        });
      }
      return buckets.slice(-7);
    }

    // Fallback when sales endpoint isn't available (e.g. offline/unit mock)
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const totals = new Array(7).fill(0);
    recentOrders.forEach((o, idx) => {
      const d = o.createdAt ? new Date(o.createdAt) : null;
      const dayIdx = d && !Number.isNaN(d.getTime()) ? (d.getDay() + 6) % 7 : idx % 7;
      totals[dayIdx] += o.total || 0;
    });
    return days.map((label, i) => ({ key: label, label, fullDate: label, value: totals[i] }));
  }, [salesSeries, salesPeriod, recentOrders]);

  const highestIndex = useMemo(() => {
    let best = Math.max(0, chartBars.length - 1);
    let maxVal = -1;
    chartBars.forEach((b, idx) => {
      if (b.value >= maxVal) {
        maxVal = b.value;
        best = idx;
      }
    });
    return best;
  }, [chartBars]);

  const [hoveredBar, setHoveredBar] = useState<number | null>(null);
  const activeBarIndex = hoveredBar !== null && chartBars[hoveredBar] ? hoveredBar : highestIndex;
  const activeBar = chartBars[activeBarIndex];
  const maxBarValue = Math.max(1, ...chartBars.map((b) => b.value));
  const totalSeriesRevenue = chartBars.reduce((s, b) => s + b.value, 0);
  const avgBucketRevenue = chartBars.length > 0 ? Math.round(totalSeriesRevenue / chartBars.length) : 0;

  // Build 4-segment Donut Breakdown from active catalog categories
  const categoryBreakdown = useMemo(() => {
    const counts: Record<string, number> = {
      Sports: 0,
      Sneakers: 0,
      Oxfords: 0,
      'Boots & Slip-ons': 0,
    };
    productsList.forEach((p) => {
      const cat = String(p.category || '');
      if (cat === 'Sports') counts.Sports += 1;
      else if (cat === 'Sneakers') counts.Sneakers += 1;
      else if (cat === 'Oxfords') counts.Oxfords += 1;
      else counts['Boots & Slip-ons'] += 1;
    });
    const entries = Object.entries(counts).map(([name, count], idx) => ({
      name,
      count,
      color: DONUT_COLORS[idx % DONUT_COLORS.length],
    }));
    const total = entries.reduce((sum, e) => sum + e.count, 0);
    return { entries, total };
  }, [productsList]);

  const [activeSegment, setActiveSegment] = useState<string | null>(null);

  const conversionRate =
    metrics.totalOrdersCount > 0
      ? Math.round(((metrics.totalPaidOrders || 0) / metrics.totalOrdersCount) * 100)
      : 0;

  const attentionItems = useMemo(() => {
    const items: {
      id: string;
      kind: 'return' | 'stock';
      title: string;
      subtitle: string;
      detail: string;
      person: string;
      tab: AdminTab;
    }[] = [];

    returnsList
      .filter((r) => ['requested', 'approved', 'pickup_scheduled'].includes(r.status))
      .slice(0, 2)
      .forEach((ret) => {
        items.push({
          id: `ret-${ret._id}`,
          kind: 'return',
          title: `${ret.type === 'exchange' ? 'Size Swap' : 'Return'} | ${ret.returnNumber}`,
          subtitle: `Status: ${String(ret.status).replace(/_/g, ' ')}`,
          detail: ret.items?.[0]?.productName || 'Footwear Request',
          person: ret.user?.name || 'Customer',
          tab: 'returns',
        });
      });

    lowStockVariants.slice(0, Math.max(1, 3 - items.length)).forEach((v) => {
      items.push({
        id: `stk-${v._id || v.variantSku}`,
        kind: 'stock',
        title: `Low Stock | ${v.product?.name || 'Footwear'}`,
        subtitle: `SKU: ${v.variantSku}`,
        detail: `${v.availableStock} left (${v.size})`,
        person: 'Agra Guild',
        tab: 'inventory',
      });
    });

    return items.slice(0, 3);
  }, [returnsList, lowStockVariants]);

  // SVG Donut Geometry
  const donutRadius = 46;
  const donutCircumference = 2 * Math.PI * donutRadius;
  let runningOffset = 0;

  return (
    <div className="space-y-5">
      {/* Row 1: 3 Equal Rounded KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Card 1 */}
        <div className={CARD}>
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-[#EAF2EC] text-[#3B664A] flex items-center justify-center shrink-0">
                <TrendingUp className="w-4 h-4" />
              </span>
              <span className="text-sm font-medium text-[#181A18]">Revenue Kept</span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              aria-label="Open Sales report"
              className="w-8 h-8 rounded-full border border-[#E5E8E3] text-[#6E736D] hover:text-[#181A18] hover:border-[#C5CBC3] flex items-center justify-center transition-colors"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-baseline flex-wrap gap-2.5">
            <span className="text-2xl sm:text-[30px] font-semibold tracking-tight text-[#181A18] tabular-nums">
              {formatINR(metrics.totalRevenue || 0)}
            </span>
            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[#E3F2E7] text-[#2F6242] text-[11px] font-semibold">
              <ArrowUpRight className="w-3 h-3" /> {metrics.totalPaidOrders || 0} paid
            </span>
            <span className="text-xs text-[#6E736D]">
              {metrics.refundedFromPaid > 0 ? `${formatINR(metrics.refundedFromPaid)} refunded` : 'Net after refunds'}
            </span>
          </div>
        </div>

        {/* Card 2 */}
        <div className={CARD}>
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-[#ECEBF6] text-[#5B5896] flex items-center justify-center shrink-0">
                <ShoppingBag className="w-4 h-4" />
              </span>
              <span className="text-sm font-medium text-[#181A18]">Total Orders</span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              aria-label="Open Orders"
              className="w-8 h-8 rounded-full border border-[#E5E8E3] text-[#6E736D] hover:text-[#181A18] hover:border-[#C5CBC3] flex items-center justify-center transition-colors"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-baseline flex-wrap gap-2.5">
            <span className="text-2xl sm:text-[30px] font-semibold tracking-tight text-[#181A18] tabular-nums">
              {metrics.totalOrdersCount || 0}
            </span>
            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[#E3F2E7] text-[#2F6242] text-[11px] font-semibold">
              <ArrowUpRight className="w-3 h-3" /> {conversionRate}%
            </span>
            <span className="text-xs text-[#6E736D]">
              {metrics.totalPaidOrders || 0} completed checkouts
            </span>
          </div>
        </div>

        {/* Card 3 */}
        <div className={CARD}>
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-[#F6EFE2] text-[#8E6F3E] flex items-center justify-center shrink-0">
                <Truck className="w-4 h-4" />
              </span>
              <span className="text-sm font-medium text-[#181A18]">Agra Dropship</span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('suppliers')}
              aria-label="Open Fulfillment Queue"
              className="w-8 h-8 rounded-full border border-[#E5E8E3] text-[#6E736D] hover:text-[#181A18] hover:border-[#C5CBC3] flex items-center justify-center transition-colors"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-baseline flex-wrap gap-2.5">
            <span className="text-2xl sm:text-[30px] font-semibold tracking-tight text-[#181A18] tabular-nums">
              {metrics.activeSupplierOrders || 0} Active
            </span>
            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[#E3F2E7] text-[#2F6242] text-[11px] font-semibold">
              {metrics.returnRatePercent || 0}% ret.
            </span>
            <span className="text-xs text-[#6E736D]">
              {metrics.pendingReturnsCount || 0} pending review
            </span>
          </div>
        </div>
      </div>

      {/* Row 2: Asymmetric Mid Grid (Report Sales Bar Chart + Catalog Breakdown Donut) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Report Sales Bar Chart */}
        <div className={`lg:col-span-7 ${CARD} flex flex-col justify-between`}>
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#181A18]">Report Sales</h2>
              <p className="text-xs text-[#6E736D] mt-0.5">
                {formatINR(avgBucketRevenue)} average {salesPeriod === 7 ? 'daily' : 'per period'} revenue
              </p>
            </div>
            <div className="relative">
              <label htmlFor="overview-period" className="sr-only">Sales report period</label>
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E5E8E3] bg-white text-xs font-medium text-[#181A18]">
                <Calendar className="w-3.5 h-3.5 text-[#6E736D]" />
                <select
                  id="overview-period"
                  value={salesPeriod}
                  onChange={(e) => onChangeSalesPeriod(Number(e.target.value) as 7 | 30)}
                  className="bg-transparent focus:outline-none cursor-pointer pr-1 text-xs font-medium text-[#181A18]"
                >
                  <option value={7}>Last 7 Days</option>
                  <option value={30}>Last 30 Days</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-[#6E736D] pointer-events-none" />
              </div>
            </div>
          </div>

          {/* Floating Active Bar Callout + Hatched SVG Bars */}
          <div className="relative pt-2">
            {activeBar && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#EEF1ED] text-[#181A18] text-xs mb-3">
                <span className="w-2 h-2 rounded-full bg-[#3B664A]" />
                <span className="font-semibold tabular-nums">{formatINR(activeBar.value)}</span>
                <span className="text-[#6E736D] text-[11px]">{activeBar.fullDate}</span>
              </div>
            )}

            <svg
              viewBox="0 0 560 185"
              role="img"
              aria-label={`Sales report across ${chartBars.length} periods totaling ${formatINR(totalSeriesRevenue)}`}
              className="w-full h-auto overflow-visible"
            >
              <defs>
                <pattern id="footzi-hatch" width="8" height="8" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
                  <rect width="8" height="8" fill="#3B664A" />
                  <line x1="0" y1="0" x2="0" y2="8" stroke="#538162" strokeWidth="3" />
                </pattern>
              </defs>

              {[0, 0.33, 0.66, 1].map((ratio) => {
                const y = 148 - ratio * 124;
                const val = maxBarValue * ratio;
                return (
                  <g key={ratio}>
                    <line
                      x1="48"
                      x2="552"
                      y1={y}
                      y2={y}
                      stroke="#D8DDD6"
                      strokeWidth="1"
                      strokeDasharray={ratio === 0 ? undefined : '3 4'}
                    />
                    <text x="40" y={y + 4} textAnchor="end" fontSize="10" fill="#6E736D">
                      {compactINR(val)}
                    </text>
                  </g>
                );
              })}

              {chartBars.map((bar, idx) => {
                const slot = (552 - 58) / Math.max(1, chartBars.length);
                const barW = Math.min(44, slot * 0.62);
                const x = 58 + idx * slot + (slot - barW) / 2;
                const rawH = maxBarValue > 0 ? (bar.value / maxBarValue) * 120 : 0;
                const h = Math.max(rawH, bar.value > 0 ? 12 : 8);
                const y = 148 - h;
                const isActive = idx === activeBarIndex;

                return (
                  <g
                    key={bar.key}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredBar(idx)}
                    onMouseLeave={() => setHoveredBar(null)}
                    onClick={() => setHoveredBar(idx)}
                  >
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={h}
                      rx={8}
                      fill={isActive ? 'url(#footzi-hatch)' : '#E1E5DF'}
                    >
                      <title>{`${bar.fullDate}: ${formatINR(bar.value)}`}</title>
                    </rect>
                    <text
                      x={x + barW / 2}
                      y={170}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight={isActive ? 600 : 400}
                      fill={isActive ? '#181A18' : '#6E736D'}
                    >
                      {bar.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Catalog Breakdown Donut */}
        <div className={`lg:col-span-5 ${CARD} lg:rotate-[0.6deg] hover:rotate-0 flex flex-col justify-between`}>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-semibold text-[#181A18]">Catalog Breakdown</h2>
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="text-xs font-medium text-[#6E736D] hover:text-[#181A18] transition-colors"
            >
              See Detail
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 my-auto py-2">
            <div className="relative w-40 h-40 shrink-0">
              <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90" role="img" aria-label="Catalog breakdown by footwear category">
                {categoryBreakdown.total === 0 ? (
                  <circle cx="60" cy="60" r={donutRadius} fill="none" stroke="#E1E5DF" strokeWidth="18" />
                ) : (
                  categoryBreakdown.entries.map((seg) => {
                    if (seg.count === 0) return null;
                    const fraction = seg.count / categoryBreakdown.total;
                    const dash = Math.max(0, fraction * donutCircumference - 3);
                    const offset = runningOffset;
                    runningOffset += fraction * donutCircumference;
                    const dimmed = activeSegment && activeSegment !== seg.name;
                    return (
                      <circle
                        key={seg.name}
                        cx="60"
                        cy="60"
                        r={donutRadius}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth={activeSegment === seg.name ? 21 : 18}
                        strokeDasharray={`${dash} ${donutCircumference}`}
                        strokeDashoffset={-offset}
                        opacity={dimmed ? 0.35 : 1}
                        className="transition-all duration-200 cursor-pointer"
                        onMouseEnter={() => setActiveSegment(seg.name)}
                        onMouseLeave={() => setActiveSegment(null)}
                      />
                    );
                  })
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                <span className="text-2xl font-semibold text-[#181A18] tabular-nums">
                  {activeSegment
                    ? categoryBreakdown.entries.find((e) => e.name === activeSegment)?.count ?? 0
                    : productsList.length}
                </span>
                <span className="text-[11px] text-[#6E736D]">
                  {activeSegment || `${metrics.totalProducts || 0} Active`}
                </span>
              </div>
            </div>

            <ul className="space-y-2.5 flex-1 w-full sm:w-auto">
              {categoryBreakdown.entries.map((seg) => (
                <li key={seg.name}>
                  <button
                    type="button"
                    onMouseEnter={() => setActiveSegment(seg.name)}
                    onMouseLeave={() => setActiveSegment(null)}
                    onClick={() => onNavigate('products')}
                    className="w-full flex items-center justify-between gap-2 text-xs text-[#181A18] hover:opacity-80"
                  >
                    <span className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: seg.color }} />
                      <span className="text-[#4A4E49]">{seg.name}</span>
                    </span>
                    <span className="font-semibold tabular-nums">{seg.count}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Row 3: Asymmetric Lower Grid (Recent Orders + Low Stock & Returns Queue) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Recent Orders */}
        <div className={`lg:col-span-5 ${CARD} lg:-rotate-[0.4deg] hover:rotate-0`}>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-[#181A18]">Last Transaction</h2>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="text-xs font-medium text-[#6E736D] hover:text-[#181A18]"
            >
              See All
            </button>
          </div>

          {recentOrders.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#6E736D] bg-[#F6F7F5] rounded-2xl">
              No customer orders recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-[#ECEEEB]">
              {recentOrders.slice(0, 4).map((ord: any) => (
                <div key={ord._id || ord.orderNumber} className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-10 h-10 rounded-xl bg-[#F2F4F0] text-[#3B664A] flex items-center justify-center shrink-0">
                      <PackageCheck className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-xs font-semibold text-[#181A18] truncate">{ord.customerName || ord.orderNumber}</p>
                        {ord.paymentDetails?.method === 'cod' && (
                          <span className="text-[10px] font-mono uppercase bg-[#F6EFE2] text-[#8E6F3E] px-1.5 py-0.5 rounded">
                            COD
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#6E736D] truncate">
                        {ord.orderNumber} · {shortDateTime(ord.createdAt)}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-semibold text-[#2F6242] tabular-nums">{formatINR(ord.total)}</p>
                    <p className="text-[10px] capitalize text-[#6E736D]">{ord.paymentStatus}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Low Stock & Returns Queue */}
        <div className={`lg:col-span-7 ${CARD} lg:rotate-[0.4deg] hover:rotate-0`}>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-[#181A18]">
              Workshop &amp; Stock Alerts ({(metrics.lowStockCount || lowStockVariants.length || 0) + (metrics.pendingReturnsCount || 0)})
            </h2>
            <button
              type="button"
              onClick={() => onNavigate(lowStockVariants.length > 0 ? 'inventory' : 'returns')}
              className="text-xs font-medium text-[#6E736D] hover:text-[#181A18]"
            >
              See All
            </button>
          </div>

          {attentionItems.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#6E736D] bg-[#F6F7F5] rounded-2xl">
              All variants are well stocked and there are zero pending return reviews.
            </div>
          ) : (
            <div className="divide-y divide-[#ECEEEB]">
              {attentionItems.map((item) => (
                <div key={item.id} className="py-3 first:pt-1 last:pb-1 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <div className="sm:col-span-6 flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-full border border-[#E5E8E3] bg-[#FAFBF9] text-[#4A4E49] flex items-center justify-center shrink-0">
                      {item.kind === 'return' ? <RotateCcw className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4 text-[#B76E2E]" />}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#181A18] truncate">{item.title}</p>
                      <p className="text-[11px] text-[#6E736D] truncate">{item.subtitle}</p>
                    </div>
                  </div>
                  <div className="sm:col-span-3 text-xs text-[#4A4E49] truncate">
                    {item.detail}
                  </div>
                  <div className="sm:col-span-3 flex items-center sm:justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigate(item.tab)}
                      className="text-xs font-medium text-[#181A18] hover:text-[#3B664A] underline decoration-[#C5CBC3]"
                    >
                      {item.person}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
