import React, { useMemo, useState } from 'react';
import { CheckCircle2, RotateCcw } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { adminService } from '@/services/adminService';
import { CARD_CLASS, INPUT_CLASS, formatISTDateTime, statusBadgeVariant } from './adminUtils';

interface Props {
  token: string;
  isReadOnly: boolean;
  returnsList: any[];
  setReturnsList: React.Dispatch<React.SetStateAction<any[]>>;
  onRefreshAll: () => Promise<void>;
  onMessage: (message: string, ms?: number) => void;
}

const returnActions = (ret: any) => {
  const actions: { status: string; label: string; variant: 'primary' | 'secondary' | 'outline'; confirmRequired?: boolean }[] = [];
  if (ret.status === 'requested') actions.push({ status: 'approved', label: 'Approve', variant: 'secondary' });
  if (ret.status === 'approved') actions.push({ status: 'pickup_scheduled', label: 'Schedule Pickup', variant: 'secondary' });
  if (ret.status === 'pickup_scheduled') actions.push({ status: 'inspected', label: 'Mark Inspected', variant: 'secondary' });
  if (ret.status === 'inspected') {
    actions.push(
      ret.type === 'exchange'
        ? { status: 'replacement_dispatched', label: 'Dispatch Replacement', variant: 'primary', confirmRequired: true }
        : { status: 'refund_processed', label: 'Process Refund', variant: 'primary', confirmRequired: true }
    );
  }
  if (['requested', 'approved', 'pickup_scheduled', 'inspected'].includes(ret.status)) {
    actions.push({ status: 'rejected', label: 'Reject', variant: 'outline', confirmRequired: true });
  }
  return actions;
};

const RETURN_FILTERS = [
  'all',
  'requested',
  'approved',
  'pickup_scheduled',
  'inspected',
  'refund_processed',
  'replacement_dispatched',
  'rejected',
] as const;

