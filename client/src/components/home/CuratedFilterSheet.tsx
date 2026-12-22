import React from 'react';
import { X, Check, Star } from 'lucide-react';
import { useDialogA11y } from '@/hooks/useDialogA11y';
import { ShoeSize } from '@/types';

export type CuratedSort = 'featured' | 'price-asc' | 'price-desc' | 'rating' | 'discount' | 'newest';

export interface CuratedFiltersState {
  minPrice?: number;
  maxPrice?: number;
  sizes: ShoeSize[];
  brands: string[];
  colors: string[];
  minRating?: number;
  minDiscount?: number;
  inStockOnly: boolean;
  sort: CuratedSort;
}

export const EMPTY_CURATED_FILTERS: CuratedFiltersState = {
  sizes: [],
  brands: [],
  colors: [],
  inStockOnly: false,
  sort: 'featured',
};

export const PRICE_PRESETS: { label: string; min?: number; max?: number }[] = [
  { label: 'Under ₹1,500', max: 1499 },
  { label: '₹1,500 – ₹2,500', min: 1500, max: 2500 },
  { label: '₹2,500 – ₹4,000', min: 2500, max: 4000 },
  { label: 'Above ₹4,000', min: 4001 },
];

export const DISCOUNT_OPTIONS = [10, 30, 50, 60] as const;
export const RATING_OPTIONS = [4, 4.5] as const;
export const UK_SIZES: ShoeSize[] = ['UK 6', 'UK 7', 'UK 8', 'UK 9', 'UK 10', 'UK 11'];

interface CuratedFilterSheetProps {
  open: boolean;
  onClose: () => void;
  filters: CuratedFiltersState;
  onChange: (next: CuratedFiltersState) => void;
  onReset: () => void;
  matchCount: number;
  availableBrands: string[];
  availableColors: { name: string; hex: string }[];
  isV62: boolean;
}

