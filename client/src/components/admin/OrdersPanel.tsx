import React, { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Search, Trash2 } from 'lucide-react';
import { adminService } from '@/services/adminService';
import { formatINR } from '@/lib/utils';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { formatISTDateTime } from './adminUtils';

const STATUSES = ['all', 'pending_payment', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'return_requested', 'returned'];
const label = (s: string) => (s === 'all' ? 'All orders' : s.replace(/_/g, ' '));
const when = (v: string) => formatISTDateTime(v);

/** A cancelled order that is still marked paid has had its stock returned but not its money. */
const needsRefund = (o: any) => o.orderStatus === 'cancelled' && o.paymentStatus === 'paid' && (o.refundedAmount || 0) < o.total;

interface Props {
  token: string;
  isReadOnly: boolean;
  canDelete?: boolean;
  onMessage: (message: string) => void;
  initialSearch?: string;
  locations?: { _id?: string; code: string; name: string }[];
}

export const OrdersPanel: React.FC<Props> = ({
  token,
  isReadOnly,
  canDelete,
  onMessage,
  initialSearch = '',
  locations,
}) => {
  const allowDelete = canDelete ?? !isReadOnly;
  const [status, setStatus] = useState('all');
  const [locationCode, setLocationCode] = useState('all');
  const [search, setSearch] = useState(initialSearch);
  const [submittedSearch, setSubmittedSearch] = useState(initialSearch);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ orders: any[]; total: number; totalPages: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [detailCache, setDetailCache] = useState<Record<string, { order?: any; payments?: any[]; returns?: any[] }>>({});
  const [loadingDetailId, setLoadingDetailId] = useState<string | null>(null);
  const [refundingId, setRefundingId] = useState<string | null>(null);
  const [confirmCancelOrderId, setConfirmCancelOrderId] = useState<string | null>(null);
  const [cancelOrderReason, setCancelOrderReason] = useState('');
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      setData(
        await adminService.getOrders(
          {
            status,
            ...(locationCode !== 'all' ? { locationCode } : {}),
            search: submittedSearch,
            page,
          },
          token
        )
      );
    } catch (err: any) {
      setError(err.message || 'Could not load orders');
    }
  }, [status, locationCode, submittedSearch, page, token]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (initialSearch !== undefined && initialSearch !== submittedSearch) {
      setSearch(initialSearch);
      setSubmittedSearch(initialSearch);
      setPage(1);
    }
  }, [initialSearch]);

  const refund = async (order: any) => {
    setRefundingId(order._id);
    try {
      const res = await adminService.refundCancelledOrder(order._id, token);
      onMessage(res.message);
      await load();
    } catch (err: any) {
      onMessage(err.message || 'The refund could not be issued');
    } finally {
      setRefundingId(null);
    }
  };

  const toggleExpand = (orderId: string) => {
    if (openId === orderId) {
      setOpenId(null);
      return;
    }
    setOpenId(orderId);
    setConfirmCancelOrderId(null);
    setCancelOrderReason('');
  };

  const fetchOrderDetail = async (orderId: string) => {
    setLoadingDetailId(orderId);
    try {
      const detail = await adminService.getOrderDetail(orderId, token);
      if (detail && (detail.order || detail.payments || detail.returns)) {
        setDetailCache((prev) => ({ ...prev, [orderId]: detail }));
      }
    } catch (err: any) {
      onMessage(err.message || 'Could not load order payment ledger');
    } finally {
      setLoadingDetailId(null);
    }
  };

  const cancelOrder = async (order: any) => {
    setCancellingId(order._id);
    try {
      const res = await adminService.cancelOrder(order._id, cancelOrderReason.trim() || undefined, token);
      setConfirmCancelOrderId(null);
      setCancelOrderReason('');
      onMessage(res.message || `Order #${order.orderNumber} cancelled`);
      await load();
      try {
        const refreshed = await adminService.getOrderDetail(order._id, token);
        if (refreshed?.order) setDetailCache((prev) => ({ ...prev, [order._id]: refreshed }));
      } catch {
        // Ignore secondary detail reload failure
      }
    } catch (err: any) {
      onMessage(err.message || 'Could not cancel order');
    } finally {
      setCancellingId(null);
    }
  };

  const removeOrder = async (order: any) => {
    if (!allowDelete) return;
    setDeletingId(order._id);
    try {
      const res = await adminService.deleteOrder(order._id, token);
      setConfirmDeleteId(null);
      if (openId === order._id) setOpenId(null);
      onMessage(res.message || `Order #${order.orderNumber} deleted`);
      await load();
    } catch (err: any) {
      onMessage(err.message || 'Could not delete order');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="bg-white p-4 sm:p-6 lg:p-8 rounded-[24px] border border-[#E5E8E3]/80 shadow-[0_4px_24px_rgba(0,0,0,0.03)] space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#ECEEEB] pb-4">
        <div>
          <h3 className="text-lg font-semibold text-[#181A18]">Customer Orders {data ? `(${data.total})` : ''}</h3>
          <p className="text-xs text-charcoal-500 mt-0.5">Search by order number, customer name or email. Open a row for the full picture.</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 w-full lg:w-auto">
          <form
            className="flex gap-2 w-full sm:w-auto"
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              setSubmittedSearch(search.trim());
            }}
          >
            <div className="relative flex-1 min-w-0">
              <input
                aria-label="Search orders"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search orders"
                className="bg-ivory-50 border border-ivory-300 pl-8 pr-3 py-2 text-xs rounded-xs focus:outline-none focus:border-charcoal-900 w-full sm:w-56"
              />
              <Search className="w-3.5 h-3.5 text-charcoal-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
            <Button type="submit" variant="secondary" size="sm" className="shrink-0">Search</Button>
          </form>
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="bg-ivory-50 border border-ivory-300 px-3 py-2 text-xs rounded-xs capitalize"
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>{label(s)}</option>
            ))}
          </select>
          {locations && locations.length > 0 && (
            <select
              aria-label="Filter by fulfillment location"
              value={locationCode}
              onChange={(e) => {
                setLocationCode(e.target.value);
                setPage(1);
              }}
              className="bg-ivory-50 border border-ivory-300 px-3 py-2 text-xs rounded-xs"
            >
              <option value="all">All fulfillment hubs</option>
              {locations.map((loc) => (
                <option key={loc.code} value={loc.code}>
                  {loc.code} · {loc.name}
                </option>
              ))}
              <option value="SPLIT">Split fulfillment</option>
            </select>
          )}
        </div>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xs" role="alert">{error}</div>}

      {data && data.orders.length === 0 && <p className="text-xs text-charcoal-500 py-8 text-center">No orders match.</p>}

      <div className="divide-y divide-ivory-200">
        {data?.orders.map((order) => {
          const open = openId === order._id;
          return (
            <div key={order._id}>
              <div className="flex items-center gap-2 sm:gap-3">
                <button
                  onClick={() => toggleExpand(order._id)}
                  aria-expanded={open}
                  className="flex-1 min-w-0 flex flex-wrap md:flex-nowrap items-center gap-x-2.5 md:gap-x-3 gap-y-1.5 py-3 text-left hover:bg-ivory-50/60 px-1 rounded-lg transition-colors"
                >
                  <span className="order-1 shrink-0">
                    {open ? <ChevronDown className="w-4 h-4 text-charcoal-400" /> : <ChevronRight className="w-4 h-4 text-charcoal-400" />}
                  </span>
                  <span className="order-2 font-mono text-xs font-bold text-charcoal-900 md:w-36 shrink-0">#{order.orderNumber}</span>
                  <span className="order-3 md:order-7 ml-auto md:ml-0 text-xs font-semibold text-charcoal-900 md:w-20 md:text-right shrink-0">{formatINR(order.total)}</span>
                  <span className="order-3 basis-full h-0 md:hidden" aria-hidden="true" />
                  <span className="order-4 md:order-3 text-[11px] md:text-xs text-charcoal-600 pl-6 md:pl-0 flex-1 min-w-0 truncate">{order.customerName}</span>
                  <span className="hidden md:block md:order-4 text-[11px] text-charcoal-400 md:w-40 shrink-0">{when(order.createdAt)}</span>
                  {order.fulfillmentLocationCode && (
                    <Badge variant="outline" className="hidden sm:inline-flex order-5 font-mono text-[10px] shrink-0">
                      {order.fulfillmentLocationCode}
                    </Badge>
                  )}
                  <Badge variant="sand" className="order-6 text-[10px] px-2 py-0.5 md:px-2.5 shrink-0">{label(order.orderStatus)}</Badge>
                  {needsRefund(order) && (
                    <Badge variant="outline" className="order-7 md:order-8 text-[10px] px-2 py-0.5 shrink-0">Refund due</Badge>
                  )}
                </button>
                <div className="shrink-0 pl-1">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(confirmDeleteId === order._id ? null : order._id)}
                    disabled={isReadOnly || !allowDelete}
                    className={`p-2 rounded-lg transition-colors disabled:opacity-40 ${
                      confirmDeleteId === order._id
                        ? 'bg-red-50 text-red-700'
                        : 'hover:bg-red-50 text-charcoal-400 hover:text-red-700'
                    }`}
                    title={allowDelete ? 'Delete order' : 'Owner role required to delete orders'}
                    aria-label="Delete order"
                    aria-expanded={confirmDeleteId === order._id}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {confirmDeleteId === order._id && (
                <div
                  role="alert"
                  className="mb-3 mx-1 px-3 py-2.5 bg-red-50 border border-red-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-red-900"
                >
                  <span className="font-medium">
                    Delete order <span className="font-mono font-bold">#{order.orderNumber}</span>?
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void removeOrder(order)}
                      disabled={deletingId === order._id}
                      className="px-3 py-1 rounded-full bg-red-700 text-white font-semibold hover:bg-red-800 disabled:opacity-50 transition-colors"
                    >
                      {deletingId === order._id ? 'Deleting…' : 'Confirm'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-3 py-1 rounded-full border border-red-200 bg-white text-charcoal-700 font-medium hover:bg-ivory-100 transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {open && (() => {
                const extra = detailCache[order._id];
                const fullOrder = extra?.order || order;
                const paymentLogs = extra?.payments || [];
                const orderReturns = extra?.returns || [];
                const canCancel = !['cancelled', 'delivered', 'returned'].includes(fullOrder.orderStatus);
                return (
                <div className="pb-5 pl-3 sm:pl-8 pr-1 sm:pr-2 grid grid-cols-1 lg:grid-cols-3 gap-6 text-xs">
                  <div className="space-y-2">
                    <h4 className="uppercase tracking-widest text-[10px] font-bold text-charcoal-700">Items</h4>
                    {fullOrder.items.map((item: any) => (
                      <div key={item.sku} className="flex items-center gap-2">
                        <img decoding="async" loading="lazy" src={item.image} alt="" className="w-9 h-9 object-cover rounded-xs border border-ivory-300" />
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-charcoal-900 truncate">{item.name}</p>
                          <p className="text-[11px] text-charcoal-500">{item.size} • {item.color} × {item.quantity}</p>
                          {item.allocations && item.allocations.length > 0 && (
                            <p className="text-[10px] font-mono text-[#3B664A] mt-0.5">
                              Hub: {item.allocations.map((a: any) => `${a.locationCode} × ${a.quantity}`).join(', ')}
                            </p>
                          )}
                        </div>
                        <span>{formatINR(item.lineTotal)}</span>
                      </div>
                    ))}
                    <dl className="pt-2 border-t border-ivory-200 space-y-1">
                      <div className="flex justify-between"><dt className="text-charcoal-500">Subtotal</dt><dd>{formatINR(fullOrder.subtotal)}</dd></div>
                      {fullOrder.discount > 0 && <div className="flex justify-between text-emerald-700"><dt>Coupon {fullOrder.couponCode}</dt><dd>−{formatINR(fullOrder.discount)}</dd></div>}
                      <div className="flex justify-between"><dt className="text-charcoal-500">Shipping</dt><dd>{fullOrder.shippingFee > 0 ? formatINR(fullOrder.shippingFee) : 'Free'}</dd></div>
                      <div className="flex justify-between font-semibold"><dt>Total</dt><dd>{formatINR(fullOrder.total)}</dd></div>
                    </dl>
                  </div>

                  <div className="space-y-2">
                    <h4 className="uppercase tracking-widest text-[10px] font-bold text-charcoal-700">Customer & payment</h4>
                    <p className="text-charcoal-700 leading-relaxed">
                      {fullOrder.customerName}<br />{fullOrder.customerEmail}<br />{fullOrder.customerPhone}
                    </p>
                    <p className="text-charcoal-600 leading-relaxed">
                      {fullOrder.shippingAddress.addressLine}, {fullOrder.shippingAddress.city}, {fullOrder.shippingAddress.state} {fullOrder.shippingAddress.pincode}
                    </p>
                    <p className="text-charcoal-600">
                      Payment: <strong className="capitalize">{fullOrder.paymentStatus}</strong>
                      {fullOrder.paymentDetails?.gatewayPaymentId && <span className="font-mono text-[10px] text-charcoal-400"> {fullOrder.paymentDetails.gatewayPaymentId}</span>}
                    </p>
                    <p className="text-charcoal-500 text-[11px]">
                      Fulfillment source:{' '}
                      {fullOrder.fulfillmentLocationName
                        ? `${fullOrder.fulfillmentLocationName}${fullOrder.fulfillmentLocationCode && fullOrder.fulfillmentLocationCode !== 'SPLIT' ? ` (${fullOrder.fulfillmentLocationCode})` : ''}`
                        : fullOrder.fulfillmentLocationCode || 'LOC-AGR-WH (Agra Warehouse)'}
                    </p>
                    {(fullOrder.refundedAmount || 0) > 0 && <p className="text-emerald-700 font-medium">Refunded {formatINR(fullOrder.refundedAmount)}</p>}
                    {fullOrder.trackingNumber && <p className="text-charcoal-600">Tracking: <span className="font-mono">{fullOrder.trackingNumber}</span></p>}

                    {paymentLogs.length > 0 && (
                      <div className="pt-1 space-y-1">
                        <p className="text-[10px] uppercase tracking-wider font-semibold text-charcoal-500">Payment ledger</p>
                        {paymentLogs.map((p: any) => (
                          <p key={p._id} className="text-[11px] text-charcoal-600">
                            {p.provider} · {p.status} · {formatINR(p.amount)} ({when(p.createdAt)})
                          </p>
                        ))}
                      </div>
                    )}

                    {orderReturns.length > 0 && (
                      <div className="pt-1 space-y-1">
                        <p className="text-[10px] uppercase tracking-wider font-semibold text-charcoal-500">Linked returns</p>
                        {orderReturns.map((r: any) => (
                          <p key={r._id} className="text-[11px] text-charcoal-700 font-mono">
                            {r.returnNumber} — {String(r.status).replace(/_/g, ' ')}
                          </p>
                        ))}
                      </div>
                    )}

                    {!extra && (
                      <div className="pt-1">
                        <button
                          type="button"
                          disabled={loadingDetailId === fullOrder._id}
                          onClick={() => void fetchOrderDetail(fullOrder._id)}
                          className="text-[11px] font-medium text-[#3B664A] underline hover:text-[#224B31] disabled:opacity-50"
                        >
                          {loadingDetailId === fullOrder._id ? 'Loading ledger…' : 'Load payment & returns ledger'}
                        </button>
                      </div>
                    )}

                    {canCancel && !isReadOnly && (
                      <div className="pt-2">
                        {confirmCancelOrderId === fullOrder._id ? (
                          <div className="p-2.5 bg-red-50 border border-red-200 rounded-xs space-y-2">
                            <p className="text-red-900 font-medium">Cancel order #{fullOrder.orderNumber} and restock items?</p>
                            <input
                              type="text"
                              aria-label="Order cancellation reason"
                              value={cancelOrderReason}
                              onChange={(e) => setCancelOrderReason(e.target.value)}
                              placeholder="Reason for cancellation..."
                              className="w-full bg-white border border-red-200 px-2 py-1 text-xs rounded-xs"
                            />
                            <div className="flex gap-2">
                              <Button size="sm" isLoading={cancellingId === fullOrder._id} onClick={() => void cancelOrder(fullOrder)}>
                                Confirm cancel
                              </Button>
                              <Button size="sm" variant="outline" disabled={cancellingId === fullOrder._id} onClick={() => setConfirmCancelOrderId(null)}>
                                Keep
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <Button size="sm" variant="outline" onClick={() => setConfirmCancelOrderId(fullOrder._id)}>
                            Cancel order
                          </Button>
                        )}
                      </div>
                    )}

                    {needsRefund(fullOrder) && (
                      <div className="p-3 bg-amber-50 border border-amber-300 rounded-xs space-y-2">
                        <p className="text-amber-900">This order was cancelled and its stock returned, but the refund has not gone through.</p>
                        <Button size="sm" variant="primary" isLoading={refundingId === fullOrder._id} disabled={isReadOnly} onClick={() => refund(fullOrder)}>
                          Retry refund of {formatINR(fullOrder.total - (fullOrder.refundedAmount || 0))}
                        </Button>
                        {isReadOnly && <p className="text-[11px] text-amber-800">The read-only demo cannot issue refunds.</p>}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <h4 className="uppercase tracking-widest text-[10px] font-bold text-charcoal-700">History</h4>
                    <ol className="space-y-2">
                      {[...(fullOrder.statusHistory || [])].reverse().map((h: any, i: number) => (
                        <li key={i}>
                          <p className="font-semibold text-charcoal-800 capitalize">{String(h.status).replace(/_/g, ' ')}</p>
                          {h.note && <p className="text-charcoal-500">{h.note}</p>}
                          <p className="text-[10px] text-charcoal-400">{when(h.timestamp)}</p>
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>
                );
              })()}
            </div>
          );
        })}
      </div>

      {data && data.totalPages > 1 && (
        <div className="flex items-center justify-between pt-2 text-xs">
          <span className="text-charcoal-500">Page {data.totalPages ? page : 1} of {data.totalPages}</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
            <Button variant="outline" size="sm" disabled={page >= data.totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        </div>
      )}
    </div>
  );
};
