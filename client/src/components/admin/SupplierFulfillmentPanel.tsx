import React, { useState } from 'react';
import { Truck } from 'lucide-react';
import { formatINR } from '@/lib/utils';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { adminService } from '@/services/adminService';
import { CARD_CLASS, statusBadgeVariant } from './adminUtils';

interface Props {
  token: string;
  isReadOnly: boolean;
  supplierOrders: any[];
  setSupplierOrders: React.Dispatch<React.SetStateAction<any[]>>;
  onRefreshAll: () => Promise<void>;
  onOpenPurchaseOrders?: () => void;
  onMessage: (message: string, ms?: number) => void;
}

export const SupplierFulfillmentPanel: React.FC<Props> = ({
  token,
  isReadOnly,
  supplierOrders,
  setSupplierOrders,
  onRefreshAll,
  onOpenPurchaseOrders,
  onMessage,
}) => {
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleTransition = async (orderId: string, nextStatus: string) => {
    setBusyId(orderId);
    try {
      await adminService.fulfillSupplierOrder(orderId, nextStatus, undefined, token);
      setConfirmCancelId(null);
      setSupplierOrders((prev) => prev.map((o) => (o._id === orderId ? { ...o, status: nextStatus } : o)));
      onMessage(
        nextStatus === 'cancelled'
          ? 'Supplier order cancelled. The customer was refunded and the stock returned.'
          : `Supplier Order transitioned to ${nextStatus.toUpperCase()}`,
        4500
      );
      if (nextStatus === 'cancelled') void onRefreshAll();
    } catch (err: any) {
      onMessage(err.message || 'Could not update the supplier order');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className={`${CARD_CLASS} space-y-6`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-[#181A18] flex items-center gap-2">
            <Truck className="w-5 h-5 text-[#3B664A]" aria-hidden="true" />
            Agra Artisan Dropship Fulfillment Pipeline
          </h3>
          <p className="text-xs text-charcoal-500 mt-1">
            Per-customer fulfillment jobs dispatched after payment: Customer purchase → SUP-AGR-01 → Lasting → Delhivery dispatch → Delivery.
          </p>
        </div>
        {onOpenPurchaseOrders && (
          <Button size="sm" variant="outline" onClick={onOpenPurchaseOrders} className="rounded-xl">
            Bulk Factory Purchase Orders →
          </Button>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <caption className="sr-only">Per-customer Agra dropship fulfillment orders</caption>
          <thead>
            <tr className="border-b border-ivory-300 text-charcoal-500 uppercase tracking-wider text-[10px]">
              <th scope="col" className="p-3">Customer Order</th>
              <th scope="col" className="p-3">Supplier Ref</th>
              <th scope="col" className="p-3">Silhouette / Size</th>
              <th scope="col" className="p-3">Wholesale Cost (55%)</th>
              <th scope="col" className="p-3">Workflow State</th>
              <th scope="col" className="p-3">Courier Logistics</th>
              <th scope="col" className="p-3 text-right">Workflow Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ivory-200 text-charcoal-800">
            {supplierOrders.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-charcoal-500">
                  No dropship supplier orders queued yet. Complete an order through Checkout to dispatch a job to Agra Guild `SUP-AGR-01`.
                </td>
              </tr>
            ) : (
              supplierOrders.map((sOrder) => (
                <tr key={sOrder._id} className="hover:bg-ivory-50/50">
                  <th scope="row" className="p-3 font-mono font-medium text-left">
                    {sOrder.customerOrderNumber}
                  </th>
                  <td className="p-3 font-mono text-sand-700">{sOrder.supplierOrderNumber}</td>
                  <td className="p-3">
                    {sOrder.items?.map((it: any, i: number) => (
                      <div key={i} className="mb-0.5">
                        <p className="font-medium">{it.name}</p>
                        <p className="text-[10px] text-charcoal-500">
                          {it.size} • {it.color}
                        </p>
                      </div>
                    ))}
                  </td>
                  <td className="p-3 font-semibold text-charcoal-900">
                    {formatINR(sOrder.totalWholesaleCost)}
                  </td>
                  <td className="p-3">
                    <Badge variant={statusBadgeVariant(sOrder.status)}>{sOrder.status}</Badge>
                  </td>
                  <td className="p-3">
                    <p className="font-mono text-xs text-charcoal-900">{sOrder.trackingNumber || 'Pending'}</p>
                    <p className="text-[10px] text-charcoal-500">{sOrder.carrier}</p>
                  </td>
                  <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                    {sOrder.status === 'accepted' && (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={isReadOnly || busyId === sOrder._id}
                        onClick={() => void handleTransition(sOrder._id, 'processing')}
                      >
                        Start Lasting
                      </Button>
                    )}
                    {sOrder.status === 'processing' && (
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={isReadOnly || busyId === sOrder._id}
                        onClick={() => void handleTransition(sOrder._id, 'shipped')}
                      >
                        Mark Shipped
                      </Button>
                    )}
                    {sOrder.status === 'shipped' && (
                      <Button
                        variant="sand"
                        size="sm"
                        disabled={isReadOnly || busyId === sOrder._id}
                        onClick={() => void handleTransition(sOrder._id, 'delivered')}
                      >
                        Confirm Delivered
                      </Button>
                    )}
                    {['accepted', 'processing'].includes(sOrder.status) &&
                      (confirmCancelId === sOrder._id ? (
                        <span className="inline-flex items-center gap-1.5 text-[11px] text-red-700">
                          Refund the customer and cancel?
                          <button
                            type="button"
                            disabled={isReadOnly || busyId === sOrder._id}
                            onClick={() => void handleTransition(sOrder._id, 'cancelled')}
                            className="font-semibold underline"
                          >
                            Yes, cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmCancelId(null)}
                            className="text-charcoal-600 underline"
                          >
                            Keep
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={isReadOnly || busyId === sOrder._id}
                          onClick={() => setConfirmCancelId(sOrder._id)}
                          className="text-[11px] text-charcoal-500 hover:text-red-700 underline ml-1 disabled:opacity-40"
                        >
                          Cancel &amp; Refund
                        </button>
                      ))}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
