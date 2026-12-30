import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, Check, ExternalLink, Plus, Search, Smartphone, X } from 'lucide-react';
import { adminService } from '@/services/adminService';
import { normalizeProduct, storefrontView } from '@/services/productService';
import { useSettingsStore, writeCachedFeaturedIds } from '@/store/useSettingsStore';
import { formatINR, optimizeImageUrl } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import type { Product } from '@/types';

const inputClass =
  'w-full bg-white border border-[#DFE3DC] px-3.5 py-2.5 rounded-xl text-xs focus:outline-none focus:border-[#111311] disabled:opacity-60';

interface Props {
  token: string;
  isReadOnly: boolean;
  onMessage: (message: string) => void;
}

/** Dedicated Admin Control Deck screen for curating and ordering the homepage shoes (especially the 2x4 mobile/tablet grid). */
export const MobileTabletViewPanel: React.FC<Props> = ({ token, isReadOnly, onMessage }) => {
  const [selectedIds, setSelectedIds] = useState<string[] | null>(null);
  const [initialIds, setInitialIds] = useState<string[]>([]);
  const [catalog, setCatalog] = useState<Product[]>([]);
  const [knownProducts, setKnownProducts] = useState<Record<string, Product>>({});
  const [catalogTotal, setCatalogTotal] = useState<number>(0);
  const [hasServerSearch, setHasServerSearch] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const fetchCatalog = useCallback(async (search = '') => {
    setLoadingCatalog(true);
    setCatalogError(null);
    const trimmed = search.trim();
    try {
      const qs = new URLSearchParams({ limit: '100' });
      if (trimmed) qs.set('search', trimmed);
      const res = await fetch(`/api/products?${qs.toString()}`);
      if (!res.ok) throw new Error('Could not load existing shoes from the server.');
      const data = await res.json();
      const loaded: Product[] = (data.products ?? []).map((p: any) => storefrontView(normalizeProduct(p)));
      setCatalog(loaded);
      setHasServerSearch(Boolean(trimmed));
      setKnownProducts((prev) => {
        const next = { ...prev };
        for (const p of loaded) {
          const id = p.id || (p as any)._id;
          if (id) next[id] = p;
        }
        return next;
      });
      setCatalogTotal(typeof data.total === 'number' ? data.total : loaded.length);
    } catch (err: any) {
      setCatalogError(err.message || 'Could not load existing shoes.');
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([adminService.getSettings(token), fetchCatalog()])
      .then(([s]) => {
        if (!active) return;
        const ids = Array.isArray(s?.featuredProductIds) ? [...new Set<string>(s.featuredProductIds)].slice(0, 8) : [];
        setSelectedIds(ids);
        setInitialIds(ids);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Could not load Mobile/Tablet View settings.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, fetchCatalog]);

  if (loading || selectedIds === null) {
    return error ? (
      <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-2xl">
        {error}
      </div>
    ) : (
      <p role="status" className="text-xs text-charcoal-500 py-10 text-center">
        Loading Mobile/Tablet View…
      </p>
    );
  }

  const toggleShoe = (id: string) => {
    if (isReadOnly) return;
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter((x) => x !== id));
    } else if (selectedIds.length < 8) {
      setSelectedIds([...selectedIds, id]);
    }
  };

  const moveShoe = (index: number, delta: -1 | 1) => {
    if (isReadOnly) return;
    const target = index + delta;
    if (target < 0 || target >= selectedIds.length) return;
    const next = [...selectedIds];
    [next[index], next[target]] = [next[target], next[index]];
    setSelectedIds(next);
  };

  const save = async () => {
    if (isReadOnly) return;
    setError(null);
    setSaving(true);
    try {
      const res = await adminService.updateSettings({ featuredProductIds: selectedIds }, token);
      const savedIds = Array.isArray(res.settings?.featuredProductIds)
        ? [...new Set<string>(res.settings.featuredProductIds)].slice(0, 8)
        : selectedIds;
      setSelectedIds(savedIds);
      setInitialIds(savedIds);
      writeCachedFeaturedIds(savedIds);
      useSettingsStore.setState((state) => ({
        settings: { ...state.settings, ...res.settings, featuredProductIds: savedIds },
      }));
      onMessage(
        savedIds.length === 0
          ? 'Mobile/Tablet View reset to automatic catalog order.'
          : `Mobile/Tablet View saved (${savedIds.length} ${savedIds.length === 1 ? 'shoe' : 'shoes'}).`
      );
    } catch (err: any) {
      setError(err.message || 'Could not save Mobile/Tablet View.');
    } finally {
      setSaving(false);
    }
  };

  const catalogById = new Map<string, Product>(Object.entries(knownProducts));
  const unavailableIds =
    !hasServerSearch && catalogTotal <= catalog.length && !catalogSearch.trim()
      ? selectedIds.filter((id) => !catalogById.has(id))
      : [];
  const isDirty =
    selectedIds.length !== initialIds.length || selectedIds.some((id, idx) => id !== initialIds[idx]);
  const isOutOfStock = (p: Product) =>
    Array.isArray(p.variants) && p.variants.length > 0 && !p.variants.some((v) => v.stock > 0);
  const filteredCatalog = catalog.filter((p) => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return true;
    return p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
  });

  return (
    <div className="bg-white p-4 sm:p-6 lg:p-8 rounded-[24px] border border-[#E5E8E3]/80 shadow-[0_4px_24px_rgba(0,0,0,0.03)] space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#ECEEEB] pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="w-8 h-8 rounded-xl bg-[#EAF2EC] text-[#2F6242] flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4" aria-hidden="true" />
            </span>
            <h3 className="text-lg font-semibold text-[#181A18]">Mobile/Tablet View</h3>
            <span className="text-[10px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#F6F7F5] border border-[#DFE3DC] text-[#3F443E]">
              {selectedIds.length === 0 ? 'Auto order' : `${selectedIds.length} / 8 selected`}
            </span>
          </div>
          <p className="text-xs text-charcoal-500">
            Choose up to 8 existing shoes and their exact order for the homepage Curated Collection grid (2 per row on mobile &amp; tablet; shown first on desktop, with #1 starring in the Hero card).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full border border-[#DFE3DC] bg-white text-xs font-medium text-[#181A18] hover:bg-[#F5F7F4] transition-colors"
          >
            <span>View storefront</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
          {selectedIds.length > 0 && !isReadOnly && (
            <Button type="button" variant="outline" size="sm" onClick={() => setSelectedIds([])}>
              Reset to auto
            </Button>
          )}
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={isReadOnly || !isDirty}
            isLoading={saving}
            onClick={() => void save()}
          >
            Save layout
          </Button>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-2xl">
          {error}
        </div>
      )}
      {isReadOnly && (
        <p className="text-[11px] text-charcoal-500">The read-only demo can preview this layout but not save changes.</p>
      )}

      {/* Status & stale cleanup bar */}
      <div className="p-3.5 bg-[#F6F7F5] border border-[#DFE3DC] rounded-2xl text-xs text-charcoal-700 flex flex-wrap items-center justify-between gap-2">
        <span>
          {selectedIds.length === 0 ? (
            'Currently showing automatic catalog order (first 8 active shoes on mobile/tablet).'
          ) : (
            <>
              Showing <strong>{selectedIds.length}</strong> particular {selectedIds.length === 1 ? 'shoe' : 'shoes'} on the mobile/tablet homepage.
            </>
          )}
          {isDirty && (
            <span className="ml-1.5 font-semibold text-[#3B664A]">
              Unsaved changes — click Save layout to publish live.
            </span>
          )}
        </span>
        {unavailableIds.length > 0 && !isReadOnly && (
          <button
            type="button"
            onClick={() => setSelectedIds(selectedIds.filter((id) => !unavailableIds.includes(id)))}
            className="text-[11px] font-semibold text-red-700 underline hover:text-red-900 shrink-0"
          >
            Remove {unavailableIds.length} unavailable
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Live 2-column Mobile/Tablet Preview + Reorder List */}
        <div className="xl:col-span-5 space-y-5">
          <div className="p-4 bg-[#ECEEEB] border border-[#DCE0D9] rounded-[22px] space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-[11px] uppercase tracking-wider font-semibold text-[#181A18]">
                Live Mobile / Tablet Preview
              </p>
              <span className="text-[10px] text-[#565B55] font-medium">2 shoes per row</span>
            </div>
            {selectedIds.length === 0 ? (
              <div className="bg-white border border-dashed border-[#C5CBC3] rounded-2xl p-6 text-center text-xs text-charcoal-500">
                Select shoes from the list to preview your custom homepage lineup.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                {selectedIds.map((id, idx) => {
                  const p = catalogById.get(id);
                  return (
                    <div key={`prev-${id}`} className="bg-white border border-[#E5E8E3] rounded-[16px] p-2 space-y-1.5">
                      <div className="aspect-square rounded-[12px] bg-[#F4F6F3] flex items-center justify-center overflow-hidden relative">
                        <span className="absolute top-1.5 left-1.5 text-[9px] font-bold bg-[#111311] text-white px-1.5 py-0.5 rounded-full">
                          #{idx + 1}
                        </span>
                        {p?.images?.[0] && (
                          <img
                            src={optimizeImageUrl(p.images[0], 200)}
                            alt=""
                            className="w-full h-full object-contain p-1.5 mix-blend-multiply"
                          />
                        )}
                      </div>
                      <p className="text-[11px] font-semibold text-[#181A18] truncate">{p ? p.name : 'Removed'}</p>
                      {p && <p className="text-[10px] font-medium text-[#2F6242]">{formatINR(p.price)}</p>}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {selectedIds.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-charcoal-700">
                Selected display order ({selectedIds.length} / 8)
              </p>
              <div className="space-y-1.5">
                {selectedIds.map((id, idx) => {
                  const p = catalogById.get(id);
                  const soldOut = p ? isOutOfStock(p) : false;
                  return (
                    <div
                      key={id}
                      className="flex items-center gap-2.5 bg-[#F6F7F5] border border-[#DFE3DC] rounded-xl px-2.5 py-2"
                    >
                      <span className="w-6 text-[11px] font-bold text-[#3B664A] shrink-0 text-center">#{idx + 1}</span>
                      {p?.images?.[0] ? (
                        <img
                          src={optimizeImageUrl(p.images[0], 120)}
                          alt=""
                          className="w-9 h-9 rounded-lg object-contain bg-white border border-[#E5E8E3] shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-lg bg-[#E3E7E1] shrink-0" />
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <p className="text-xs font-semibold text-[#181A18] truncate">
                            {p ? p.name : `Unavailable shoe (${id.slice(-6)})`}
                          </p>
                          {soldOut && (
                            <span className="text-[9px] uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                              Out of stock
                            </span>
                          )}
                        </div>
                        {p && (
                          <p className="text-[10px] text-charcoal-500">
                            {p.category} · {formatINR(p.price)}
                            {idx === 0 ? ' · Desktop Hero #1' : ''}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          aria-label={`Move ${p?.name || id} up`}
                          disabled={isReadOnly || idx === 0}
                          onClick={() => moveShoe(idx, -1)}
                          className="p-1.5 rounded-lg bg-white border border-[#DFE3DC] hover:bg-[#ECEEEB] disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${p?.name || id} down`}
                          disabled={isReadOnly || idx === selectedIds.length - 1}
                          onClick={() => moveShoe(idx, 1)}
                          className="p-1.5 rounded-lg bg-white border border-[#DFE3DC] hover:bg-[#ECEEEB] disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${p?.name || id} from homepage`}
                          disabled={isReadOnly}
                          onClick={() => toggleShoe(id)}
                          className="p-1.5 rounded-lg bg-white border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-30"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right: Existing Catalog Shoe Picker */}
        <div className="xl:col-span-7 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-charcoal-700">
              Choose from existing shoes
            </p>
            <span className="text-[10px] text-charcoal-500">
              {filteredCatalog.length} shown{catalogTotal > catalog.length ? ` of ${catalogTotal}` : ''}
            </span>
          </div>

          <div className="flex gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-charcoal-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Search existing shoes for homepage"
                placeholder="Search existing shoes by name or category…"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                className={`${inputClass} pl-8`}
              />
            </div>
            {catalogTotal > catalog.length && (
              <Button type="button" variant="outline" size="sm" onClick={() => void fetchCatalog(catalogSearch)}>
                Search server
              </Button>
            )}
          </div>

          {catalogError && (
            <div role="alert" className="p-2.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">
              {catalogError}
            </div>
          )}

          {loadingCatalog ? (
            <p className="text-xs text-charcoal-500 py-8 text-center">Loading catalog shoes…</p>
          ) : filteredCatalog.length === 0 ? (
            <p className="text-xs text-charcoal-500 py-8 text-center">No matching active shoes found.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[34rem] overflow-y-auto pr-1">
              {filteredCatalog.map((p) => {
                const id = p.id || (p as any)._id;
                const isSelected = selectedIds.includes(id);
                const position = isSelected ? selectedIds.indexOf(id) + 1 : null;
                const isFull = selectedIds.length >= 8 && !isSelected;
                const soldOut = isOutOfStock(p);
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={isReadOnly || isFull}
                    onClick={() => toggleShoe(id)}
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-all disabled:opacity-45 ${
                      isSelected
                        ? 'bg-[#EAF2EC] border-[#3B664A] text-[#181A18]'
                        : 'bg-white border-[#DFE3DC] hover:border-[#111311]'
                    }`}
                  >
                    {p.images?.[0] && (
                      <img
                        src={optimizeImageUrl(p.images[0], 120)}
                        alt=""
                        className="w-11 h-11 rounded-lg object-contain bg-[#F4F6F3] shrink-0"
                      />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <p className="text-xs font-semibold text-[#181A18] truncate">{p.name}</p>
                        {soldOut && (
                          <span className="text-[9px] uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                            Sold out
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-charcoal-500">
                        {p.category} · {formatINR(p.price)}
                        {position !== null ? ` · Position #${position}` : ''}
                      </p>
                    </div>
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                        isSelected ? 'bg-[#3B664A] text-white' : 'bg-[#ECEEEB] text-[#181A18]'
                      }`}
                      aria-hidden="true"
                    >
                      {isSelected ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