export const ReturnsPanel: React.FC<Props> = ({
  token,
  isReadOnly,
  returnsList,
  setReturnsList,
  onRefreshAll,
  onMessage,
}) => {
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [confirmTarget, setConfirmTarget] = useState<{ returnId: string; status: string; label: string } | null>(null);
  const [adminNote, setAdminNote] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filteredReturns = useMemo(
    () =>
      statusFilter === 'all'
        ? returnsList
        : returnsList.filter((r) => r.status === statusFilter),
    [returnsList, statusFilter]
  );

  const executeTransition = async (returnId: string, nextStatus: string, customNote?: string) => {
    setBusyId(returnId);
    try {
      const res = await adminService.updateReturnStatus(
        returnId,
        nextStatus,
        customNote || 'Processed by Footzi Fulfillment Operations',
        undefined,
        token
      );
      setReturnsList((prev) =>
        prev.map((r) => (r._id === returnId ? { ...r, ...res.returnRequest, user: r.user, order: r.order } : r))
      );
      setConfirmTarget(null);
      setAdminNote('');
      onMessage(`Return Request #${returnId.slice(-6)} updated to ${nextStatus.toUpperCase()}`);
      if (['refund_processed', 'replacement_dispatched', 'inspected'].includes(nextStatus)) {
        void onRefreshAll();
      }
    } catch (err: any) {
      onMessage(err.message || 'Could not update the return request');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className={`${CARD_CLASS} space-y-6`}>
      <div>
        <h3 className="text-lg font-semibold text-[#181A18] flex items-center gap-2">
          <RotateCcw className="w-5 h-5 text-[#3B664A]" aria-hidden="true" />
          Customer Size Exchanges & Returns Center
        </h3>
        <p className="text-xs text-charcoal-500 mt-1">
          Review patron exchange requests, schedule Delhivery reverse pickups, inspect returned footwear, and dispatch replacements or refunds.
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Return status filter">
        {RETURN_FILTERS.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={statusFilter === s}
            onClick={() => setStatusFilter(s)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium capitalize transition-colors ${
              statusFilter === s ? 'bg-[#111311] text-white' : 'bg-[#F4F6F3] text-[#454A44] hover:bg-[#E7EBE5]'
            }`}
          >
            {s === 'all' ? `All (${returnsList.length})` : s.replace(/_/g, ' ')}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <caption className="sr-only">Customer returns and exchanges</caption>
          <thead>
            <tr className="border-b border-ivory-300 text-charcoal-500 uppercase tracking-wider text-[10px]">
              <th scope="col" className="p-3">Return Ref</th>
              <th scope="col" className="p-3">Customer</th>
              <th scope="col" className="p-3">Silhouette & Requested Swap</th>
              <th scope="col" className="p-3">Reason</th>
              <th scope="col" className="p-3">Status</th>
              <th scope="col" className="p-3">Reverse Courier</th>
              <th scope="col" className="p-3 text-right">Fulfillment Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ivory-200 text-charcoal-800">
            {filteredReturns.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-charcoal-500">
                  No matching size exchange or return requests.
                </td>
              </tr>
            ) : (
              filteredReturns.map((ret) => {
                const isConfirming = confirmTarget?.returnId === ret._id;
                return (
                  <tr key={ret._id} className="hover:bg-ivory-50/50">
                    <th scope="row" className="p-3 font-mono font-medium text-left">
                      {ret.returnNumber}
                      <span className="block font-sans text-[10px] font-normal text-charcoal-500">
                        {formatISTDateTime(ret.createdAt)}
                      </span>
                    </th>
                    <td className="p-3">
                      <p className="font-semibold text-charcoal-900">{ret.user?.name || 'Footzi Patron'}</p>
                      <p className="text-[10px] text-charcoal-500">{ret.user?.email || 'patron@footzi.in'}</p>
                    </td>
                    <td className="p-3">
                      {ret.items?.map((it: any, i: number) => (
                        <div key={i}>
                          <p className="font-medium text-charcoal-900">{it.productName}</p>
                          <p className="text-[10px] text-charcoal-600">
                            Current: {it.size} →{' '}
                            <strong className="text-sand-700">
                              {ret.type === 'refund' ? 'Return for Refund' : `Swap to: ${it.replacementSize || 'N/A'}`}
                            </strong>
                          </p>
                        </div>
                      ))}
                    </td>
                    <td className="p-3 text-[11px] text-charcoal-600">{ret.items?.[0]?.reason || 'Fit issue'}</td>
                    <td className="p-3">
                      <Badge variant={statusBadgeVariant(ret.status)}>
                        {String(ret.status).replace(/_/g, ' ')}
                      </Badge>
                    </td>
                    <td className="p-3 font-mono text-[11px]">
                      {ret.pickupTrackingNumber || 'Pending'}
                    </td>
                    <td className="p-3 text-right whitespace-nowrap">
                      {confirmTarget && isConfirming ? (
                        <div className="inline-flex flex-col items-end gap-1.5 text-left max-w-xs ml-auto bg-[#FAFBFA] border border-[#DFE3DC] rounded-xl p-2.5">
                          <span className="text-[11px] font-semibold text-[#111311]">
                            Confirm {confirmTarget.label} for {ret.returnNumber}?
                          </span>
                          <input
                            type="text"
                            aria-label="Admin resolution note"
                            value={adminNote}
                            onChange={(e) => setAdminNote(e.target.value)}
                            placeholder="Optional note..."
                            className={INPUT_CLASS}
                          />
                          <div className="flex gap-1.5">
                            <Button
                              size="sm"
                              disabled={busyId === ret._id || isReadOnly}
                              onClick={() => void executeTransition(ret._id, confirmTarget.status, adminNote.trim() || undefined)}
                              className={confirmTarget.status === 'rejected' ? 'bg-red-700 text-white' : ''}
                            >
                              Confirm
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyId === ret._id}
                              onClick={() => {
                                setConfirmTarget(null);
                                setAdminNote('');
                              }}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="inline-flex flex-wrap justify-end gap-1.5 items-center">
                          {returnActions(ret).map((action) => (
                            <Button
                              key={action.status}
                              variant={action.variant}
                              size="sm"
                              disabled={isReadOnly || busyId === ret._id}
                              onClick={() => {
                                if (action.confirmRequired) {
                                  setConfirmTarget({
                                    returnId: ret._id,
                                    status: action.status,
                                    label: action.label,
                                  });
                                } else {
                                  void executeTransition(ret._id, action.status);
                                }
                              }}
                            >
                              {action.label}
                            </Button>
                          ))}
                          {ret.status === 'refund_processed' && (
                            <span className="text-[11px] text-emerald-700 font-semibold inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Refund processed
                            </span>
                          )}
                          {ret.status === 'rejected' && (
                            <span className="text-[11px] text-charcoal-500 font-semibold">Rejected</span>
                          )}
                          {ret.status === 'replacement_dispatched' && (
                            <span className="text-[11px] text-emerald-700 font-semibold inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Dispatched
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