export const CuratedFilterSheet: React.FC<CuratedFilterSheetProps> = ({
  open,
  onClose,
  filters,
  onChange,
  onReset,
  matchCount,
  availableBrands,
  availableColors,
  isV62,
}) => {
  const dialogRef = useDialogA11y<HTMLDivElement>(open, onClose);
  if (!open) return null;

  const toggleItem = <T,>(arr: T[], value: T): T[] =>
    arr.includes(value) ? arr.filter((x) => x !== value) : [...arr, value];

  const isPresetActive = (p: { min?: number; max?: number }) =>
    filters.minPrice === p.min && filters.maxPrice === p.max;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div
        className="absolute inset-0 bg-charcoal-950/60 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Filter curated collection"
        className={`relative z-10 w-full sm:max-w-lg max-h-[86vh] flex flex-col bg-white shadow-2xl border ${
          isV62
            ? 'rounded-t-[26px] sm:rounded-[26px] border-[#E5E8E3]'
            : 'rounded-t-sm sm:rounded-sm border-ivory-300'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#ECEEEB] shrink-0">
          <div>
            <h3 className="text-base sm:text-lg font-semibold text-[#181A18]">Filters &amp; Sort</h3>
            <p className="text-[11px] text-[#6E736D]">
              Showing {matchCount} matching {matchCount === 1 ? 'style' : 'styles'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close filters"
            className="w-8 h-8 rounded-full border border-[#E5E8E3] hover:bg-[#F3F5F2] flex items-center justify-center text-[#181A18] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Filter Sections */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5 no-scrollbar">
          {/* Price Range */}
          <div>
            <p className="text-[11px] uppercase tracking-wider font-semibold text-[#181A18] mb-2.5">
              Price Range
            </p>
            <div className="flex flex-wrap gap-2 mb-3">
              {PRICE_PRESETS.map((preset) => {
                const active = isPresetActive(preset);
                return (
                  <button
                    key={preset.label}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      onChange({
                        ...filters,
                        minPrice: active ? undefined : preset.min,
                        maxPrice: active ? undefined : preset.max,
                      })
                    }
                    className={`px-3 py-1.5 text-xs font-medium rounded-full border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#111311] text-white border-[#111311]'
                        : 'bg-[#F6F7F5] text-[#181A18] border-[#E5E8E3] hover:border-[#181A18]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="curated-min-price" className="block text-[10px] uppercase tracking-wider text-[#6E736D] mb-1">
                  Min (₹)
                </label>
                <input
                  id="curated-min-price"
                  type="number"
                  min={0}
                  inputMode="numeric"
                  placeholder="0"
                  value={filters.minPrice ?? ''}
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    const num = v === '' ? undefined : Math.max(0, Number(v));
                    onChange({ ...filters, minPrice: Number.isFinite(num as number) ? num : undefined });
                  }}
                  className="w-full px-3 py-2 text-base sm:text-xs rounded-xl border border-[#DCE0D9] bg-[#F8F9F7] text-[#181A18] focus:outline-none focus:border-[#111311]"
                />
              </div>
              <div>
                <label htmlFor="curated-max-price" className="block text-[10px] uppercase tracking-wider text-[#6E736D] mb-1">
                  Max (₹)
                </label>
                <input
                  id="curated-max-price"
                  type="number"
                  min={0}
                  inputMode="numeric"
                  placeholder="10000"
                  value={filters.maxPrice ?? ''}
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    const num = v === '' ? undefined : Math.max(0, Number(v));
                    onChange({ ...filters, maxPrice: Number.isFinite(num as number) ? num : undefined });
                  }}
                  className="w-full px-3 py-2 text-base sm:text-xs rounded-xl border border-[#DCE0D9] bg-[#F8F9F7] text-[#181A18] focus:outline-none focus:border-[#111311]"
                />
              </div>
            </div>
          </div>

          {/* Availability */}
          <div className="pt-4 border-t border-[#ECEEEB] flex items-center justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-wider font-semibold text-[#181A18]">
                Availability
              </p>
              <p className="text-xs text-[#6E736D]">Show only in-stock sizes ready to ship</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={filters.inStockOnly}
              aria-label="In stock only"
              onClick={() => onChange({ ...filters, inStockOnly: !filters.inStockOnly })}
              className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${
                filters.inStockOnly ? 'bg-[#3B664A]' : 'bg-[#D4D9D2]'
              }`}
            >
              <span
                className={`block w-4.5 h-4.5 rounded-full bg-white shadow-xs transition-transform absolute top-[3px] ${
                  filters.inStockOnly ? 'translate-x-[22px]' : 'translate-x-[3px]'
                }`}
              />
            </button>
          </div>

          {/* UK Sizes */}
          <div className="pt-4 border-t border-[#ECEEEB]">
            <p className="text-[11px] uppercase tracking-wider font-semibold text-[#181A18] mb-2.5">
              Size (UK)
            </p>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {UK_SIZES.map((size) => {
                const active = filters.sizes.includes(size);
                return (
                  <button
                    key={size}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChange({ ...filters, sizes: toggleItem(filters.sizes, size) })}
                    className={`py-2 text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#111311] text-white border-[#111311]'
                        : 'bg-[#F6F7F5] text-[#181A18] border-[#E5E8E3] hover:border-[#181A18]'
                    }`}
                  >
                    {size}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Discount */}
          <div className="pt-4 border-t border-[#ECEEEB]">
            <p className="text-[11px] uppercase tracking-wider font-semibold text-[#181A18] mb-2.5">
              Discount
            </p>
            <div className="flex flex-wrap gap-2">
              {DISCOUNT_OPTIONS.map((pct) => {
                const active = filters.minDiscount === pct;
                return (
                  <button
                    key={pct}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      onChange({ ...filters, minDiscount: active ? undefined : pct })
                    }
                    className={`px-3 py-1.5 text-xs font-medium rounded-full border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#2F6242] text-white border-[#2F6242]'
                        : 'bg-[#F6F7F5] text-[#181A18] border-[#E5E8E3] hover:border-[#2F6242]'
                    }`}
                  >
                    {pct}% or more
                  </button>
                );
              })}
            </div>
          </div>

          {/* Customer Rating */}
          <div className="pt-4 border-t border-[#ECEEEB]">
            <p className="text-[11px] uppercase tracking-wider font-semibold text-[#181A18] mb-2.5">
              Customer Ratings
            </p>
            <div className="flex flex-wrap gap-2">
              {RATING_OPTIONS.map((rating) => {
                const active = filters.minRating === rating;
                return (
                  <button
                    key={rating}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      onChange({ ...filters, minRating: active ? undefined : rating })
                    }
                    className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-full border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#111311] text-white border-[#111311]'
                        : 'bg-[#F6F7F5] text-[#181A18] border-[#E5E8E3] hover:border-[#181A18]'
                    }`}
                  >
                    <Star className={`w-3 h-3 ${active ? 'fill-white text-white' : 'fill-[#3B664A] text-[#3B664A]'}`} />
                    {rating} &amp; above
                  </button>
                );
              })}
            </div>
          </div>

          {/* Brands (dynamic from catalog) */}
          {availableBrands.length > 0 && (
            <div className="pt-4 border-t border-[#ECEEEB]">
              <p className="text-[11px] uppercase tracking-wider font-semibold text-[#181A18] mb-2.5">
                Brand
              </p>
              <div className="flex flex-wrap gap-2">
                {availableBrands.map((brand) => {
                  const active = filters.brands.includes(brand);
                  return (
                    <button
                      key={brand}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChange({ ...filters, brands: toggleItem(filters.brands, brand) })}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-full border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#111311] text-white border-[#111311]'
                          : 'bg-[#F6F7F5] text-[#181A18] border-[#E5E8E3] hover:border-[#181A18]'
                      }`}
                    >
                      {active && <Check className="w-3 h-3" />}
                      {brand}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Colors (dynamic from catalog) */}
          {availableColors.length > 0 && (
            <div className="pt-4 border-t border-[#ECEEEB]">
              <p className="text-[11px] uppercase tracking-wider font-semibold text-[#181A18] mb-2.5">
                Color
              </p>
              <div className="flex flex-wrap gap-2">
                {availableColors.map((color) => {
                  const active = filters.colors.includes(color.name);
                  return (
                    <button
                      key={color.name}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChange({ ...filters, colors: toggleItem(filters.colors, color.name) })}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-full border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#111311] text-white border-[#111311]'
                          : 'bg-[#F6F7F5] text-[#181A18] border-[#E5E8E3] hover:border-[#181A18]'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                        style={{ backgroundColor: color.hex }}
                        aria-hidden="true"
                      />
                      {color.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="flex items-center gap-3 px-5 py-3.5 border-t border-[#ECEEEB] bg-white sm:rounded-b-[26px] shrink-0">
          <button
            type="button"
            onClick={onReset}
            className="px-4 py-2.5 text-xs font-semibold rounded-full border border-[#D4D9D2] text-[#181A18] hover:bg-[#F3F5F2] transition-colors cursor-pointer"
          >
            Clear All
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 text-xs font-semibold rounded-full bg-[#111311] text-white hover:bg-[#2F6242] transition-colors cursor-pointer"
          >
            Show {matchCount} {matchCount === 1 ? 'Style' : 'Styles'}
          </button>
        </div>
      </div>
    </div>
  );
};
