import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Building2,
  CheckCircle2,
  MapPin,
  Plus,
  Search,
  Send,
  Truck,
  X,
} from 'lucide-react';
import { adminService } from '@/services/adminService';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useDialogA11y } from '@/hooks/useDialogA11y';
import { queryClient } from '@/lib/queryClient';
import {
  CARD_CLASS,
  INPUT_CLASS,
  formatISTDate,
  formatISTDateTime,
  makeIdempotencyKey,
  statusBadgeVariant,
} from './adminUtils';

interface Props {
  token: string;
  isReadOnly: boolean;
  canManageLocations?: boolean;
  onMessage: (message: string) => void;
}

const TRANSFER_STATUSES = [
  'all',
  'draft',
  'approved',
  'dispatched',
  'partially_received',
  'received',
  'cancelled',
] as const;

const statusLabel = (s: string) =>
  s === 'all' ? 'All' : s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

const emptyLocationForm = {
  code: '',
  name: '',
  type: 'outlet' as 'warehouse' | 'outlet',
  address: '',
  city: '',
  state: '',
  pincode: '',
  fulfillsOnlineOrders: false,
  isDemo: false,
  isActive: true,
  notes: '',
};

export const LocationsTransfersPanel: React.FC<Props> = ({
  token,
  isReadOnly,
  canManageLocations,
  onMessage,
}) => {
  const allowLocationWrites = canManageLocations ?? !isReadOnly;
  const [subTab, setSubTab] = useState<'transfers' | 'locations'>('transfers');

  // Locations state
  const [locations, setLocations] = useState<any[]>([]);
  const [locLoading, setLocLoading] = useState(true);
  const [locError, setLocError] = useState<string | null>(null);
  const [locModalOpen, setLocModalOpen] = useState(false);
  const [editingLoc, setEditingLoc] = useState<any | null>(null);
  const [locForm, setLocForm] = useState(emptyLocationForm);
  const [locFormError, setLocFormError] = useState<string | null>(null);
  const [locSaving, setLocSaving] = useState(false);

  // Transfers list state
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [transfersData, setTransfersData] = useState<{
    transfers: any[];
    total: number;
    page: number;
    totalPages: number;
  } | null>(null);
  const [trLoading, setTrLoading] = useState(true);
  const [trError, setTrError] = useState<string | null>(null);

  // Create Transfer Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [fromLocationId, setFromLocationId] = useState('');
  const [toLocationId, setToLocationId] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [transferNotes, setTransferNotes] = useState('');
  const [sourceBalances, setSourceBalances] = useState<any[]>([]);
  const [skuSearch, setSkuSearch] = useState('');
  const [draftLines, setDraftLines] = useState<
    { sku: string; productName: string; color: string; size: string; available: number; requestedQty: string }[]
  >([]);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createSaving, setCreateSaving] = useState(false);

  // Detail & Receive Modal
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<any | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [confirmStep, setConfirmStep] = useState<null | 'approve' | 'dispatch' | 'cancel'>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Receive form
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [receiveNotes, setReceiveNotes] = useState('');
  const [receiveInputs, setReceiveInputs] = useState<
    Record<string, { receivedQty: string; damagedQty: string; missingQty: string; discrepancyNote: string }>
  >({});
  const [receiveError, setReceiveError] = useState<string | null>(null);
  const [receiveConfirming, setReceiveConfirming] = useState(false);

  const locDialogRef = useDialogA11y<HTMLDivElement>(locModalOpen, () => !locSaving && setLocModalOpen(false));
  const createDialogRef = useDialogA11y<HTMLDivElement>(createOpen, () => !createSaving && setCreateOpen(false));
  const detailDialogRef = useDialogA11y<HTMLDivElement>(Boolean(selectedId), () => {
    if (!actionBusy) {
      setSelectedId(null);
      setDetail(null);
    }
  });

  const loadLocations = useCallback(async () => {
    setLocLoading(true);
    setLocError(null);
    try {
      const res = await adminService.getLocations(token, true);
      setLocations(res.locations || []);
    } catch (err: any) {
      setLocError(err.message || 'Could not load stock locations');
    } finally {
      setLocLoading(false);
    }
  }, [token]);

  const loadTransfers = useCallback(async () => {
    setTrLoading(true);
    setTrError(null);
    try {
      const res = await adminService.getStockTransfers(
        { status: statusFilter, search: submittedSearch || undefined, page },
        token
      );
      setTransfersData(res);
    } catch (err: any) {
      setTrError(err.message || 'Could not load stock transfers');
    } finally {
      setTrLoading(false);
    }
  }, [page, statusFilter, submittedSearch, token]);

  useEffect(() => {
    void loadLocations();
  }, [loadLocations]);

  useEffect(() => {
    void loadTransfers();
  }, [loadTransfers]);

  // Load inventory balances for selected source location when creating a transfer
  useEffect(() => {
    if (!createOpen || !fromLocationId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await adminService.getPaginatedInventory({ locationId: fromLocationId, limit: 100 }, token);
        if (!cancelled) setSourceBalances(res.items || []);
      } catch {
        if (!cancelled) setSourceBalances([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [createOpen, fromLocationId, token]);

  const activeLocations = useMemo(() => locations.filter((l) => l.isActive), [locations]);

  const openNewLocationModal = () => {
    setEditingLoc(null);
    setLocForm(emptyLocationForm);
    setLocFormError(null);
    setLocModalOpen(true);
  };

  const openEditLocationModal = (loc: any) => {
    setEditingLoc(loc);
    setLocForm({
      code: loc.code || '',
      name: loc.name || '',
      type: loc.type || 'outlet',
      address: loc.address || '',
      city: loc.city || '',
      state: loc.state || '',
      pincode: loc.pincode || '',
      fulfillsOnlineOrders: Boolean(loc.fulfillsOnlineOrders),
      isDemo: Boolean(loc.isDemo),
      isActive: loc.isActive !== false,
      notes: loc.notes || '',
    });
    setLocFormError(null);
    setLocModalOpen(true);
  };

  const handleSaveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocFormError(null);
    if (!editingLoc && !/^[A-Z0-9_-]{3,24}$/.test(locForm.code.trim().toUpperCase())) {
      setLocFormError('Location code must be 3-24 uppercase letters, numbers, dashes or underscores.');
      return;
    }
    if (!/^[0-9]{6}$/.test(locForm.pincode.trim())) {
      setLocFormError('Enter a valid 6-digit Indian PIN code.');
      return;
    }
    setLocSaving(true);
    try {
      const payload = editingLoc
        ? {
            name: locForm.name.trim(),
            address: locForm.address.trim(),
            city: locForm.city.trim(),
            state: locForm.state.trim(),
            pincode: locForm.pincode.trim(),
            fulfillsOnlineOrders: locForm.fulfillsOnlineOrders,
            isActive: locForm.isActive,
            notes: locForm.notes.trim(),
          }
        : {
            code: locForm.code.trim().toUpperCase(),
            name: locForm.name.trim(),
            type: locForm.type,
            address: locForm.address.trim(),
            city: locForm.city.trim(),
            state: locForm.state.trim(),
            pincode: locForm.pincode.trim(),
            fulfillsOnlineOrders: locForm.fulfillsOnlineOrders,
            isDemo: locForm.isDemo,
            notes: locForm.notes.trim() || undefined,
          };
      const res = editingLoc
        ? await adminService.updateLocation(editingLoc._id, payload, token)
        : await adminService.createLocation(payload, token);
      onMessage(res.message || 'Location saved.');
      setLocModalOpen(false);
      await loadLocations();
    } catch (err: any) {
      setLocFormError(err.message || 'Failed to save location');
    } finally {
      setLocSaving(false);
    }
  };

  const openCreateTransfer = () => {
    const defaultSrc = activeLocations.find((l) => l.isDefault)?._id || activeLocations[0]?._id || '';
    const defaultDest = activeLocations.find((l) => l._id !== defaultSrc)?._id || '';
    setFromLocationId(defaultSrc);
    setToLocationId(defaultDest);
    setTransferReason('');
    setTransferNotes('');
    setDraftLines([]);
    setSkuSearch('');
    setCreateError(null);
    setCreateOpen(true);
  };

  const availableSkuChoices = useMemo(() => {
    const q = skuSearch.trim().toLowerCase();
    const added = new Set(draftLines.map((l) => l.sku));
    return sourceBalances
      .filter((b) => !added.has(b.variantSku))
      .filter(
        (b) =>
          !q ||
          (b.variantSku || '').toLowerCase().includes(q) ||
          (b.productName || '').toLowerCase().includes(q) ||
          (b.color || '').toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [sourceBalances, skuSearch, draftLines]);

  const handleCreateTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (!fromLocationId || !toLocationId) {
      setCreateError('Select both source and destination locations.');
      return;
    }
    if (fromLocationId === toLocationId) {
      setCreateError('Source and destination locations must be different.');
      return;
    }
    if (transferReason.trim().length < 3) {
      setCreateError('Enter a transfer reason (at least 3 characters).');
      return;
    }
    if (draftLines.length === 0) {
      setCreateError('Add at least one SKU line to transfer.');
      return;
    }
    const lines: { sku: string; requestedQty: number }[] = [];
    for (const line of draftLines) {
      const qty = Number(line.requestedQty);
      if (!Number.isInteger(qty) || qty < 1) {
        setCreateError(`SKU ${line.sku}: Requested quantity must be a whole number >= 1.`);
        return;
      }
      lines.push({ sku: line.sku, requestedQty: qty });
    }

    setCreateSaving(true);
    try {
      const res = await adminService.createStockTransfer(
        {
          fromLocationId,
          toLocationId,
          reason: transferReason.trim(),
          notes: transferNotes.trim() || undefined,
          lines,
        },
        token
      );
      onMessage(res.message || 'Stock transfer draft created.');
      setCreateOpen(false);
      await loadTransfers();
      if (res.transfer?._id) await loadTransferDetail(res.transfer._id);
    } catch (err: any) {
      setCreateError(err.message || 'Failed to create stock transfer');
    } finally {
      setCreateSaving(false);
    }
  };

  const loadTransferDetail = async (id: string) => {
    setSelectedId(id);
    setDetailLoading(true);
    setDetailError(null);
    setConfirmStep(null);
    setCancelReason('');
    setReceiveOpen(false);
    setReceiveConfirming(false);
    setReceiveError(null);
    try {
      const res = await adminService.getStockTransfer(id, token);
      const t = res.transfer;
      setDetail(t);
      const init: Record<string, { receivedQty: string; damagedQty: string; missingQty: string; discrepancyNote: string }> = {};
      for (const l of t.lines || []) {
        const remaining = Math.max(
          0,
          (l.dispatchedQty || 0) - (l.receivedQty || 0) - (l.damagedQty || 0) - (l.missingQty || 0)
        );
        init[l.sku] = {
          receivedQty: String(remaining),
          damagedQty: '0',
          missingQty: '0',
          discrepancyNote: '',
        };
      }
      setReceiveInputs(init);
      setReceiveNotes('');
    } catch (err: any) {
      setDetailError(err.message || 'Failed to load stock transfer details');
    } finally {
      setDetailLoading(false);
    }
  };

  const runTransition = async (step: 'approve' | 'dispatch' | 'cancel') => {
    if (!detail) return;
    setActionBusy(true);
    setDetailError(null);
    try {
      let res: any;
      if (step === 'approve') {
        res = await adminService.approveStockTransfer(detail._id, token, makeIdempotencyKey('tr-app'));
      } else if (step === 'dispatch') {
        res = await adminService.dispatchStockTransfer(detail._id, token, makeIdempotencyKey('tr-dsp'));
      } else {
        res = await adminService.cancelStockTransfer(detail._id, cancelReason.trim() || undefined, token);
      }
      onMessage(res.message || 'Transfer updated.');
      await queryClient.invalidateQueries({ queryKey: ['products'] });
      await Promise.all([loadTransferDetail(detail._id), loadTransfers()]);
    } catch (err: any) {
      setDetailError(err.message || 'Transfer transition failed');
    } finally {
      setActionBusy(false);
    }
  };

  const validateReceiveLines = () => {
    setReceiveError(null);
    if (!detail) return null;
    const lines: {
      sku: string;
      receivedQty: number;
      damagedQty: number;
      missingQty: number;
      discrepancyNote?: string;
    }[] = [];

    for (const l of detail.lines || []) {
      const remaining = Math.max(
        0,
        (l.dispatchedQty || 0) - (l.receivedQty || 0) - (l.damagedQty || 0) - (l.missingQty || 0)
      );
      if (remaining === 0) continue;
      const inp = receiveInputs[l.sku];
      if (!inp) continue;
      const rec = Number(inp.receivedQty || '0');
      const dmg = Number(inp.damagedQty || '0');
      const mis = Number(inp.missingQty || '0');
      if (
        !Number.isInteger(rec) ||
        rec < 0 ||
        !Number.isInteger(dmg) ||
        dmg < 0 ||
        !Number.isInteger(mis) ||
        mis < 0
      ) {
        setReceiveError(`SKU ${l.sku}: Quantities must be non-negative whole numbers.`);
        return null;
      }
      if (rec + dmg + mis > remaining) {
        setReceiveError(
          `SKU ${l.sku}: Received (${rec}) + Damaged (${dmg}) + Missing (${mis}) exceeds remaining in-transit (${remaining}).`
        );
        return null;
      }
      if (rec + dmg + mis > 0) {
        lines.push({
          sku: l.sku,
          receivedQty: rec,
          damagedQty: dmg,
          missingQty: mis,
          discrepancyNote: inp.discrepancyNote.trim() || undefined,
        });
      }
    }
    if (lines.length === 0) {
      setReceiveError('Enter at least 1 unit across received/damaged/missing to reconcile.');
      return null;
    }
    return lines;
  };

  const handleConfirmReceiveTransfer = async () => {
    if (!detail) return;
    const lines = validateReceiveLines();
    if (!lines) {
      setReceiveConfirming(false);
      return;
    }
    setActionBusy(true);
    setReceiveError(null);
    try {
      const res = await adminService.receiveStockTransfer(
        detail._id,
        {
          notes: receiveNotes.trim() || undefined,
          idempotencyKey: makeIdempotencyKey('tr-rcv'),
          lines,
        },
        token
      );
      onMessage(res.message || 'Transfer receipt recorded.');
      setReceiveOpen(false);
      setReceiveConfirming(false);
      await queryClient.invalidateQueries({ queryKey: ['products'] });
      await Promise.all([loadTransferDetail(detail._id), loadTransfers()]);
    } catch (err: any) {
      setReceiveError(err.message || 'Failed to receive transfer');
      setReceiveConfirming(false);
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Locations and transfers sections" className="inline-flex rounded-full bg-white p-1 border border-[#E5E8E3]">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'transfers'}
            onClick={() => setSubTab('transfers')}
            className={`px-4 py-1.5 rounded-full text-xs font-medium transition-colors flex items-center gap-1.5 ${
              subTab === 'transfers' ? 'bg-[#111311] text-white' : 'text-[#454A44] hover:text-[#111311]'
            }`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Stock Transfers ({transfersData?.total ?? 0})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'locations'}
            onClick={() => setSubTab('locations')}
            className={`px-4 py-1.5 rounded-full text-xs font-medium transition-colors flex items-center gap-1.5 ${
              subTab === 'locations' ? 'bg-[#111311] text-white' : 'text-[#454A44] hover:text-[#111311]'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
            Locations ({locations.length})
          </button>
        </div>

        {(allowLocationWrites || !isReadOnly) && (
          <div className="flex gap-2">
            {allowLocationWrites && (
              <Button
                size="sm"
                variant="outline"
                onClick={openNewLocationModal}
                className="rounded-xl bg-white"
              >
                <MapPin className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                Add Location
              </Button>
            )}
            {!isReadOnly && (
              <Button
                size="sm"
                disabled={activeLocations.length < 2}
                onClick={openCreateTransfer}
                title={activeLocations.length < 2 ? 'Add a second active warehouse or outlet to transfer stock' : undefined}
                className="rounded-xl bg-[#111311] text-white hover:bg-[#232723]"
              >
                <Plus className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                New Transfer
              </Button>
            )}
          </div>
        )}
      </div>

      {activeLocations.length < 2 && (
        <div className="rounded-2xl bg-[#F4F8F4] border border-[#3B664A]/25 px-4 py-3 text-xs text-[#24422E]">
          Single-location operation active ({activeLocations[0]?.name || 'Agra Central Atelier & Warehouse'}). No synthetic outlets are pre-seeded. Add a real retail outlet or regional warehouse in <strong>Locations</strong> whenever you are ready to run multi-location transfers.
        </div>
      )}

      {subTab === 'transfers' ? (
        <div className={CARD_CLASS}>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-[#F0F2EE]">
            <div>
              <h2 className="text-xl font-medium text-[#111311] tracking-tight">Stock Transfers</h2>
              <p className="text-xs text-[#6B726B] mt-0.5">
                Traceable inter-location movement: Approve reserves stock, Dispatch marks in-transit, Receive credits destination.
              </p>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setPage(1);
                setSubmittedSearch(search.trim());
              }}
              className="flex gap-2 w-full lg:w-72"
            >
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[#8A928A] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Search stock transfers"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="TR-#, location or SKU..."
                  className={`${INPUT_CLASS} pl-8`}
                />
              </div>
              <Button type="submit" size="sm" variant="outline" className="rounded-xl">
                Search
              </Button>
            </form>
          </div>

          <div className="flex flex-wrap gap-1.5 py-4" role="group" aria-label="Transfer status filter">
            {TRANSFER_STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setStatusFilter(s);
                  setPage(1);
                }}
                aria-pressed={statusFilter === s}
                className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                  statusFilter === s ? 'bg-[#111311] text-white' : 'bg-[#F4F6F3] text-[#454A44] hover:bg-[#E7EBE5]'
                }`}
              >
                {statusLabel(s)}
              </button>
            ))}
          </div>

          {trError && (
            <div role="alert" className="mb-4 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-900 flex justify-between items-center">
              <span>{trError}</span>
              <Button size="sm" variant="outline" onClick={() => void loadTransfers()}>Retry</Button>
            </div>
          )}

          {trLoading && !transfersData ? (
            <div className="py-10 text-center text-xs text-[#6B726B]">Loading stock transfers...</div>
          ) : !transfersData || transfersData.transfers.length === 0 ? (
            <div className="py-10 text-center border border-dashed border-[#DFE3DC] rounded-2xl text-xs text-[#6B726B]">
              No stock transfers match the current filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <caption className="sr-only">Inter-location stock transfers</caption>
                <thead>
                  <tr className="border-b border-[#E5E8E3] text-[#6B726B] uppercase text-[10px] tracking-wider">
                    <th scope="col" className="py-3 pr-3 font-medium">Transfer #</th>
                    <th scope="col" className="py-3 px-3 font-medium">Route</th>
                    <th scope="col" className="py-3 px-3 font-medium">Reason</th>
                    <th scope="col" className="py-3 px-3 font-medium text-right">Units (Rec/Req)</th>
                    <th scope="col" className="py-3 px-3 font-medium">Status</th>
                    <th scope="col" className="py-3 pl-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F2EE]">
                  {transfersData.transfers.map((tr) => (
                    <tr key={tr._id} className="hover:bg-[#FAFBFA]">
                      <th scope="row" className="py-3.5 pr-3 font-semibold text-[#111311]">
                        <span className="font-mono">{tr.transferNumber}</span>
                        <span className="block text-[11px] font-normal text-[#6B726B]">
                          {formatISTDate(tr.createdAt)}
                        </span>
                      </th>
                      <td className="py-3.5 px-3 text-[#181A18]">
                        <span className="font-medium">{tr.fromLocationSnapshot?.code}</span>
                        <span className="mx-1.5 text-[#8A928A]">→</span>
                        <span className="font-medium">{tr.toLocationSnapshot?.code}</span>
                        <span className="block text-[11px] text-[#6B726B]">
                          {tr.fromLocationSnapshot?.name} to {tr.toLocationSnapshot?.name}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-[#454A44] max-w-xs truncate">{tr.reason}</td>
                      <td className="py-3.5 px-3 text-right tabular-nums">
                        {tr.totalReceivedQty || 0} / {tr.totalRequestedQty}
                      </td>
                      <td className="py-3.5 px-3">
                        <Badge variant={statusBadgeVariant(tr.status)}>{statusLabel(tr.status)}</Badge>
                      </td>
                      <td className="py-3.5 pl-3 text-right">
                        <Button size="sm" variant="outline" className="rounded-xl text-xs" onClick={() => void loadTransferDetail(tr._id)}>
                          Manage
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {transfersData.totalPages > 1 && (
                <div className="flex items-center justify-between pt-4 mt-3 border-t border-[#F0F2EE] text-xs text-[#6B726B]">
                  <span>Page {transfersData.page} of {transfersData.totalPages}</span>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                      Previous
                    </Button>
                    <Button size="sm" variant="outline" disabled={page >= transfersData.totalPages} onClick={() => setPage((p) => p + 1)}>
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className={CARD_CLASS}>
          <div className="pb-4 border-b border-[#F0F2EE]">
            <h2 className="text-xl font-medium text-[#111311] tracking-tight">Stock Locations</h2>
            <p className="text-xs text-[#6B726B] mt-0.5">
              Warehouses and retail outlets tracked independently for SKU balances and online fulfillment eligibility.
            </p>
          </div>

          {locError && (
            <div role="alert" className="my-4 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-900">
              {locError}
            </div>
          )}

          {locLoading ? (
            <div className="py-10 text-center text-xs text-[#6B726B]">Loading locations...</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-5">
              {locations.map((loc) => (
                <div key={loc._id} className="rounded-2xl border border-[#E5E8E3] p-5 bg-[#FAFBFA] flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-white border border-[#DFE3DC]">
                        {loc.code}
                      </span>
                      <Badge variant={loc.type === 'warehouse' ? 'sand' : 'subtle'}>
                        {loc.type === 'warehouse' ? 'Warehouse' : 'Outlet'}
                      </Badge>
                      {loc.isDefault && <Badge variant="outline">Default Warehouse</Badge>}
                      {loc.isDemo && <Badge variant="outline">Demo Data</Badge>}
                      {!loc.isActive && <Badge variant="default">Inactive</Badge>}
                    </div>
                    <h3 className="text-sm font-semibold text-[#111311]">{loc.name}</h3>
                    <p className="text-xs text-[#454A44]">
                      {loc.address}, {loc.city}, {loc.state} — {loc.pincode}
                    </p>
                    <p className="text-[11px] text-[#6B726B]">
                      Online storefront fulfillment: <strong>{loc.fulfillsOnlineOrders ? 'Enabled' : 'Disabled'}</strong>
                    </p>
                    {loc.notes && <p className="text-[11px] text-[#6B726B]">{loc.notes}</p>}
                  </div>
                  {allowLocationWrites && (
                    <div className="flex justify-end pt-2 border-t border-[#E5E8E3]">
                      <Button size="sm" variant="outline" onClick={() => openEditLocationModal(loc)}>
                        Edit Location
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Location Add / Edit Modal */}
      {locModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div
            ref={locDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="loc-modal-title"
            className="bg-white rounded-[24px] max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#F0F2EE] pb-3">
              <h3 id="loc-modal-title" className="text-lg font-medium text-[#111311]">
                {editingLoc ? `Edit Location ${editingLoc.code}` : 'Add Stock Location'}
              </h3>
              <button type="button" aria-label="Close location modal" onClick={() => !locSaving && setLocModalOpen(false)} className="p-1.5 rounded-lg hover:bg-[#F4F6F3]">
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            {locFormError && (
              <div role="alert" className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-900">
                {locFormError}
              </div>
            )}
            <form onSubmit={handleSaveLocation} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="loc-code" className="block font-medium mb-1">Code *</label>
                  <input
                    id="loc-code"
                    value={locForm.code}
                    disabled={Boolean(editingLoc)}
                    onChange={(e) => setLocForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                    placeholder="e.g. LOC-DEL-01"
                    className={INPUT_CLASS}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="loc-type" className="block font-medium mb-1">Type *</label>
                  <select
                    id="loc-type"
                    value={locForm.type}
                    disabled={Boolean(editingLoc)}
                    onChange={(e) => setLocForm((f) => ({ ...f, type: e.target.value as 'warehouse' | 'outlet' }))}
                    className={INPUT_CLASS}
                  >
                    <option value="outlet">Retail Outlet</option>
                    <option value="warehouse">Warehouse</option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="loc-name" className="block font-medium mb-1">Name *</label>
                <input
                  id="loc-name"
                  value={locForm.name}
                  onChange={(e) => setLocForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Khan Market Flagship Outlet"
                  className={INPUT_CLASS}
                  required
                />
              </div>
              <div>
                <label htmlFor="loc-address" className="block font-medium mb-1">Street Address *</label>
                <input
                  id="loc-address"
                  value={locForm.address}
                  onChange={(e) => setLocForm((f) => ({ ...f, address: e.target.value }))}
                  className={INPUT_CLASS}
                  required
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label htmlFor="loc-city" className="block font-medium mb-1">City *</label>
                  <input id="loc-city" value={locForm.city} onChange={(e) => setLocForm((f) => ({ ...f, city: e.target.value }))} className={INPUT_CLASS} required />
                </div>
                <div>
                  <label htmlFor="loc-state" className="block font-medium mb-1">State *</label>
                  <input id="loc-state" value={locForm.state} onChange={(e) => setLocForm((f) => ({ ...f, state: e.target.value }))} className={INPUT_CLASS} required />
                </div>
                <div>
                  <label htmlFor="loc-pin" className="block font-medium mb-1">PIN Code *</label>
                  <input id="loc-pin" value={locForm.pincode} onChange={(e) => setLocForm((f) => ({ ...f, pincode: e.target.value }))} placeholder="110003" className={INPUT_CLASS} required />
                </div>
              </div>
              <div className="flex flex-col gap-2 pt-1">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={locForm.fulfillsOnlineOrders}
                    onChange={(e) => setLocForm((f) => ({ ...f, fulfillsOnlineOrders: e.target.checked }))}
                  />
                  Count stock at this location toward online storefront availability
                </label>
                {!editingLoc && (
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={locForm.isDemo}
                      onChange={(e) => setLocForm((f) => ({ ...f, isDemo: e.target.checked }))}
                    />
                    Mark this location as demo/training data
                  </label>
                )}
                {editingLoc && (
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={locForm.isActive}
                      onChange={(e) => setLocForm((f) => ({ ...f, isActive: e.target.checked }))}
                    />
                    Location is active
                  </label>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setLocModalOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={locSaving} className="bg-[#111311] text-white">
                  {locSaving ? 'Saving...' : 'Save Location'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Transfer Draft Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div
            ref={createDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="tr-create-title"
            className="bg-white rounded-[24px] max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 shadow-xl space-y-5"
          >
            <div className="flex items-center justify-between border-b border-[#F0F2EE] pb-3">
              <div>
                <h3 id="tr-create-title" className="text-lg font-medium text-[#111311]">Create Stock Transfer Draft</h3>
                <p className="text-xs text-[#6B726B] mt-0.5">
                  Source and destination locations must differ. Stock is reserved when you approve the draft.
                </p>
              </div>
              <button type="button" aria-label="Close transfer modal" onClick={() => !createSaving && setCreateOpen(false)} className="p-2 rounded-xl hover:bg-[#F4F6F3]">
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            {createError && (
              <div role="alert" className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-900">
                {createError}
              </div>
            )}
            <form onSubmit={handleCreateTransfer} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tr-from" className="block font-medium mb-1">Source Location *</label>
                  <select id="tr-from" value={fromLocationId} onChange={(e) => { setFromLocationId(e.target.value); setDraftLines([]); }} className={INPUT_CLASS}>
                    {activeLocations.map((l) => (
                      <option key={l._id} value={l._id}>{l.name} ({l.code})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="tr-to" className="block font-medium mb-1">Destination Location *</label>
                  <select id="tr-to" value={toLocationId} onChange={(e) => setToLocationId(e.target.value)} className={INPUT_CLASS}>
                    <option value="">Select destination...</option>
                    {activeLocations.map((l) => (
                      <option key={l._id} value={l._id}>{l.name} ({l.code})</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="tr-reason" className="block font-medium mb-1">Transfer Reason *</label>
                <input id="tr-reason" value={transferReason} onChange={(e) => setTransferReason(e.target.value)} placeholder="Weekend replenishment for outlet display" className={INPUT_CLASS} required />
              </div>

              <div className="rounded-2xl bg-[#F8FAF7] border border-[#E5E8E3] p-4 space-y-3">
                <label htmlFor="tr-sku-search" className="block font-medium text-[#111311]">Add SKUs from Source Location</label>
                <input
                  id="tr-sku-search"
                  type="search"
                  value={skuSearch}
                  onChange={(e) => setSkuSearch(e.target.value)}
                  placeholder="Search SKU or style..."
                  className={INPUT_CLASS}
                />
                {skuSearch.trim().length > 0 && (
                  <div className="max-h-40 overflow-y-auto divide-y divide-[#E5E8E3] bg-white rounded-xl border border-[#DFE3DC]">
                    {availableSkuChoices.length === 0 ? (
                      <p className="p-3 text-[#6B726B]">No matching SKUs at selected source.</p>
                    ) : (
                      availableSkuChoices.map((b) => (
                        <button
                          key={b.variantSku}
                          type="button"
                          onClick={() => {
                            setDraftLines((prev) => [
                              ...prev,
                              {
                                sku: b.variantSku,
                                productName: b.productName,
                                color: b.color,
                                size: b.size,
                                available: b.available,
                                requestedQty: '1',
                              },
                            ]);
                            setSkuSearch('');
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-[#F4F6F3] flex justify-between"
                        >
                          <span><strong className="font-mono">{b.variantSku}</strong> — {b.productName} ({b.color}, {b.size})</span>
                          <span className="text-[#3B664A] font-medium">Avail: {b.available} · + Add</span>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {draftLines.length > 0 && (
                  <table className="w-full text-left">
                    <thead>
                      <tr className="text-[10px] uppercase text-[#6B726B] border-b border-[#E5E8E3]">
                        <th className="py-2">SKU</th>
                        <th className="py-2 text-right">Source Available</th>
                        <th className="py-2 px-2 w-28">Transfer Qty</th>
                        <th className="py-2 text-right">Remove</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E8E3]">
                      {draftLines.map((l, idx) => (
                        <tr key={l.sku}>
                          <td className="py-2 font-mono">{l.sku} · <span className="font-sans text-[#6B726B]">{l.productName}</span></td>
                          <td className="py-2 text-right tabular-nums">{l.available}</td>
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              min={1}
                              max={Math.max(1, l.available)}
                              aria-label={`Transfer quantity for ${l.sku}`}
                              value={l.requestedQty}
                              onChange={(e) =>
                                setDraftLines((prev) => prev.map((it, i) => (i === idx ? { ...it, requestedQty: e.target.value } : it)))
                              }
                              className={INPUT_CLASS}
                            />
                          </td>
                          <td className="py-2 text-right">
                            <button type="button" onClick={() => setDraftLines((prev) => prev.filter((_, i) => i !== idx))} className="text-red-700 hover:underline">
                              Remove
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <div>
                <label htmlFor="tr-notes" className="block font-medium mb-1">Operational Notes</label>
                <textarea id="tr-notes" rows={2} value={transferNotes} onChange={(e) => setTransferNotes(e.target.value)} className={INPUT_CLASS} />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" disabled={createSaving} onClick={() => setCreateOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={createSaving} className="bg-[#111311] text-white">
                  {createSaving ? 'Creating...' : 'Create Transfer Draft'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock Transfer Detail & Transition Modal */}
      {selectedId && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div
            ref={detailDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="tr-detail-title"
            className="bg-white rounded-[24px] max-w-4xl w-full max-h-[92vh] overflow-y-auto p-6 sm:p-8 shadow-xl space-y-5"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#F0F2EE] pb-4">
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h3 id="tr-detail-title" className="text-lg font-medium text-[#111311] font-mono">
                    {detail?.transferNumber || 'Stock Transfer'}
                  </h3>
                  {detail && <Badge variant={statusBadgeVariant(detail.status)}>{statusLabel(detail.status)}</Badge>}
                </div>
                {detail && (
                  <p className="text-xs text-[#6B726B] mt-1">
                    {detail.fromLocationSnapshot?.name} ({detail.fromLocationSnapshot?.code}) →{' '}
                    {detail.toLocationSnapshot?.name} ({detail.toLocationSnapshot?.code})
                  </p>
                )}
              </div>
              <button type="button" aria-label="Close transfer detail" onClick={() => !actionBusy && setSelectedId(null)} className="p-2 rounded-xl hover:bg-[#F4F6F3]">
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {detailError && (
              <div role="alert" className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-900">
                {detailError}
              </div>
            )}

            {detailLoading || !detail ? (
              <div className="py-10 text-center text-xs text-[#6B726B]">Loading transfer...</div>
            ) : (
              <>
                {detail.status === 'dispatched' && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900">
                    Goods are in transit. They are excluded from sellable stock at both {detail.fromLocationSnapshot?.code} and {detail.toLocationSnapshot?.code} until reconciled as received.
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="rounded-2xl bg-[#F8FAF7] p-4 border border-[#E5E8E3] space-y-1">
                    <p className="text-[10px] uppercase tracking-wider text-[#6B726B] font-semibold">Transfer Summary</p>
                    <p><strong>Reason:</strong> {detail.reason}</p>
                    {detail.notes && <p><strong>Notes:</strong> {detail.notes}</p>}
                    {detail.cancelReason && <p className="text-red-700"><strong>Cancel Reason:</strong> {detail.cancelReason}</p>}
                  </div>
                  <div className="rounded-2xl bg-[#F8FAF7] p-4 border border-[#E5E8E3] space-y-1">
                    <p className="text-[10px] uppercase tracking-wider text-[#6B726B] font-semibold">Audit Timeline</p>
                    <p>Created: {formatISTDateTime(detail.createdAt)}</p>
                    {detail.approvedAt && <p>Approved: {formatISTDateTime(detail.approvedAt)}</p>}
                    {detail.dispatchedAt && <p>Dispatched: {formatISTDateTime(detail.dispatchedAt)}</p>}
                    {detail.receivedAt && <p>Received: {formatISTDateTime(detail.receivedAt)}</p>}
                    {detail.cancelledAt && <p className="text-red-700">Cancelled: {formatISTDateTime(detail.cancelledAt)}</p>}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-[#E5E8E3] text-[10px] uppercase text-[#6B726B]">
                        <th className="py-2 pr-2">SKU</th>
                        <th className="py-2 px-2 text-right">Requested</th>
                        <th className="py-2 px-2 text-right">Dispatched</th>
                        <th className="py-2 px-2 text-right">Received</th>
                        <th className="py-2 px-2 text-right">Damaged</th>
                        <th className="py-2 pl-2 text-right">Missing</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0F2EE]">
                      {detail.lines.map((l: any) => (
                        <tr key={l.sku}>
                          <td className="py-2.5 pr-2">
                            <span className="font-mono font-semibold text-[#111311]">{l.sku}</span>
                            <span className="block text-[11px] text-[#6B726B]">
                              {l.productName} · {l.color} · {l.size}
                            </span>
                          </td>
                          <td className="py-2.5 px-2 text-right tabular-nums">{l.requestedQty}</td>
                          <td className="py-2.5 px-2 text-right tabular-nums">{l.dispatchedQty || 0}</td>
                          <td className="py-2.5 px-2 text-right tabular-nums text-[#3B664A] font-medium">{l.receivedQty || 0}</td>
                          <td className="py-2.5 px-2 text-right tabular-nums text-amber-700">{l.damagedQty || 0}</td>
                          <td className="py-2.5 pl-2 text-right tabular-nums text-red-700">{l.missingQty || 0}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {!isReadOnly && detail.status !== 'received' && detail.status !== 'cancelled' && (
                  <div className="rounded-2xl border border-[#E5E8E3] p-4 space-y-3 bg-[#FAFBFA]">
                    <div className="flex flex-wrap gap-2">
                      {detail.status === 'draft' && (
                        <Button size="sm" disabled={actionBusy} onClick={() => setConfirmStep('approve')} className="bg-[#111311] text-white">
                          <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                          Approve & Reserve Stock
                        </Button>
                      )}
                      {detail.status === 'approved' && (
                        <Button size="sm" disabled={actionBusy} onClick={() => setConfirmStep('dispatch')} className="bg-[#111311] text-white">
                          <Send className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                          Dispatch Stock
                        </Button>
                      )}
                      {(detail.status === 'dispatched' || detail.status === 'partially_received') && (
                        <Button
                          size="sm"
                          disabled={actionBusy}
                          onClick={() => {
                            setReceiveOpen((v) => !v);
                            setConfirmStep(null);
                          }}
                          className="bg-[#3B664A] text-white"
                        >
                          <Truck className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                          {receiveOpen ? 'Hide Receive Form' : 'Receive at Destination'}
                        </Button>
                      )}
                      {(detail.status === 'draft' || detail.status === 'approved') && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={actionBusy}
                          onClick={() => setConfirmStep('cancel')}
                          className="text-red-700 border-red-200 hover:bg-red-50"
                        >
                          Cancel Transfer
                        </Button>
                      )}
                    </div>

                    {confirmStep && (
                      <div className="rounded-xl bg-white border border-[#DFE3DC] p-3 text-xs space-y-2">
                        <p className="font-medium text-[#111311]">
                          {confirmStep === 'approve'
                            ? `Reserve ${detail.totalRequestedQty} units at ${detail.fromLocationSnapshot?.code}?`
                            : confirmStep === 'dispatch'
                              ? `Dispatch ${detail.totalRequestedQty} units out of ${detail.fromLocationSnapshot?.code} into transit?`
                              : `Cancel transfer ${detail.transferNumber}? Any source reservation will be released.`}
                        </p>
                        {confirmStep === 'cancel' && (
                          <input
                            type="text"
                            aria-label="Transfer cancellation reason"
                            value={cancelReason}
                            onChange={(e) => setCancelReason(e.target.value)}
                            placeholder="Reason for cancelling transfer (optional)..."
                            className={INPUT_CLASS}
                          />
                        )}
                        <div className="flex gap-2">
                          <Button size="sm" disabled={actionBusy} onClick={() => void runTransition(confirmStep)}>
                            {actionBusy ? 'Working...' : 'Confirm'}
                          </Button>
                          <Button size="sm" variant="outline" disabled={actionBusy} onClick={() => setConfirmStep(null)}>
                            Back
                          </Button>
                        </div>
                      </div>
                    )}

                    {receiveOpen && (
                      <div className="rounded-xl bg-white border border-[#DFE3DC] p-4 space-y-3 text-xs">
                        <div>
                          <label htmlFor="tr-recv-notes" className="block font-medium mb-1">Receipt / Reconciliation Notes</label>
                          <input id="tr-recv-notes" value={receiveNotes} onChange={(e) => setReceiveNotes(e.target.value)} placeholder="Condition at arrival..." className={INPUT_CLASS} />
                        </div>

                        {receiveError && (
                          <div role="alert" className="rounded-lg bg-red-50 border border-red-200 p-2.5 text-red-900">
                            {receiveError}
                          </div>
                        )}

                        <div className="overflow-x-auto">
                          <table className="w-full text-left">
                            <thead>
                              <tr className="text-[10px] uppercase text-[#6B726B] border-b border-[#E5E8E3]">
                                <th className="py-2 pr-2">SKU</th>
                                <th className="py-2 px-2 text-right">In Transit</th>
                                <th className="py-2 px-2 w-20">Good</th>
                                <th className="py-2 px-2 w-20">Damaged</th>
                                <th className="py-2 px-2 w-20">Missing</th>
                                <th className="py-2 pl-2">Discrepancy Note</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#F0F2EE]">
                              {detail.lines.map((l: any) => {
                                const rem = Math.max(
                                  0,
                                  (l.dispatchedQty || 0) - (l.receivedQty || 0) - (l.damagedQty || 0) - (l.missingQty || 0)
                                );
                                if (rem === 0) return null;
                                const inp = receiveInputs[l.sku] || {
                                  receivedQty: '0',
                                  damagedQty: '0',
                                  missingQty: '0',
                                  discrepancyNote: '',
                                };
                                return (
                                  <tr key={l.sku}>
                                    <td className="py-2 pr-2 font-mono">{l.sku}</td>
                                    <td className="py-2 px-2 text-right tabular-nums">{rem}</td>
                                    <td className="py-2 px-2">
                                      <input
                                        type="number"
                                        min={0}
                                        max={rem}
                                        aria-label={`Good received for ${l.sku}`}
                                        value={inp.receivedQty}
                                        onChange={(e) =>
                                          setReceiveInputs((p) => ({ ...p, [l.sku]: { ...inp, receivedQty: e.target.value } }))
                                        }
                                        className={INPUT_CLASS}
                                      />
                                    </td>
                                    <td className="py-2 px-2">
                                      <input
                                        type="number"
                                        min={0}
                                        max={rem}
                                        aria-label={`Damaged for ${l.sku}`}
                                        value={inp.damagedQty}
                                        onChange={(e) =>
                                          setReceiveInputs((p) => ({ ...p, [l.sku]: { ...inp, damagedQty: e.target.value } }))
                                        }
                                        className={INPUT_CLASS}
                                      />
                                    </td>
                                    <td className="py-2 px-2">
                                      <input
                                        type="number"
                                        min={0}
                                        max={rem}
                                        aria-label={`Missing for ${l.sku}`}
                                        value={inp.missingQty}
                                        onChange={(e) =>
                                          setReceiveInputs((p) => ({ ...p, [l.sku]: { ...inp, missingQty: e.target.value } }))
                                        }
                                        className={INPUT_CLASS}
                                      />
                                    </td>
                                    <td className="py-2 pl-2">
                                      <input
                                        type="text"
                                        aria-label={`Discrepancy note for ${l.sku}`}
                                        value={inp.discrepancyNote}
                                        onChange={(e) =>
                                          setReceiveInputs((p) => ({ ...p, [l.sku]: { ...inp, discrepancyNote: e.target.value } }))
                                        }
                                        placeholder="Optional..."
                                        className={INPUT_CLASS}
                                      />
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        {receiveConfirming ? (
                          <div className="rounded-xl bg-[#F4F8F4] border border-[#3B664A]/30 p-3 space-y-2">
                            <p className="font-semibold text-[#111311] flex items-center gap-1.5">
                              <AlertTriangle className="w-4 h-4 text-[#3B664A]" aria-hidden="true" />
                              Confirm adding good units to {detail.toLocationSnapshot?.name} ({detail.toLocationSnapshot?.code})?
                            </p>
                            <div className="flex gap-2">
                              <Button size="sm" disabled={actionBusy} onClick={() => void handleConfirmReceiveTransfer()} className="bg-[#3B664A] text-white">
                                {actionBusy ? 'Recording...' : 'Confirm & Credit Destination'}
                              </Button>
                              <Button size="sm" variant="outline" disabled={actionBusy} onClick={() => setReceiveConfirming(false)}>
                                Back
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex justify-end">
                            <Button size="sm" onClick={() => { if (validateReceiveLines()) setReceiveConfirming(true); }} className="bg-[#111311] text-white">
                              Review & Confirm Receipt
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {detail.receipts && detail.receipts.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-[#F0F2EE]">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[#6B726B]">
                      Posted Transfer Receipts ({detail.receipts.length})
                    </h4>
                    {detail.receipts.map((rec: any) => (
                      <div key={rec._id} className="rounded-xl border border-[#E5E8E3] p-3 text-xs bg-[#FAFBFA]">
                        <div className="flex justify-between">
                          <span className="font-medium">{formatISTDateTime(rec.receivedAt)}</span>
                          <span className="text-[#6B726B]">{rec.receivedByEmail || rec.receivedBy || 'Admin'}</span>
                        </div>
                        {rec.notes && <p className="text-[#454A44] mt-1">{rec.notes}</p>}
                        <div className="flex flex-wrap gap-2 mt-2">
                          {(rec.lines || []).map((rl: any) => (
                            <span key={rl.sku} className="px-2 py-0.5 rounded bg-white border border-[#E5E8E3] text-[11px]">
                              <strong className="font-mono">{rl.sku}</strong>: +{rl.receivedQty} good
                              {rl.damagedQty > 0 ? `, ${rl.damagedQty} damaged` : ''}
                              {rl.missingQty > 0 ? `, ${rl.missingQty} missing` : ''}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
