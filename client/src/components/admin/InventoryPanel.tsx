import React, { useCallback, useEffect, useState } from 'react';
import { History, Package, Search, SlidersHorizontal, X } from 'lucide-react';
import { adminService } from '@/services/adminService';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useDialogA11y } from '@/hooks/useDialogA11y';
import { queryClient } from '@/lib/queryClient';
import { CARD_CLASS, INPUT_CLASS, formatISTDateTime, makeIdempotencyKey } from './adminUtils';

interface Props {
  token: string;
  isReadOnly: boolean;
  onMessage: (message: string) => void;
  initialLocationId?: string;
  initialStockState?: string;
  onCreatePurchaseOrder?: (sku?: string, locationId?: string) => void;
}

export const InventoryPanel: React.FC<Props> = ({
  token,
  isReadOnly,
  onMessage,
  initialLocationId = 'all',
  initialStockState = 'all',
  onCreatePurchaseOrder,
}) => {
  const [subTab, setSubTab] = useState<'matrix' | 'movements'>('matrix');

  // Stock matrix state
  const [locationId, setLocationId] = useState(initialLocationId);
  const [stockState, setStockState] = useState(initialStockState);
  const [category, setCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{
    items: any[];
    total: number;
    totalPages: number;
    summary: any;
    locations: any[];
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Movements ledger state
  const [movSku, setMovSku] = useState('');
  const [movType, setMovType] = useState('all');
  const [movPage, setMovPage] = useState(1);
  const [movData, setMovData] = useState<{ movements: any[]; total: number; totalPages: number } | null>(null);
  const [movError, setMovError] = useState<string | null>(null);

  // Reasoned adjustment modal state
  const [adjusting, setAdjusting] = useState<any | null>(null);
  const [adjMode, setAdjMode] = useState<'delta' | 'set'>('delta');
  const [adjQty, setAdjQty] = useState<string>('0');
  const [adjThreshold, setAdjThreshold] = useState<string>('');
  const [adjReason, setAdjReason] = useState('');
  const [adjError, setAdjError] = useState<string | null>(null);
  const [adjSaving, setAdjSaving] = useState(false);
  const [adjIdempotencyKey, setAdjIdempotencyKey] = useState('');

  const dialogRef = useDialogA11y<HTMLDivElement>(Boolean(adjusting), () => {
    if (!adjSaving) setAdjusting(null);
  });

  useEffect(() => {
    if (initialLocationId) {
      setLocationId(initialLocationId);
      setPage(1);
    }
  }, [initialLocationId]);

  useEffect(() => {
    if (initialStockState) {
      setStockState(initialStockState);
      setPage(1);
    }
  }, [initialStockState]);

  const loadMatrix = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminService.getPaginatedInventory(
        { locationId, stockState, category, search: submittedSearch, page, limit: 20 },
        token
      );
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Could not load variant inventory');
    } finally {
      setLoading(false);
    }
  }, [locationId, stockState, category, submittedSearch, page, token]);

  const loadMovements = useCallback(async () => {
    setMovError(null);
    try {
      const res = await adminService.getInventoryMovements(
        { sku: movSku.trim() || undefined, locationId, movementType: movType, page: movPage, limit: 20 },
        token
      );
      setMovData(res);
    } catch (err: any) {
      setMovError(err.message || 'Could not load inventory movements');
    }
  }, [movSku, locationId, movType, movPage, token]);

  useEffect(() => {
    void loadMatrix();
  }, [loadMatrix]);

  useEffect(() => {
    if (subTab === 'movements') void loadMovements();
  }, [subTab, loadMovements]);

  const openAdjust = (item: any) => {
    setAdjusting(item);
    setAdjMode('delta');
    setAdjQty('0');
    setAdjThreshold(String(item.reorderThreshold ?? 5));
    setAdjReason('');
    setAdjError(null);
    setAdjIdempotencyKey(makeIdempotencyKey('adj'));
  };

  const parsedQty = Number(adjQty);
  const previewAvailable =
    adjusting && Number.isInteger(parsedQty)
      ? adjMode === 'delta'
        ? adjusting.available + parsedQty
        : parsedQty
      : null;
  const previewOnHand =
    adjusting && previewAvailable !== null ? previewAvailable + (adjusting.reserved || 0) : null;

  const submitAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjusting || adjSaving) return;
    setAdjError(null);

    if (!Number.isInteger(parsedQty)) {
      setAdjError('Quantity must be a whole number.');
      return;
    }
    if (adjMode === 'delta' && parsedQty === 0 && Number(adjThreshold) === (adjusting.reorderThreshold ?? 5)) {
      setAdjError('Enter a non-zero quantity change or update the reorder threshold.');
      return;
    }
    if (previewAvailable !== null && previewAvailable < 0) {
      setAdjError('Available stock cannot drop below 0.');
      return;
    }
    if (adjReason.trim().length < 3) {
      setAdjError('Please enter a clear adjustment reason (at least 3 characters).');
      return;
    }

    setAdjSaving(true);
    try {
      const res = await adminService.adjustInventoryAtLocation(
        adjusting.variantSku,
        {
          locationId: adjusting.location?._id || adjusting.locationCode,
          mode: adjMode,
          quantity: parsedQty,
          reason: adjReason.trim(),
          reorderThreshold: adjThreshold !== '' ? Number(adjThreshold) : undefined,
          idempotencyKey: adjIdempotencyKey,
        },
        token
      );
      setAdjusting(null);
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['product'] });
      onMessage(res.message || `Adjusted ${adjusting.variantSku}`);
      await loadMatrix();
      if (subTab === 'movements') await loadMovements();
    } catch (err: any) {
      setAdjError(err.message || 'Could not apply adjustment');
    } finally {
      setAdjSaving(false);
    }
  };

  const summary = data?.summary;
  const locations = data?.locations ?? [];

  return (
    <div className={`${CARD_CLASS} space-y-5`}>
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#ECEEEB] pb-4">
        <div>
          <h2 className="text-lg font-semibold text-[#181A18]">
            Shoe Size &amp; Color Variant Inventory
          </h2>
          <p className="text-xs text-[#6E736D] mt-0.5">
            Location-scoped stock balances with reserved checkout holds, reorder thresholds, and immutable movement audit trail.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div role="tablist" aria-label="Inventory views" className="inline-flex rounded-full bg-[#F3F5F2] p-1 border border-[#E5E8E3]">
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'matrix'}
              onClick={() => setSubTab('matrix')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors flex items-center gap-1.5 ${
                subTab === 'matrix' ? 'bg-[#111311] text-white' : 'text-[#4A4E49] hover:text-[#181A18]'
              }`}
            >
              <Package className="w-3.5 h-3.5" /> Stock Matrix
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'movements'}
              onClick={() => setSubTab('movements')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors flex items-center gap-1.5 ${
                subTab === 'movements' ? 'bg-[#111311] text-white' : 'text-[#4A4E49] hover:text-[#181A18]'
              }`}
            >
              <History className="w-3.5 h-3.5" /> Movement Ledger
            </button>
          </div>
          {onCreatePurchaseOrder && (
            <Button
              variant="primary"
              size="sm"
              disabled={isReadOnly}
              onClick={() => onCreatePurchaseOrder()}
              className="!rounded-full !bg-[#111311]"
            >
              Order Stock (New PO)
            </Button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row gap-2.5 flex-wrap items-stretch md:items-center">
        {subTab === 'matrix' ? (
          <form
            className="flex gap-2 flex-1 min-w-[220px]"
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              setSubmittedSearch(search.trim());
            }}
          >
            <div className="relative flex-1 max-w-sm">
              <input
                aria-label="Search SKU or style"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SKU, style, or color..."
                className={`${INPUT_CLASS} pl-8`}
              />
              <Search className="w-3.5 h-3.5 text-[#6E736D] absolute left-2.5 top-2.5" aria-hidden="true" />
            </div>
            <Button type="submit" variant="secondary" size="sm" className="!rounded-full">
              Search
            </Button>
          </form>
        ) : (
          <div className="relative flex-1 max-w-xs">
            <input
              aria-label="Filter movements by SKU"
              value={movSku}
              onChange={(e) => {
                setMovSku(e.target.value);
                setMovPage(1);
              }}
              placeholder="Filter by SKU..."
              className={`${INPUT_CLASS} pl-8`}
            />
            <Search className="w-3.5 h-3.5 text-[#6E736D] absolute left-2.5 top-2.5" aria-hidden="true" />
          </div>
        )}

        <select
          aria-label="Filter by location"
          value={locationId}
          onChange={(e) => {
            setLocationId(e.target.value);
            setPage(1);
            setMovPage(1);
          }}
          className={`${INPUT_CLASS} w-auto min-w-[180px]`}
        >
          <option value="all">All locations</option>
          {locations.map((loc) => (
            <option key={loc._id} value={loc._id}>
              {loc.code} · {loc.name}
            </option>
          ))}
        </select>

        {subTab === 'matrix' ? (
          <>
            <select
              aria-label="Filter by stock state"
              value={stockState}
              onChange={(e) => {
                setStockState(e.target.value);
                setPage(1);
              }}
              className={`${INPUT_CLASS} w-auto`}
            >
              <option value="all">All stock states</option>
              <option value="attention">Low &amp; out of stock</option>
              <option value="out_of_stock">Out of stock (0)</option>
              <option value="low_stock">Low stock (≤ reorder)</option>
              <option value="in_stock">Healthy stock</option>
            </select>
            <select
              aria-label="Filter by category"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
              className={`${INPUT_CLASS} w-auto`}
            >
              <option value="All">All categories</option>
              <option value="Sports">Sports</option>
              <option value="Sneakers">Sneakers</option>
              <option value="Oxfords">Oxfords</option>
              <option value="Boots">Boots</option>
              <option value="Slip-ons">Slip-ons</option>
            </select>
          </>
        ) : (
          <select
            aria-label="Filter by movement type"
            value={movType}
            onChange={(e) => {
              setMovType(e.target.value);
              setMovPage(1);
            }}
            className={`${INPUT_CLASS} w-auto`}
          >
            <option value="all">All movement types</option>
            <option value="manual_adjustment">Manual Adjustment</option>
            <option value="po_receipt">PO Receipt</option>
            <option value="transfer_reserve">Transfer Reserve</option>
            <option value="transfer_release">Transfer Release</option>
            <option value="transfer_out">Transfer Dispatch</option>
            <option value="transfer_in">Transfer Receipt</option>
            <option value="transfer_discrepancy">Transfer Discrepancy</option>
            <option value="order_reserve">Order Reserve</option>
            <option value="order_release">Order Release</option>
            <option value="order_fulfill">Order Fulfill</option>
            <option value="return_restock">Return Restock</option>
            <option value="opening_backfill">Opening Backfill</option>
          </select>
        )}
      </div>

      {/* Summary Strip */}
      {subTab === 'matrix' && summary && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
          <div className="bg-[#F6F7F5] rounded-2xl p-3 border border-[#E5E8E3]">
            <p className="text-[10px] uppercase tracking-wider text-[#6E736D]">SKU Lines</p>
            <p className="text-base font-semibold text-[#181A18] tabular-nums">{summary.totalSkus}</p>
          </div>
          <div className="bg-[#F6F7F5] rounded-2xl p-3 border border-[#E5E8E3]">
            <p className="text-[10px] uppercase tracking-wider text-[#6E736D]">On-Hand</p>
            <p className="text-base font-semibold text-[#181A18] tabular-nums">{summary.onHandTotal}</p>
          </div>
          <div className="bg-[#F6F7F5] rounded-2xl p-3 border border-[#E5E8E3]">
            <p className="text-[10px] uppercase tracking-wider text-[#6E736D]">Reserved</p>
            <p className="text-base font-semibold text-[#181A18] tabular-nums">{summary.reservedTotal}</p>
          </div>
          <div className="bg-[#EAF2EC] rounded-2xl p-3 border border-[#C5DEC9]">
            <p className="text-[10px] uppercase tracking-wider text-[#2F6242]">Available</p>
            <p className="text-base font-semibold text-[#2F6242] tabular-nums">{summary.availableTotal}</p>
          </div>
          <div className="bg-[#F6EFE2] rounded-2xl p-3 border border-[#E7D9C6]">
            <p className="text-[10px] uppercase tracking-wider text-[#7A5D2E]">Low Stock</p>
            <p className="text-base font-semibold text-[#7A5D2E] tabular-nums">{summary.lowStockCount}</p>
          </div>
          <div className="bg-red-50 rounded-2xl p-3 border border-red-200">
            <p className="text-[10px] uppercase tracking-wider text-red-700">Out of Stock</p>
            <p className="text-base font-semibold text-red-700 tabular-nums">{summary.outOfStockCount}</p>
          </div>
        </div>
      )}

      {/* Matrix Table */}
      {subTab === 'matrix' && (
        <>
          {error && (
            <div role="alert" className="p-3.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded-2xl flex items-center justify-between">
              <span>{error}</span>
              <Button variant="outline" size="sm" onClick={() => loadMatrix()}>Retry</Button>
            </div>
          )}

          {loading && !data && (
            <p role="status" className="text-xs text-[#6E736D] py-8 text-center">Loading inventory…</p>
          )}

          {data && data.items.length === 0 && (
            <div className="py-10 text-center text-xs text-[#6E736D] bg-[#F6F7F5] rounded-2xl">
              No inventory variants match your active filters.
            </div>
          )}

          {data && data.items.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#DFE3DC] text-[#6E736D] uppercase tracking-wider text-[10px]">
                    <th scope="col" className="p-3">Variant &amp; Style</th>
                    <th scope="col" className="p-3">SKU</th>
                    <th scope="col" className="p-3">Location</th>
                    <th scope="col" className="p-3 text-right">On-Hand</th>
                    <th scope="col" className="p-3 text-right">Reserved</th>
                    <th scope="col" className="p-3 text-right">Available</th>
                    <th scope="col" className="p-3 text-right">Reorder At</th>
                    <th scope="col" className="p-3">Updated (IST)</th>
                    <th scope="col" className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEEEB] text-[#181A18]">
                  {data.items.map((inv) => {
                    const isOut = inv.available === 0;
                    const isLow = inv.available > 0 && inv.available <= (inv.reorderThreshold ?? 5);
                    return (
                      <tr key={inv._id} className="hover:bg-[#F6F7F5]/60">
                        <td className="p-3">
                          <div className="flex items-center gap-2.5">
                            {inv.product?.images?.[0] && (
                              <img
                                decoding="async"
                                loading="lazy"
                                src={inv.product.images[0]}
                                alt=""
                                className="w-9 h-9 object-contain rounded-xl border border-[#DFE3DC] bg-[#F6F7F5] shrink-0"
                              />
                            )}
                            <div>
                              <p className="font-semibold text-[#181A18]">{inv.product?.name || 'Footzi Style'}</p>
                              <p className="text-[11px] text-[#6E736D]">{inv.color} · {inv.size}</p>
                            </div>
                          </div>
                        </td>
                        <td className="p-3 font-mono text-[11px]">{inv.variantSku}</td>
                        <td className="p-3">
                          <Badge variant={inv.location?.type === 'outlet' ? 'sand' : 'outline'}>
                            {inv.locationCode}
                          </Badge>
                        </td>
                        <td className="p-3 text-right tabular-nums">{inv.onHand}</td>
                        <td className="p-3 text-right tabular-nums text-[#6E736D]">{inv.reserved}</td>
                        <td className="p-3 text-right tabular-nums">
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              isOut ? 'text-red-700' : isLow ? 'text-[#8E6F3E]' : 'text-[#2F6242]'
                            }`}
                          >
                            {inv.available} pairs
                            {isOut && <span className="text-[10px] font-bold uppercase">(Out)</span>}
                            {isLow && <span className="text-[10px] font-bold uppercase">(Low)</span>}
                          </span>
                        </td>
                        <td className="p-3 text-right tabular-nums text-[#6E736D]">{inv.reorderThreshold ?? 5}</td>
                        <td className="p-3 text-[11px] text-[#6E736D] whitespace-nowrap">
                          {formatISTDateTime(inv.lastMovementAt || inv.updatedAt)}
                        </td>
                        <td className="p-3 text-right whitespace-nowrap space-x-1.5">
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={isReadOnly}
                            onClick={() => openAdjust(inv)}
                            className="!rounded-full gap-1"
                          >
                            <SlidersHorizontal className="w-3 h-3" /> Adjust
                          </Button>
                          {onCreatePurchaseOrder && (isOut || isLow) && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={isReadOnly}
                              onClick={() => onCreatePurchaseOrder(inv.variantSku, inv.location?._id)}
                              className="!rounded-full"
                            >
                              Restock PO
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {data && data.totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs">
              <span className="text-[#6E736D]">
                Page {page} of {data.totalPages} ({data.total} rows)
              </span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </Button>
                <Button variant="outline" size="sm" disabled={page >= data.totalPages} onClick={() => setPage((p) => p + 1)}>
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Movement Ledger Tab */}
      {subTab === 'movements' && (
        <>
          {movError && (
            <div role="alert" className="p-3.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded-2xl">
              {movError}
            </div>
          )}
          {!movData && !movError && (
            <p role="status" className="text-xs text-[#6E736D] py-8 text-center">Loading movement ledger…</p>
          )}
          {movData && movData.movements.length === 0 && (
            <p className="text-xs text-[#6E736D] py-8 text-center bg-[#F6F7F5] rounded-2xl">
              No inventory movements match these filters yet.
            </p>
          )}
          {movData && movData.movements.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#DFE3DC] text-[#6E736D] uppercase tracking-wider text-[10px]">
                    <th scope="col" className="p-3">Time (IST)</th>
                    <th scope="col" className="p-3">SKU</th>
                    <th scope="col" className="p-3">Location</th>
                    <th scope="col" className="p-3">Type</th>
                    <th scope="col" className="p-3 text-right">On-Hand Δ</th>
                    <th scope="col" className="p-3 text-right">Available</th>
                    <th scope="col" className="p-3">Reason / Reference</th>
                    <th scope="col" className="p-3">Actor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEEEB]">
                  {movData.movements.map((m) => (
                    <tr key={m._id} className="hover:bg-[#F6F7F5]/60">
                      <td className="p-3 text-[11px] text-[#6E736D] whitespace-nowrap">{formatISTDateTime(m.createdAt)}</td>
                      <td className="p-3 font-mono text-[11px] font-medium">
                        {m.variantSku}
                        <span className="block text-[10px] font-sans text-[#6E736D]">{m.product?.name} · {m.size}</span>
                      </td>
                      <td className="p-3">
                        <Badge variant="outline">{m.locationCode}</Badge>
                        {m.relatedLocationCode && <span className="text-[10px] text-[#6E736D] ml-1">↔ {m.relatedLocationCode}</span>}
                      </td>
                      <td className="p-3 capitalize text-[11px]">{String(m.movementType).replace(/_/g, ' ')}</td>
                      <td className={`p-3 text-right font-semibold tabular-nums ${m.quantityDelta > 0 ? 'text-[#2F6242]' : m.quantityDelta < 0 ? 'text-red-700' : 'text-[#6E736D]'}`}>
                        {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                      </td>
                      <td className="p-3 text-right tabular-nums text-[11px]">
                        {m.availableBefore} → <strong>{m.availableAfter}</strong>
                      </td>
                      <td className="p-3 text-[11px] text-[#4A4E49] max-w-xs">
                        <p>{m.reason}</p>
                        {m.referenceNumber && <p className="font-mono text-[10px] text-[#6E736D]">{m.referenceNumber}</p>}
                      </td>
                      <td className="p-3 text-[11px] text-[#6E736D]">{m.actorEmail || 'system'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {movData && movData.totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs">
              <span className="text-[#6E736D]">Page {movPage} of {movData.totalPages}</span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={movPage <= 1} onClick={() => setMovPage((p) => p - 1)}>Previous</Button>
                <Button variant="outline" size="sm" disabled={movPage >= movData.totalPages} onClick={() => setMovPage((p) => p + 1)}>Next</Button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Reasoned Stock Adjustment Modal */}
      {adjusting && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="adj-dialog-title"
            className="bg-white rounded-[24px] border border-[#E5E8E3] shadow-xl w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 id="adj-dialog-title" className="text-base font-semibold text-[#181A18]">
                  Adjust Stock · {adjusting.variantSku}
                </h3>
                <p className="text-xs text-[#6E736D]">
                  {adjusting.product?.name} ({adjusting.color} · {adjusting.size}) at <strong>{adjusting.locationCode}</strong>
                </p>
              </div>
              <button
                type="button"
                aria-label="Close adjustment dialog"
                onClick={() => !adjSaving && setAdjusting(null)}
                className="p-1.5 rounded-full hover:bg-[#F3F5F2] text-[#6E736D]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center bg-[#F6F7F5] rounded-2xl p-3 text-xs">
              <div>
                <span className="text-[10px] uppercase text-[#6E736D] block">Current On-Hand</span>
                <strong className="text-sm">{adjusting.onHand}</strong>
              </div>
              <div>
                <span className="text-[10px] uppercase text-[#6E736D] block">Reserved</span>
                <strong className="text-sm">{adjusting.reserved}</strong>
              </div>
              <div>
                <span className="text-[10px] uppercase text-[#6E736D] block">Available</span>
                <strong className="text-sm text-[#2F6242]">{adjusting.available}</strong>
              </div>
            </div>

            {adjError && (
              <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">
                {adjError}
              </div>
            )}

            <form onSubmit={submitAdjustment} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAdjMode('delta');
                    setAdjQty('0');
                  }}
                  className={`py-2 rounded-xl border font-medium ${
                    adjMode === 'delta' ? 'bg-[#111311] text-white border-[#111311]' : 'bg-white text-[#4A4E49] border-[#DFE3DC]'
                  }`}
                >
                  Change by Delta (+/-)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdjMode('set');
                    setAdjQty(String(adjusting.available));
                  }}
                  className={`py-2 rounded-xl border font-medium ${
                    adjMode === 'set' ? 'bg-[#111311] text-white border-[#111311]' : 'bg-white text-[#4A4E49] border-[#DFE3DC]'
                  }`}
                >
                  Cycle Count (Set Available)
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="adj-qty" className="block font-semibold text-[#181A18] mb-1">
                    {adjMode === 'delta' ? 'Quantity Delta (+/-)' : 'New Available Qty'}
                  </label>
                  <input
                    id="adj-qty"
                    type="number"
                    required
                    value={adjQty}
                    onChange={(e) => setAdjQty(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label htmlFor="adj-threshold" className="block font-semibold text-[#181A18] mb-1">
                    Reorder Threshold
                  </label>
                  <input
                    id="adj-threshold"
                    type="number"
                    min={0}
                    value={adjThreshold}
                    onChange={(e) => setAdjThreshold(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="adj-reason" className="block font-semibold text-[#181A18] mb-1">
                  Audit Reason (Required)
                </label>
                <input
                  id="adj-reason"
                  type="text"
                  required
                  minLength={3}
                  maxLength={300}
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="e.g. Physical cycle count, damaged pair write-off, box found"
                  className={INPUT_CLASS}
                />
              </div>

              {previewAvailable !== null && previewOnHand !== null && (
                <div className="p-3 rounded-xl bg-[#EAF2EC] border border-[#C5DEC9] text-[#224B31] text-xs">
                  Preview at <strong>{adjusting.locationCode}</strong>: Available{' '}
                  <strong>{adjusting.available} → {previewAvailable}</strong> · On-Hand{' '}
                  <strong>{adjusting.onHand} → {previewOnHand}</strong>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" size="sm" disabled={adjSaving} onClick={() => setAdjusting(null)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm" isLoading={adjSaving} disabled={isReadOnly}>
                  Confirm Adjustment
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
