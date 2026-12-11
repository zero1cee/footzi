import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Plus,
  Printer,
  Search,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { adminService } from '@/services/adminService';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useDialogA11y } from '@/hooks/useDialogA11y';
import { formatINR } from '@/lib/utils';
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
  onMessage: (message: string) => void;
  prefillSku?: string;
  prefillLocationId?: string;
  onClearPrefill?: () => void;
}

interface DraftLine {
  sku: string;
  productName: string;
  color: string;
  size: string;
  orderedQty: string;
  unitCost: string;
}

const PO_STATUSES = ['all', 'draft', 'submitted', 'partially_received', 'received', 'cancelled'] as const;

const statusLabel = (s: string) =>
  s === 'all' ? 'All' : s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export const PurchaseOrdersPanel: React.FC<Props> = ({
  token,
  isReadOnly,
  onMessage,
  prefillSku,
  prefillLocationId,
  onClearPrefill,
}) => {
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [page, setPage] = useState(1);

  const [listData, setListData] = useState<{
    purchaseOrders: any[];
    total: number;
    page: number;
    totalPages: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Catalog lookup data for creating POs
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [locations, setLocations] = useState<any[]>([]);
  const [variants, setVariants] = useState<any[]>([]);

  // Create / Edit Draft modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingPoId, setEditingPoId] = useState<string | null>(null);
  const [supplierId, setSupplierId] = useState('');
  const [destinationLocationId, setDestinationLocationId] = useState('');
  const [expectedDate, setExpectedDate] = useState('');
  const [poNotes, setPoNotes] = useState('');
  const [draftLines, setDraftLines] = useState<DraftLine[]>([]);
  const [skuSearch, setSkuSearch] = useState('');
  const [editorError, setEditorError] = useState<string | null>(null);
  const [editorSaving, setEditorSaving] = useState(false);

  // PO Detail / Receive modal
  const [selectedPoId, setSelectedPoId] = useState<string | null>(null);
  const [detailPo, setDetailPo] = useState<any | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Confirmation states inside detail view
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  // Receive form
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [receiveLocationId, setReceiveLocationId] = useState('');
  const [receiveNotes, setReceiveNotes] = useState('');
  const [receiveInputs, setReceiveInputs] = useState<
    Record<string, { receivedQty: string; damagedQty: string; note: string }>
  >({});
  const [receiveConfirming, setReceiveConfirming] = useState(false);
  const [receiveError, setReceiveError] = useState<string | null>(null);
  const [printMode, setPrintMode] = useState(false);

  const editorDialogRef = useDialogA11y<HTMLDivElement>(editorOpen, () => {
    if (!editorSaving) {
      setEditorOpen(false);
      onClearPrefill?.();
    }
  });
  const detailDialogRef = useDialogA11y<HTMLDivElement>(Boolean(selectedPoId), () => {
    if (!actionBusy) {
      setSelectedPoId(null);
      setDetailPo(null);
      setPrintMode(false);
    }
  });

  const loadList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminService.getPurchaseOrders(
        { status: statusFilter, search: submittedSearch || undefined, page },
        token
      );
      setListData(res);
    } catch (err: any) {
      setError(err.message || 'Could not load purchase orders');
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, submittedSearch, token]);

  const loadLookups = useCallback(async () => {
    try {
      const [supRes, locRes, invRes] = await Promise.all([
        adminService.getSuppliers(token, { activeOnly: true }),
        adminService.getLocations(token, false),
        adminService.getInventory(token),
      ]);
      setSuppliers(supRes.suppliers || []);
      setLocations(locRes.locations || []);

      const rawVariants: any[] = Array.isArray(invRes)
        ? invRes
        : Array.isArray(invRes?.variants)
          ? invRes.variants
          : Array.isArray(invRes?.items)
            ? invRes.items
            : [];
      const seenSkus = new Set<string>();
      const normalizedVariants = rawVariants
        .map((v) => ({
          sku: v.sku || v.variantSku || '',
          productName: v.productName || v.product?.name || v.sku || v.variantSku || '',
          color: v.color || '',
          size: v.size || '',
          availableStock: v.availableStock ?? v.available ?? 0,
        }))
        .filter((v) => {
          if (!v.sku || seenSkus.has(v.sku)) return false;
          seenSkus.add(v.sku);
          return true;
        });
      setVariants(normalizedVariants);
    } catch {
      // Errors surfaced when opening modal if lookups failed
    }
  }, [token]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    void loadLookups();
  }, [loadLookups]);

  const openCreateModal = useCallback(
    (seedSku?: string, seedLocId?: string) => {
      setEditingPoId(null);
      const defaultSup = suppliers[0]?._id || '';
      const defaultLoc =
        seedLocId ||
        locations.find((l) => l.isDefault)?._id ||
        locations[0]?._id ||
        '';
      setSupplierId(defaultSup);
      setDestinationLocationId(defaultLoc);
      setExpectedDate('');
      setPoNotes('');
      setEditorError(null);
      setSkuSearch('');

      if (seedSku) {
        const match = variants.find((v) => v.sku === seedSku);
        setDraftLines([
          {
            sku: seedSku,
            productName: match?.productName || seedSku,
            color: match?.color || '',
            size: match?.size || '',
            orderedQty: '10',
            unitCost: '0',
          },
        ]);
      } else {
        setDraftLines([]);
      }
      setEditorOpen(true);
    },
    [locations, suppliers, variants]
  );

  // Trigger prefill modal when user navigates here from a low-stock inventory row
  useEffect(() => {
    if (prefillSku && !isReadOnly && (locations.length > 0 || suppliers.length > 0 || variants.length > 0)) {
      openCreateModal(prefillSku, prefillLocationId);
      onClearPrefill?.();
    }
  }, [prefillSku, prefillLocationId, isReadOnly, locations.length, suppliers.length, variants.length, openCreateModal, onClearPrefill]);

  const openEditDraftModal = (po: any) => {
    setEditingPoId(po._id);
    setSupplierId(typeof po.supplier === 'string' ? po.supplier : po.supplier?._id || '');
    setDestinationLocationId(
      typeof po.destinationLocation === 'string'
        ? po.destinationLocation
        : po.destinationLocation?._id || ''
    );
    setExpectedDate(po.expectedDate ? String(po.expectedDate).slice(0, 10) : '');
    setPoNotes(po.notes || '');
    setDraftLines(
      (po.lines || []).map((l: any) => ({
        sku: l.sku,
        productName: l.productName,
        color: l.color,
        size: l.size,
        orderedQty: String(l.orderedQty),
        unitCost: String(l.unitCost),
      }))
    );
    setEditorError(null);
    setSkuSearch('');
    setSelectedPoId(null);
    setEditorOpen(true);
  };

  const loadPoDetail = async (id: string) => {
    setSelectedPoId(id);
    setDetailLoading(true);
    setDetailError(null);
    setConfirmSubmit(false);
    setConfirmCancel(false);
    setReceiveOpen(false);
    setReceiveConfirming(false);
    setReceiveError(null);
    setPrintMode(false);
    try {
      const res = await adminService.getPurchaseOrder(id, token);
      const po = res.purchaseOrder;
      setDetailPo(po);
      setReceiveLocationId(
        typeof po.destinationLocation === 'string'
          ? po.destinationLocation
          : po.destinationLocation?._id || ''
      );
      const initialInputs: Record<string, { receivedQty: string; damagedQty: string; note: string }> = {};
      for (const l of po.lines || []) {
        const remaining = Math.max(0, l.orderedQty - (l.receivedQty || 0) - (l.damagedQty || 0));
        initialInputs[l.sku] = {
          receivedQty: remaining > 0 ? String(remaining) : '0',
          damagedQty: '0',
          note: '',
        };
      }
      setReceiveInputs(initialInputs);
      setReceiveNotes('');
    } catch (err: any) {
      setDetailError(err.message || 'Could not load purchase order detail');
    } finally {
      setDetailLoading(false);
    }
  };

  const filteredVariants = useMemo(() => {
    const q = skuSearch.trim().toLowerCase();
    const existingSkus = new Set(draftLines.map((l) => l.sku));
    return variants
      .filter((v) => !existingSkus.has(v.sku))
      .filter(
        (v) =>
          !q ||
          v.sku.toLowerCase().includes(q) ||
          (v.productName || '').toLowerCase().includes(q) ||
          (v.color || '').toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [variants, skuSearch, draftLines]);

  const addVariantLine = (v: any) => {
    setDraftLines((prev) => [
      ...prev,
      {
        sku: v.sku,
        productName: v.productName || v.sku,
        color: v.color || '',
        size: v.size || '',
        orderedQty: '5',
        unitCost: '0',
      },
    ]);
    setSkuSearch('');
  };

  const draftSubtotal = useMemo(
    () =>
      draftLines.reduce((sum, l) => {
        const qty = Number(l.orderedQty);
        const cost = Number(l.unitCost);
        if (!Number.isFinite(qty) || !Number.isFinite(cost) || qty < 0 || cost < 0) return sum;
        return sum + Math.floor(qty) * Math.floor(cost);
      }, 0),
    [draftLines]
  );

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditorError(null);
    if (!supplierId) {
      setEditorError('Select a supplier before saving.');
      return;
    }
    if (!destinationLocationId) {
      setEditorError('Select a receiving location before saving.');
      return;
    }
    if (draftLines.length === 0) {
      setEditorError('Add at least one variant SKU line.');
      return;
    }

    const normalizedLines: { sku: string; orderedQty: number; unitCost: number }[] = [];
    for (const line of draftLines) {
      const qty = Number(line.orderedQty);
      const cost = Number(line.unitCost);
      if (!Number.isInteger(qty) || qty < 1) {
        setEditorError(`SKU ${line.sku}: Ordered quantity must be a whole number >= 1.`);
        return;
      }
      if (!Number.isInteger(cost) || cost < 0) {
        setEditorError(`SKU ${line.sku}: Unit cost must be a whole INR integer >= 0.`);
        return;
      }
      normalizedLines.push({ sku: line.sku, orderedQty: qty, unitCost: cost });
    }

    setEditorSaving(true);
    try {
      const payload = {
        supplierId,
        destinationLocationId,
        expectedDate: expectedDate || undefined,
        notes: poNotes.trim() || undefined,
        lines: normalizedLines,
      };
      const res = editingPoId
        ? await adminService.updatePurchaseOrder(editingPoId, payload, token)
        : await adminService.createPurchaseOrder(payload, token);
      onMessage(res.message || 'Purchase order saved.');
      setEditorOpen(false);
      onClearPrefill?.();
      await loadList();
      if (res.purchaseOrder?._id) {
        await loadPoDetail(res.purchaseOrder._id);
      }
    } catch (err: any) {
      setEditorError(err.message || 'Failed to save purchase order.');
    } finally {
      setEditorSaving(false);
    }
  };

  const handleSubmitInternal = async () => {
    if (!detailPo) return;
    setActionBusy(true);
    setDetailError(null);
    try {
      const res = await adminService.submitPurchaseOrder(
        detailPo._id,
        token,
        makeIdempotencyKey('po-submit')
      );
      onMessage(res.message || 'Purchase order submitted internally.');
      await Promise.all([loadPoDetail(detailPo._id), loadList()]);
    } catch (err: any) {
      setDetailError(err.message || 'Failed to submit purchase order');
    } finally {
      setActionBusy(false);
    }
  };

  const handleCancelPo = async () => {
    if (!detailPo) return;
    setActionBusy(true);
    setDetailError(null);
    try {
      const res = await adminService.cancelPurchaseOrder(
        detailPo._id,
        cancelReason.trim() || undefined,
        token
      );
      onMessage(res.message || 'Purchase order cancelled.');
      setConfirmCancel(false);
      setCancelReason('');
      await Promise.all([loadPoDetail(detailPo._id), loadList()]);
    } catch (err: any) {
      setDetailError(err.message || 'Failed to cancel purchase order');
    } finally {
      setActionBusy(false);
    }
  };

  const validateAndPrepareReceipt = () => {
    setReceiveError(null);
    if (!detailPo) return null;

    const linesToSend: { sku: string; receivedQty: number; damagedQty: number; note?: string }[] = [];
    for (const line of detailPo.lines || []) {
      const remaining = Math.max(0, line.orderedQty - (line.receivedQty || 0) - (line.damagedQty || 0));
      const inp = receiveInputs[line.sku];
      if (!inp || remaining === 0) continue;

      const recQty = Number(inp.receivedQty || '0');
      const dmgQty = Number(inp.damagedQty || '0');

      if (!Number.isInteger(recQty) || recQty < 0 || !Number.isInteger(dmgQty) || dmgQty < 0) {
        setReceiveError(`SKU ${line.sku}: Received and damaged quantities must be non-negative whole numbers.`);
        return null;
      }
      if (recQty + dmgQty > remaining) {
        setReceiveError(
          `SKU ${line.sku}: Good (${recQty}) + Damaged (${dmgQty}) exceeds remaining ordered quantity (${remaining}).`
        );
        return null;
      }
      if (recQty > 0 || dmgQty > 0) {
        linesToSend.push({
          sku: line.sku,
          receivedQty: recQty,
          damagedQty: dmgQty,
          note: inp.note.trim() || undefined,
        });
      }
    }

    if (linesToSend.length === 0) {
      setReceiveError('Enter at least 1 good or damaged unit across lines to post a receipt.');
      return null;
    }
    return linesToSend;
  };

  const handleConfirmReceive = async () => {
    if (!detailPo) return;
    const lines = validateAndPrepareReceipt();
    if (!lines) {
      setReceiveConfirming(false);
      return;
    }
    setActionBusy(true);
    setReceiveError(null);
    try {
      const res = await adminService.receivePurchaseOrder(
        detailPo._id,
        {
          locationId: receiveLocationId || undefined,
          notes: receiveNotes.trim() || undefined,
          idempotencyKey: makeIdempotencyKey('po-recv'),
          lines,
        },
        token
      );
      onMessage(res.message || 'Goods received into inventory.');
      setReceiveOpen(false);
      setReceiveConfirming(false);
      await queryClient.invalidateQueries({ queryKey: ['products'] });
      await Promise.all([loadPoDetail(detailPo._id), loadList()]);
    } catch (err: any) {
      setReceiveError(err.message || 'Failed to receive shipment');
      setReceiveConfirming(false);
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className={CARD_CLASS}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[#F0F2EE]">
          <div>
            <h2 className="text-xl font-medium text-[#111311] tracking-tight flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-[#3B664A]" aria-hidden="true" />
              Supplier Purchase Orders
            </h2>
            <p className="text-xs text-[#6B726B] mt-1">
              Factory procurement POs separate from per-customer Agra dropship fulfillments. Stock increases only on confirmed receipt.
            </p>
          </div>
          {!isReadOnly && (
            <Button
              size="sm"
              onClick={() => openCreateModal()}
              className="rounded-xl bg-[#111311] text-white hover:bg-[#232723]"
            >
              <Plus className="w-4 h-4 mr-1.5" aria-hidden="true" />
              New Purchase Order
            </Button>
          )}
        </div>

        {/* Status filters & search */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 py-4">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Purchase order status filter">
            {PO_STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setStatusFilter(s);
                  setPage(1);
                }}
                aria-pressed={statusFilter === s}
                className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                  statusFilter === s
                    ? 'bg-[#111311] text-white'
                    : 'bg-[#F4F6F3] text-[#454A44] hover:bg-[#E7EBE5]'
                }`}
              >
                {statusLabel(s)}
              </button>
            ))}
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
                aria-label="Search purchase orders"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="PO #, supplier or SKU..."
                className={`${INPUT_CLASS} pl-8`}
              />
            </div>
            <Button type="submit" size="sm" variant="outline" className="rounded-xl">
              Search
            </Button>
          </form>
        </div>

        {error && (
          <div role="alert" className="mb-4 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-900 flex items-center justify-between gap-3">
            <span>{error}</span>
            <Button size="sm" variant="outline" onClick={() => void loadList()}>
              Retry
            </Button>
          </div>
        )}

        {loading && !listData ? (
          <div className="py-12 text-center text-xs text-[#6B726B]">Loading purchase orders...</div>
        ) : !listData || listData.purchaseOrders.length === 0 ? (
          <div className="py-12 text-center border border-dashed border-[#DFE3DC] rounded-2xl">
            <p className="text-sm font-medium text-[#181A18]">No purchase orders match these filters.</p>
            <p className="text-xs text-[#6B726B] mt-1">
              Create a draft factory PO to record supplier commitments and receive bulk inventory.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">Supplier purchase orders</caption>
              <thead>
                <tr className="border-b border-[#E5E8E3] text-[#6B726B] uppercase text-[10px] tracking-wider">
                  <th scope="col" className="py-3 pr-3 font-medium">PO Number</th>
                  <th scope="col" className="py-3 px-3 font-medium">Supplier</th>
                  <th scope="col" className="py-3 px-3 font-medium">Receiving Location</th>
                  <th scope="col" className="py-3 px-3 font-medium">Receiving Progress</th>
                  <th scope="col" className="py-3 px-3 font-medium text-right">Subtotal</th>
                  <th scope="col" className="py-3 px-3 font-medium">Status</th>
                  <th scope="col" className="py-3 pl-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F2EE]">
                {listData.purchaseOrders.map((po) => {
                  const pct =
                    po.totalOrderedQty > 0
                      ? Math.min(100, Math.round(((po.totalReceivedQty || 0) / po.totalOrderedQty) * 100))
                      : 0;
                  return (
                    <tr key={po._id} className="hover:bg-[#FAFBFA]">
                      <th scope="row" className="py-3.5 pr-3 font-semibold text-[#111311]">
                        <span className="font-mono">{po.poNumber}</span>
                        <span className="block text-[11px] font-normal text-[#6B726B]">
                          {formatISTDate(po.createdAt)}
                        </span>
                      </th>
                      <td className="py-3.5 px-3">
                        <span className="font-medium text-[#181A18]">{po.supplierSnapshot?.name}</span>
                        <span className="block text-[11px] text-[#6B726B]">
                          {po.supplierSnapshot?.code} · {po.lines?.length || 0} SKUs
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-[#454A44]">
                        {po.locationSnapshot?.name}
                        <span className="block text-[11px] text-[#6B726B]">
                          {po.locationSnapshot?.code}
                          {po.expectedDate ? ` · Exp ${formatISTDate(po.expectedDate)}` : ''}
                        </span>
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-2">
                          <div className="w-20 h-1.5 rounded-full bg-[#E9EDE7] overflow-hidden" aria-hidden="true">
                            <div className="h-full bg-[#3B664A]" style={{ width: `${pct}%` }} />
                          </div>
                          <span className="text-[11px] text-[#454A44] tabular-nums">
                            {po.totalReceivedQty || 0}/{po.totalOrderedQty} ({pct}%)
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right font-semibold text-[#111311] tabular-nums">
                        {formatINR(po.subtotalCost || 0)}
                      </td>
                      <td className="py-3.5 px-3">
                        <Badge variant={statusBadgeVariant(po.status)}>{statusLabel(po.status)}</Badge>
                      </td>
                      <td className="py-3.5 pl-3 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          className="rounded-xl text-xs"
                          onClick={() => void loadPoDetail(po._id)}
                        >
                          View / Receive
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {listData.totalPages > 1 && (
              <div className="flex items-center justify-between pt-4 mt-3 border-t border-[#F0F2EE] text-xs text-[#6B726B]">
                <span>
                  Page {listData.page} of {listData.totalPages} ({listData.total} purchase orders)
                </span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page >= listData.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Create / Edit Draft PO Modal */}
      {editorOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div
            ref={editorDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="po-editor-title"
            className="bg-white rounded-[24px] max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 shadow-xl space-y-5"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#F0F2EE] pb-4">
              <div>
                <h3 id="po-editor-title" className="text-lg font-medium text-[#111311]">
                  {editingPoId ? 'Edit Draft Purchase Order' : 'Create Factory Purchase Order'}
                </h3>
                <p className="text-xs text-[#6B726B] mt-0.5">
                  Draft POs record intended costs and quantities without altering inventory until received.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close purchase order modal"
                onClick={() => !editorSaving && setEditorOpen(false)}
                className="p-2 rounded-xl hover:bg-[#F4F6F3] text-[#454A44]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {editorError && (
              <div role="alert" className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-900">
                {editorError}
              </div>
            )}

            <form onSubmit={handleSaveDraft} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="po-supplier" className="block text-[11px] font-medium text-[#454A44] mb-1">
                    Factory / Supplier *
                  </label>
                  <select
                    id="po-supplier"
                    value={supplierId}
                    onChange={(e) => setSupplierId(e.target.value)}
                    className={INPUT_CLASS}
                    required
                  >
                    <option value="">Select supplier...</option>
                    {suppliers.map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="po-location" className="block text-[11px] font-medium text-[#454A44] mb-1">
                    Destination Location *
                  </label>
                  <select
                    id="po-location"
                    value={destinationLocationId}
                    onChange={(e) => setDestinationLocationId(e.target.value)}
                    className={INPUT_CLASS}
                    required
                  >
                    <option value="">Select location...</option>
                    {locations.map((l) => (
                      <option key={l._id} value={l._id}>
                        {l.name} ({l.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="po-expected-date" className="block text-[11px] font-medium text-[#454A44] mb-1">
                    Expected Delivery Date
                  </label>
                  <input
                    id="po-expected-date"
                    type="date"
                    value={expectedDate}
                    onChange={(e) => setExpectedDate(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              {/* Add SKU lookup */}
              <div className="rounded-2xl bg-[#F8FAF7] border border-[#E5E8E3] p-4 space-y-3">
                <label htmlFor="po-sku-picker" className="block text-xs font-medium text-[#111311]">
                  Add Variant SKUs
                </label>
                <input
                  id="po-sku-picker"
                  type="search"
                  value={skuSearch}
                  onChange={(e) => setSkuSearch(e.target.value)}
                  placeholder="Type SKU, footwear style or color to add line..."
                  className={INPUT_CLASS}
                />
                {skuSearch.trim().length > 0 && (
                  <div className="max-h-44 overflow-y-auto divide-y divide-[#E5E8E3] bg-white rounded-xl border border-[#DFE3DC]">
                    {filteredVariants.length === 0 ? (
                      <p className="p-3 text-xs text-[#6B726B]">No matching unadded SKUs found.</p>
                    ) : (
                      filteredVariants.map((v) => (
                        <button
                          key={v.sku}
                          type="button"
                          onClick={() => addVariantLine(v)}
                          className="w-full text-left px-3 py-2 text-xs hover:bg-[#F4F6F3] flex items-center justify-between gap-2"
                        >
                          <span>
                            <strong className="font-mono text-[#111311]">{v.sku}</strong> — {v.productName} ({v.color},{' '}
                            {v.size})
                          </span>
                          <span className="text-[#3B664A] font-medium">Stock: {v.availableStock} · + Add</span>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {/* Draft Lines table */}
                {draftLines.length > 0 && (
                  <div className="overflow-x-auto pt-2">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="text-[#6B726B] text-[10px] uppercase border-b border-[#E5E8E3]">
                          <th className="py-2 pr-2">Variant</th>
                          <th className="py-2 px-2 w-28">Ordered Qty *</th>
                          <th className="py-2 px-2 w-32">Unit Cost (INR) *</th>
                          <th className="py-2 px-2 text-right">Line Total</th>
                          <th className="py-2 pl-2 text-right">Remove</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E8E3]">
                        {draftLines.map((line, idx) => {
                          const lineTotal =
                            Math.max(0, Math.floor(Number(line.orderedQty) || 0)) *
                            Math.max(0, Math.floor(Number(line.unitCost) || 0));
                          return (
                            <tr key={line.sku}>
                              <td className="py-2 pr-2">
                                <span className="font-mono font-semibold text-[#111311]">{line.sku}</span>
                                <span className="block text-[11px] text-[#6B726B]">
                                  {line.productName} {line.color ? `· ${line.color}` : ''} {line.size ? `· ${line.size}` : ''}
                                </span>
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  type="number"
                                  min={1}
                                  step={1}
                                  aria-label={`Ordered quantity for ${line.sku}`}
                                  value={line.orderedQty}
                                  onChange={(e) =>
                                    setDraftLines((prev) =>
                                      prev.map((item, i) => (i === idx ? { ...item, orderedQty: e.target.value } : item))
                                    )
                                  }
                                  className={INPUT_CLASS}
                                />
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  type="number"
                                  min={0}
                                  step={1}
                                  aria-label={`Unit cost in INR for ${line.sku}`}
                                  value={line.unitCost}
                                  onChange={(e) =>
                                    setDraftLines((prev) =>
                                      prev.map((item, i) => (i === idx ? { ...item, unitCost: e.target.value } : item))
                                    )
                                  }
                                  className={INPUT_CLASS}
                                />
                              </td>
                              <td className="py-2 px-2 text-right font-medium text-[#111311] tabular-nums">
                                {formatINR(lineTotal)}
                              </td>
                              <td className="py-2 pl-2 text-right">
                                <button
                                  type="button"
                                  aria-label={`Remove ${line.sku}`}
                                  onClick={() => setDraftLines((prev) => prev.filter((_, i) => i !== idx))}
                                  className="p-1.5 rounded-lg text-[#6B726B] hover:text-red-700 hover:bg-red-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="po-notes" className="block text-[11px] font-medium text-[#454A44] mb-1">
                  Procurement Notes
                </label>
                <textarea
                  id="po-notes"
                  rows={2}
                  value={poNotes}
                  onChange={(e) => setPoNotes(e.target.value)}
                  placeholder="Packing instructions, batch specs or dye lot notes..."
                  className={INPUT_CLASS}
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#F0F2EE]">
                <p className="text-xs text-[#454A44]">
                  Draft Subtotal (recalculated on server):{' '}
                  <strong className="text-[#111311] text-sm">{formatINR(draftSubtotal)}</strong>
                </p>
                <div className="flex gap-2 justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={editorSaving}
                    onClick={() => setEditorOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={editorSaving}
                    className="bg-[#111311] text-white hover:bg-[#232723]"
                  >
                    {editorSaving ? 'Saving...' : editingPoId ? 'Update Draft PO' : 'Save Draft PO'}
                  </Button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PO Detail & Receive Shipment Modal */}
      {selectedPoId && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div
            ref={detailDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="po-detail-title"
            className="bg-white rounded-[24px] max-w-4xl w-full max-h-[92vh] overflow-y-auto p-6 sm:p-8 shadow-xl space-y-5"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#F0F2EE] pb-4">
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h3 id="po-detail-title" className="text-lg font-medium text-[#111311] font-mono">
                    {detailPo?.poNumber || 'Purchase Order'}
                  </h3>
                  {detailPo && (
                    <Badge variant={statusBadgeVariant(detailPo.status)}>{statusLabel(detailPo.status)}</Badge>
                  )}
                </div>
                <p className="text-xs text-[#6B726B] mt-1">
                  {detailPo
                    ? `Created ${formatISTDateTime(detailPo.createdAt)} · Destination ${detailPo.locationSnapshot?.name} (${detailPo.locationSnapshot?.code})`
                    : 'Loading purchase order...'}
                </p>
              </div>
              <div className="flex items-center gap-2 print:hidden">
                {detailPo && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setPrintMode((v) => !v);
                    }}
                  >
                    <Printer className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                    {printMode ? 'Close Print View' : 'Printable PO'}
                  </Button>
                )}
                <button
                  type="button"
                  aria-label="Close purchase order detail"
                  onClick={() => !actionBusy && setSelectedPoId(null)}
                  className="p-2 rounded-xl hover:bg-[#F4F6F3] text-[#454A44]"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {detailError && (
              <div role="alert" className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-900">
                {detailError}
              </div>
            )}

            {detailLoading || !detailPo ? (
              <div className="py-10 text-center text-xs text-[#6B726B]">Loading purchase order details...</div>
            ) : printMode ? (
              <div className="border border-[#111311]/20 rounded-2xl p-6 space-y-5 bg-[#FDFDFC]">
                <div className="border-2 border-[#111311] rounded-xl p-3 text-center">
                  <p className="text-xs font-bold tracking-wider uppercase text-[#111311]">
                    PURCHASE ORDER — INTERNAL PROCUREMENT RECORD
                  </p>
                  <p className="text-[11px] text-[#454A44] mt-0.5">
                    NOT A TAX INVOICE OR PROOF OF PAYMENT · Submission is recorded internally only.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-[#6B726B]">Supplier</p>
                    <p className="font-semibold text-[#111311]">{detailPo.supplierSnapshot?.name} ({detailPo.supplierSnapshot?.code})</p>
                    <p className="text-[#454A44]">{detailPo.supplierSnapshot?.address}</p>
                    <p className="text-[#454A44]">
                      {detailPo.supplierSnapshot?.city}, {detailPo.supplierSnapshot?.state}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-[#6B726B]">PO Details & Deliver To</p>
                    <p className="font-mono font-semibold text-[#111311]">{detailPo.poNumber}</p>
                    <p className="text-[#454A44]">Status: {statusLabel(detailPo.status)}</p>
                    <p className="text-[#454A44]">
                      Destination: {detailPo.locationSnapshot?.name} ({detailPo.locationSnapshot?.code})
                    </p>
                    {detailPo.expectedDate && (
                      <p className="text-[#454A44]">Expected: {formatISTDate(detailPo.expectedDate)}</p>
                    )}
                  </div>
                </div>
                <table className="w-full text-xs text-left border-t border-b border-[#111311]/20">
                  <thead>
                    <tr className="border-b border-[#111311]/15 text-[10px] uppercase">
                      <th className="py-2">SKU</th>
                      <th className="py-2">Description</th>
                      <th className="py-2 text-right">Ordered</th>
                      <th className="py-2 text-right">Unit Cost</th>
                      <th className="py-2 text-right">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#111311]/10">
                    {detailPo.lines.map((l: any) => (
                      <tr key={l.sku}>
                        <td className="py-2 font-mono">{l.sku}</td>
                        <td className="py-2">{l.productName} ({l.color}, {l.size})</td>
                        <td className="py-2 text-right">{l.orderedQty}</td>
                        <td className="py-2 text-right">{formatINR(l.unitCost)}</td>
                        <td className="py-2 text-right font-semibold">{formatINR(l.lineTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="flex items-center justify-between text-xs pt-2 print:hidden">
                  <span className="font-semibold text-sm">PO Subtotal: {formatINR(detailPo.subtotalCost || 0)}</span>
                  <Button size="sm" onClick={() => window.print()} className="bg-[#111311] text-white">
                    Print Document
                  </Button>
                </div>
              </div>
            ) : (
              <>
                {detailPo.status !== 'draft' && detailPo.status !== 'cancelled' && (
                  <div className="rounded-xl bg-[#F4F8F4] border border-[#3B664A]/25 px-4 py-3 text-xs text-[#24422E]">
                    Internal commitment only (`internal_record`). Footzi does not auto-email or transmit POs to external factories.
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="rounded-2xl bg-[#F8FAF7] p-4 border border-[#E5E8E3]">
                    <p className="text-[10px] uppercase tracking-wider text-[#6B726B] font-semibold">Supplier Snapshot</p>
                    <p className="text-sm font-medium text-[#111311] mt-1">
                      {detailPo.supplierSnapshot?.name} ({detailPo.supplierSnapshot?.code})
                    </p>
                    <p className="text-[#454A44] mt-1">
                      Contact: {detailPo.supplierSnapshot?.contactPerson} · {detailPo.supplierSnapshot?.phone}
                    </p>
                    <p className="text-[#454A44]">{detailPo.supplierSnapshot?.email}</p>
                    <p className="text-[#6B726B] mt-1">
                      {detailPo.supplierSnapshot?.address}, {detailPo.supplierSnapshot?.city}, {detailPo.supplierSnapshot?.state}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-[#F8FAF7] p-4 border border-[#E5E8E3] space-y-1">
                    <p className="text-[10px] uppercase tracking-wider text-[#6B726B] font-semibold">Schedule & Totals</p>
                    <p className="text-[#181A18]">
                      Expected Date: <strong>{detailPo.expectedDate ? formatISTDate(detailPo.expectedDate) : 'Not specified'}</strong>
                    </p>
                    <p className="text-[#181A18]">
                      Units Ordered / Received / Damaged:{' '}
                      <strong>
                        {detailPo.totalOrderedQty} / {detailPo.totalReceivedQty || 0} / {detailPo.totalDamagedQty || 0}
                      </strong>
                    </p>
                    <p className="text-[#181A18]">
                      PO Subtotal: <strong className="text-sm">{formatINR(detailPo.subtotalCost || 0)}</strong>
                    </p>
                    {detailPo.notes && <p className="text-[#6B726B] pt-1">Note: {detailPo.notes}</p>}
                    {detailPo.cancelReason && (
                      <p className="text-red-700 pt-1">Cancel reason: {detailPo.cancelReason}</p>
                    )}
                  </div>
                </div>

                {/* Lines */}
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-[#E5E8E3] text-[#6B726B] uppercase text-[10px] tracking-wider">
                        <th scope="col" className="py-2.5 pr-3">SKU & Footwear</th>
                        <th scope="col" className="py-2.5 px-2 text-right">Ordered</th>
                        <th scope="col" className="py-2.5 px-2 text-right">Received</th>
                        <th scope="col" className="py-2.5 px-2 text-right">Damaged</th>
                        <th scope="col" className="py-2.5 px-2 text-right">Remaining</th>
                        <th scope="col" className="py-2.5 px-2 text-right">Unit Cost</th>
                        <th scope="col" className="py-2.5 pl-2 text-right">Line Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0F2EE]">
                      {(detailPo.lines || []).map((l: any) => {
                        const remaining = Math.max(0, l.orderedQty - (l.receivedQty || 0) - (l.damagedQty || 0));
                        return (
                          <tr key={l.sku}>
                            <td className="py-2.5 pr-3">
                              <span className="font-mono font-semibold text-[#111311]">{l.sku}</span>
                              <span className="block text-[11px] text-[#6B726B]">
                                {l.productName} · {l.color} · {l.size}
                              </span>
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums">{l.orderedQty}</td>
                            <td className="py-2.5 px-2 text-right tabular-nums text-[#3B664A] font-medium">
                              {l.receivedQty || 0}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums text-amber-700">
                              {l.damagedQty || 0}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums font-medium">{remaining}</td>
                            <td className="py-2.5 px-2 text-right tabular-nums">{formatINR(l.unitCost)}</td>
                            <td className="py-2.5 pl-2 text-right tabular-nums font-semibold">
                              {formatINR(l.lineTotal)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Action controls (hidden for demo_admin) */}
                {!isReadOnly && detailPo.status !== 'received' && detailPo.status !== 'cancelled' && (
                  <div className="rounded-2xl border border-[#E5E8E3] p-4 space-y-4 bg-[#FAFBFA]">
                    <div className="flex flex-wrap gap-2 items-center">
                      {detailPo.status === 'draft' && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={actionBusy}
                            onClick={() => openEditDraftModal(detailPo)}
                          >
                            Edit Draft
                          </Button>
                          <Button
                            size="sm"
                            disabled={actionBusy}
                            onClick={() => {
                              setConfirmSubmit((v) => !v);
                              setConfirmCancel(false);
                            }}
                            className="bg-[#111311] text-white hover:bg-[#232723]"
                          >
                            Submit Internally
                          </Button>
                        </>
                      )}

                      {(detailPo.status === 'submitted' || detailPo.status === 'partially_received') && (
                        <Button
                          size="sm"
                          disabled={actionBusy}
                          onClick={() => {
                            setReceiveOpen((v) => !v);
                            setConfirmCancel(false);
                            setReceiveConfirming(false);
                          }}
                          className="bg-[#3B664A] text-white hover:bg-[#2E523B]"
                        >
                          <Truck className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                          {receiveOpen ? 'Hide Receive Form' : 'Receive Goods'}
                        </Button>
                      )}

                      {(detailPo.status === 'draft' || detailPo.status === 'submitted') && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={actionBusy}
                          onClick={() => {
                            setConfirmCancel((v) => !v);
                            setConfirmSubmit(false);
                            setReceiveOpen(false);
                          }}
                          className="text-red-700 border-red-200 hover:bg-red-50"
                        >
                          Cancel PO
                        </Button>
                      )}
                    </div>

                    {confirmSubmit && (
                      <div className="rounded-xl bg-white border border-[#DFE3DC] p-3 text-xs space-y-2">
                        <p className="font-medium text-[#111311]">
                          Confirm internal submission for {detailPo.poNumber}?
                        </p>
                        <p className="text-[#6B726B]">
                          This locks the commitment as <span className="font-mono">submitted</span> for {detailPo.totalOrderedQty} units ({formatINR(detailPo.subtotalCost)}). No email is sent to the supplier, and stock increases only when goods are received.
                        </p>
                        <div className="flex gap-2">
                          <Button size="sm" disabled={actionBusy} onClick={() => void handleSubmitInternal()}>
                            {actionBusy ? 'Submitting...' : 'Confirm Submit'}
                          </Button>
                          <Button size="sm" variant="outline" disabled={actionBusy} onClick={() => setConfirmSubmit(false)}>
                            Back
                          </Button>
                        </div>
                      </div>
                    )}

                    {confirmCancel && (
                      <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs space-y-2">
                        <p className="font-medium text-red-900">
                          Cancel purchase order {detailPo.poNumber}? This cannot be undone.
                        </p>
                        <input
                          type="text"
                          aria-label="Cancellation reason"
                          value={cancelReason}
                          onChange={(e) => setCancelReason(e.target.value)}
                          placeholder="Reason for cancellation (optional)..."
                          className={INPUT_CLASS}
                        />
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            disabled={actionBusy}
                            onClick={() => void handleCancelPo()}
                            className="bg-red-700 text-white hover:bg-red-800"
                          >
                            {actionBusy ? 'Cancelling...' : 'Confirm Cancel PO'}
                          </Button>
                          <Button size="sm" variant="outline" disabled={actionBusy} onClick={() => setConfirmCancel(false)}>
                            Keep PO
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* Receive Shipment Section */}
                    {receiveOpen && (
                      <div className="rounded-xl bg-white border border-[#DFE3DC] p-4 space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label htmlFor="po-recv-loc" className="block text-[11px] font-medium text-[#454A44] mb-1">
                              Receiving Location
                            </label>
                            <select
                              id="po-recv-loc"
                              value={receiveLocationId}
                              onChange={(e) => setReceiveLocationId(e.target.value)}
                              className={INPUT_CLASS}
                            >
                              {locations.map((l) => (
                                <option key={l._id} value={l._id}>
                                  {l.name} ({l.code})
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label htmlFor="po-recv-note" className="block text-[11px] font-medium text-[#454A44] mb-1">
                              Receipt / Challan Note
                            </label>
                            <input
                              id="po-recv-note"
                              type="text"
                              value={receiveNotes}
                              onChange={(e) => setReceiveNotes(e.target.value)}
                              placeholder="Delivery challan # or inspection remark..."
                              className={INPUT_CLASS}
                            />
                          </div>
                        </div>

                        {receiveError && (
                          <div role="alert" className="rounded-lg bg-red-50 border border-red-200 p-2.5 text-xs text-red-900">
                            {receiveError}
                          </div>
                        )}

                        <div className="overflow-x-auto">
                          <table className="w-full text-xs text-left">
                            <thead>
                              <tr className="text-[10px] uppercase text-[#6B726B] border-b border-[#E5E8E3]">
                                <th className="py-2 pr-2">SKU</th>
                                <th className="py-2 px-2 text-right">Remaining</th>
                                <th className="py-2 px-2 w-24">Receive Good</th>
                                <th className="py-2 px-2 w-24">Damaged</th>
                                <th className="py-2 pl-2">Line Note</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#F0F2EE]">
                              {detailPo.lines.map((l: any) => {
                                const remaining = Math.max(
                                  0,
                                  l.orderedQty - (l.receivedQty || 0) - (l.damagedQty || 0)
                                );
                                if (remaining === 0) return null;
                                const inp = receiveInputs[l.sku] || { receivedQty: '0', damagedQty: '0', note: '' };
                                return (
                                  <tr key={l.sku}>
                                    <td className="py-2 pr-2 font-mono font-medium">{l.sku}</td>
                                    <td className="py-2 px-2 text-right tabular-nums">{remaining}</td>
                                    <td className="py-2 px-2">
                                      <input
                                        type="number"
                                        min={0}
                                        max={remaining}
                                        aria-label={`Receive good quantity for ${l.sku}`}
                                        value={inp.receivedQty}
                                        onChange={(e) =>
                                          setReceiveInputs((prev) => ({
                                            ...prev,
                                            [l.sku]: { ...inp, receivedQty: e.target.value },
                                          }))
                                        }
                                        className={INPUT_CLASS}
                                      />
                                    </td>
                                    <td className="py-2 px-2">
                                      <input
                                        type="number"
                                        min={0}
                                        max={remaining}
                                        aria-label={`Damaged quantity for ${l.sku}`}
                                        value={inp.damagedQty}
                                        onChange={(e) =>
                                          setReceiveInputs((prev) => ({
                                            ...prev,
                                            [l.sku]: { ...inp, damagedQty: e.target.value },
                                          }))
                                        }
                                        className={INPUT_CLASS}
                                      />
                                    </td>
                                    <td className="py-2 pl-2">
                                      <input
                                        type="text"
                                        aria-label={`Receipt note for ${l.sku}`}
                                        value={inp.note}
                                        onChange={(e) =>
                                          setReceiveInputs((prev) => ({
                                            ...prev,
                                            [l.sku]: { ...inp, note: e.target.value },
                                          }))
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
                          <div className="rounded-xl bg-[#F4F8F4] border border-[#3B664A]/30 p-3 text-xs space-y-2">
                            <p className="font-semibold text-[#111311] flex items-center gap-1.5">
                              <AlertTriangle className="w-4 h-4 text-[#3B664A]" aria-hidden="true" />
                              Confirm stock addition at{' '}
                              {locations.find((l) => l._id === receiveLocationId)?.name || detailPo.locationSnapshot?.name}
                            </p>
                            <p className="text-[#454A44]">
                              Only good units entered above will be added to sellable on-hand stock and logged as immutable PO receipt movements.
                            </p>
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                disabled={actionBusy}
                                onClick={() => void handleConfirmReceive()}
                                className="bg-[#3B664A] text-white"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                                {actionBusy ? 'Posting Receipt...' : 'Post Receipt & Update Stock'}
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={actionBusy}
                                onClick={() => setReceiveConfirming(false)}
                              >
                                Back
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex justify-end gap-2">
                            <Button
                              size="sm"
                              onClick={() => {
                                if (validateAndPrepareReceipt()) setReceiveConfirming(true);
                              }}
                              className="bg-[#111311] text-white"
                            >
                              Review Receipt & Update Stock
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Receipt History */}
                {detailPo.receipts && detailPo.receipts.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-[#F0F2EE]">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[#6B726B]">
                      Posted Receipts ({detailPo.receipts.length})
                    </h4>
                    <div className="space-y-2">
                      {detailPo.receipts.map((rec: any) => (
                        <div key={rec._id} className="rounded-xl border border-[#E5E8E3] p-3 text-xs bg-[#FAFBFA]">
                          <div className="flex flex-wrap justify-between gap-2">
                            <span className="font-medium text-[#111311]">
                              {formatISTDateTime(rec.receivedAt)} · Location {rec.locationSnapshot?.code}
                            </span>
                            <span className="text-[#6B726B]">
                              Received by: {rec.receivedByEmail || rec.receivedBy || 'Admin'}
                            </span>
                          </div>
                          {rec.notes && <p className="text-[#454A44] mt-1">{rec.notes}</p>}
                          <div className="flex flex-wrap gap-2 mt-2">
                            {(rec.lines || []).map((rl: any) => (
                              <span
                                key={rl.sku}
                                className="inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-[#E5E8E3] text-[11px]"
                              >
                                <strong className="font-mono mr-1">{rl.sku}</strong> +{rl.receivedQty} good
                                {rl.damagedQty > 0 ? `, ${rl.damagedQty} damaged` : ''}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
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
