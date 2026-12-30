import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpDown, Loader2, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { useProducts } from '@/hooks/useProducts';
import { ProductCard } from '@/components/ui/ProductCard';
import { Button } from '@/components/ui/Button';
import { useSettingsStore } from '@/store/useSettingsStore';
import {
  CuratedFilterSheet,
  CuratedFiltersState,
  CuratedSort,
  EMPTY_CURATED_FILTERS,
} from './CuratedFilterSheet';

const CATEGORIES = ['All', 'Sports', 'Sneakers', 'Oxfords', 'Boots', 'Slip-ons'] as const;

const SORT_LABELS: { value: CuratedSort; label: string }[] = [
  { value: 'featured', label: 'Featured' },
  { value: 'price-asc', label: 'Price: Low to High' },
  { value: 'price-desc', label: 'Price: High to Low' },
  { value: 'rating', label: 'Top Rated' },
  { value: 'discount', label: 'Biggest Discount' },
  { value: 'newest', label: 'Newest First' },
];

export const NewArrivalsGrid: React.FC = () => {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [filters, setFilters] = useState<CuratedFiltersState>(EMPTY_CURATED_FILTERS);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const storefrontTheme = useSettingsStore((s) => s.settings.storefrontTheme);
  const featuredProductIds = useSettingsStore((s) => s.settings.featuredProductIds);
  const isV62 = storefrontTheme !== 'classic';

  // Share the homepage catalog query with HeroSection & FeaturedCollections so
  // initial load sends 1 product request instead of 2 and filter switches are instant.
  const { data, isLoading } = useProducts({ limit: 100 });

  const allProducts = data ? data.products ?? [] : [];

  // Derive brands and colors dynamically from live catalog products
  const { availableBrands, availableColors } = useMemo(() => {
    const brandSet = new Set<string>();
    const colorMap = new Map<string, string>();
    for (const p of allProducts) {
      if (p.brand) brandSet.add(p.brand);
      for (const c of p.colors ?? []) {
        if (c.name && !colorMap.has(c.name)) {
          colorMap.set(c.name, c.hex || '#181A18');
        }
      }
    }
    return {
      availableBrands: Array.from(brandSet).sort((a, b) => a.localeCompare(b)),
      availableColors: Array.from(colorMap.entries())
        .map(([name, hex]) => ({ name, hex }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
  }, [allProducts]);

  // Apply category, Flipkart-style filters, and sorting instantaneously
  const filteredProducts = useMemo(() => {
    let list = selectedCategory === 'All' ? allProducts : allProducts.filter((p) => p.category === selectedCategory);

    if (filters.minPrice !== undefined) {
      list = list.filter((p) => p.price >= filters.minPrice!);
    }
    if (filters.maxPrice !== undefined) {
      list = list.filter((p) => p.price <= filters.maxPrice!);
    }
    if (filters.sizes.length > 0) {
      list = list.filter((p) =>
        p.variants?.some(
          (v) =>
            filters.sizes.includes(v.size) &&
            (!filters.inStockOnly || v.stock > 0)
        )
      );
    } else if (filters.inStockOnly) {
      list = list.filter((p) => p.variants?.some((v) => v.stock > 0));
    }
    if (filters.brands.length > 0) {
      list = list.filter((p) => filters.brands.includes(p.brand));
    }
    if (filters.colors.length > 0) {
      list = list.filter((p) =>
        p.colors?.some((c) => filters.colors.includes(c.name))
      );
    }
    if (filters.minDiscount !== undefined) {
      list = list.filter((p) => (p.discountPercent ?? 0) >= filters.minDiscount!);
    }
    if (filters.minRating !== undefined) {
      list = list.filter((p) => (p.rating ?? 0) >= filters.minRating!);
    }

    const sorted = [...list];
    if (filters.sort === 'price-asc') sorted.sort((a, b) => a.price - b.price);
    else if (filters.sort === 'price-desc') sorted.sort((a, b) => b.price - a.price);
    else if (filters.sort === 'rating') sorted.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    else if (filters.sort === 'discount') sorted.sort((a, b) => (b.discountPercent ?? 0) - (a.discountPercent ?? 0));
    else if (filters.sort === 'newest') {
      sorted.sort((a, b) => (b.badge === 'New Arrival' ? 1 : 0) - (a.badge === 'New Arrival' ? 1 : 0));
    }
    return sorted;
  }, [allProducts, selectedCategory, filters]);

  const { displayedProducts, customMobileLimit } = useMemo(() => {
    const customIds = Array.from(new Set((featuredProductIds ?? []).filter(Boolean))).slice(0, 8);
    const isDefaultView =
      selectedCategory === 'All' &&
      filters.sort === 'featured' &&
      filters.minPrice === undefined &&
      filters.maxPrice === undefined &&
      filters.sizes.length === 0 &&
      filters.brands.length === 0 &&
      filters.colors.length === 0 &&
      filters.minDiscount === undefined &&
      filters.minRating === undefined &&
      !filters.inStockOnly;

    if (isDefaultView && customIds.length > 0) {
      const byId = new Map(filteredProducts.map((p) => [p.id || (p as any)._id, p]));
      const picked = customIds
        .map((id) => byId.get(id))
        .filter((p): p is NonNullable<typeof p> => Boolean(p));
      if (picked.length > 0) {
        const pickedSet = new Set(picked.map((p) => p.id || (p as any)._id));
        const rest = filteredProducts.filter((p) => !pickedSet.has(p.id || (p as any)._id));
        return {
          displayedProducts: [...picked, ...rest].slice(0, 12),
          customMobileLimit: Math.min(8, picked.length),
        };
      }
    }
    return {
      displayedProducts: filteredProducts.slice(0, 12),
      customMobileLimit: 8,
    };
  }, [filteredProducts, featuredProductIds, selectedCategory, filters]);

  const activeFilterCount =
    (filters.minPrice !== undefined || filters.maxPrice !== undefined ? 1 : 0) +
    filters.sizes.length +
    filters.brands.length +
    filters.colors.length +
    (filters.minDiscount !== undefined ? 1 : 0) +
    (filters.minRating !== undefined ? 1 : 0) +
    (filters.inStockOnly ? 1 : 0);

  const hasAnyFilter = activeFilterCount > 0 || filters.sort !== 'featured';

  const resetAllFilters = () => setFilters(EMPTY_CURATED_FILTERS);

  // Forward selected filters cleanly into /shop when tapping "Explore All Footwear Styles"
  const exploreHref = useMemo(() => {
    const q = new URLSearchParams();
    if (selectedCategory !== 'All') q.set('category', selectedCategory);
    if (filters.minPrice !== undefined) q.set('minPrice', String(filters.minPrice));
    if (filters.maxPrice !== undefined) q.set('maxPrice', String(filters.maxPrice));
    if (filters.sizes.length === 1) q.set('size', filters.sizes[0]);
    if (filters.brands.length === 1) q.set('brand', filters.brands[0]);
    if (filters.colors.length === 1) q.set('color', filters.colors[0]);
    if (filters.minDiscount !== undefined) q.set('minDiscount', String(filters.minDiscount));
    if (filters.minRating !== undefined) q.set('minRating', String(filters.minRating));
    if (filters.inStockOnly) q.set('inStockOnly', 'true');
    if (filters.sort !== 'featured') q.set('sort', filters.sort);
    const qs = q.toString();
    return qs ? `/shop?${qs}` : '/shop';
  }, [selectedCategory, filters]);

  const under1500Active = filters.minPrice === undefined && filters.maxPrice === 1499;
  const midPriceActive = filters.minPrice === 1500 && filters.maxPrice === 2500;
  const topRatedActive = filters.minRating === 4;
  const fiftyOffActive = filters.minDiscount === 50;

  return (
    <section
      className={
        isV62
          ? 'pt-5 pb-10 sm:py-10 lg:py-16 bg-[#ECEEEB]'
          : 'pt-6 pb-12 sm:py-12 lg:py-24 bg-ivory-100 border-b border-ivory-200'
      }
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        {/* Section Header with Category Tabs */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 sm:gap-5 mb-3.5 sm:mb-4">
          <div>
            <span className={`text-[11px] uppercase tracking-widest font-semibold block mb-1 ${isV62 ? 'text-[#3B664A]' : 'text-sand-600'}`}>
              Seasonal Releases
            </span>
            <h2 className={isV62 ? 'text-2xl sm:text-4xl font-semibold text-[#181A18]' : 'font-serif text-3xl sm:text-4xl font-medium text-charcoal-950'}>
              The Curated Collection
            </h2>
          </div>

          {/* Filter Tabs */}
          <div
            className={`flex items-center max-w-full overflow-x-auto no-scrollbar ${
              isV62
                ? 'bg-white p-1 sm:p-1.5 rounded-full border border-[#E5E8E3] shadow-xs gap-1'
                : 'border-b md:border-b-0 border-ivory-300 pb-2 md:pb-0 gap-2'
            }`}
          >
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={
                  isV62
                    ? `px-3 sm:px-4 py-1.5 text-[11px] sm:text-xs font-medium rounded-full whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                        selectedCategory === cat
                          ? 'bg-[#111311] text-white'
                          : 'text-[#565B55] hover:text-[#181A18] hover:bg-[#F3F5F2]'
                      }`
                    : `px-4 py-2.5 text-xs uppercase tracking-wider font-medium rounded-xs whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                        selectedCategory === cat
                          ? 'bg-charcoal-900 text-ivory-50 shadow-sm'
                          : 'bg-ivory-200 text-charcoal-700 hover:bg-ivory-300 hover:text-charcoal-900'
                      }`
                }
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Flipkart / Premium Storefront Filter & Sort Strip */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 mb-4 sm:mb-6 lg:mb-8">
          <button
            type="button"
            onClick={() => setFilterSheetOpen(true)}
            aria-label={`Open filters${activeFilterCount > 0 ? ` (${activeFilterCount} active)` : ''}`}
            className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 sm:py-2 text-[11px] sm:text-xs font-semibold rounded-full border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeFilterCount > 0
                ? 'bg-[#111311] text-white border-[#111311]'
                : 'bg-white text-[#181A18] border-[#DCE0D9] hover:border-[#181A18]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filters</span>
            {activeFilterCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold rounded-full bg-[#98C19F] text-[#0E1A12]">
                {activeFilterCount}
              </span>
            )}
          </button>

          <label className="relative inline-flex items-center shrink-0">
            <ArrowUpDown className="w-3.5 h-3.5 text-[#5E635D] absolute left-3 pointer-events-none" aria-hidden="true" />
            <span className="sr-only">Sort footwear</span>
            <select
              aria-label="Sort footwear"
              value={filters.sort}
              onChange={(e) => setFilters({ ...filters, sort: e.target.value as CuratedSort })}
              className="pl-8 pr-6 py-1.5 sm:py-2 text-[11px] sm:text-xs font-medium rounded-full border border-[#DCE0D9] bg-white text-[#181A18] focus:outline-none focus:border-[#111311] cursor-pointer appearance-none"
            >
              {SORT_LABELS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <span className="h-5 w-px bg-[#D4D9D2] shrink-0 mx-0.5" aria-hidden="true" />

          <button
            type="button"
            aria-pressed={under1500Active}
            onClick={() =>
              setFilters({
                ...filters,
                minPrice: undefined,
                maxPrice: under1500Active ? undefined : 1499,
              })
            }
            className={`px-3 py-1.5 sm:py-2 text-[11px] sm:text-xs font-medium rounded-full border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              under1500Active
                ? 'bg-[#2F6242] text-white border-[#2F6242]'
                : 'bg-white text-[#3F443E] border-[#DCE0D9] hover:border-[#181A18]'
            }`}
          >
            Under ₹1,500
          </button>

          <button
            type="button"
            aria-pressed={midPriceActive}
            onClick={() =>
              setFilters({
                ...filters,
                minPrice: midPriceActive ? undefined : 1500,
                maxPrice: midPriceActive ? undefined : 2500,
              })
            }
            className={`px-3 py-1.5 sm:py-2 text-[11px] sm:text-xs font-medium rounded-full border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              midPriceActive
                ? 'bg-[#2F6242] text-white border-[#2F6242]'
                : 'bg-white text-[#3F443E] border-[#DCE0D9] hover:border-[#181A18]'
            }`}
          >
            ₹1,500 – ₹2,500
          </button>

          <button
            type="button"
            aria-pressed={topRatedActive}
            onClick={() =>
              setFilters({
                ...filters,
                minRating: topRatedActive ? undefined : 4,
              })
            }
            className={`px-3 py-1.5 sm:py-2 text-[11px] sm:text-xs font-medium rounded-full border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              topRatedActive
                ? 'bg-[#2F6242] text-white border-[#2F6242]'
                : 'bg-white text-[#3F443E] border-[#DCE0D9] hover:border-[#181A18]'
            }`}
          >
            4★ &amp; above
          </button>

          <button
            type="button"
            aria-pressed={fiftyOffActive}
            onClick={() =>
              setFilters({
                ...filters,
                minDiscount: fiftyOffActive ? undefined : 50,
              })
            }
            className={`px-3 py-1.5 sm:py-2 text-[11px] sm:text-xs font-medium rounded-full border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              fiftyOffActive
                ? 'bg-[#2F6242] text-white border-[#2F6242]'
                : 'bg-white text-[#3F443E] border-[#DCE0D9] hover:border-[#181A18]'
            }`}
          >
            50%+ Off
          </button>

          <button
            type="button"
            aria-pressed={filters.inStockOnly}
            onClick={() => setFilters({ ...filters, inStockOnly: !filters.inStockOnly })}
            className={`px-3 py-1.5 sm:py-2 text-[11px] sm:text-xs font-medium rounded-full border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              filters.inStockOnly
                ? 'bg-[#2F6242] text-white border-[#2F6242]'
                : 'bg-white text-[#3F443E] border-[#DCE0D9] hover:border-[#181A18]'
            }`}
          >
            In Stock
          </button>

          {hasAnyFilter && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold text-[#8E3B2E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" /> Clear
            </button>
          )}
        </div>

        {/* Product Grid */}
        {isLoading && !data ? (
          <div className="py-20 flex justify-center items-center">
            <Loader2 className={`w-8 h-8 animate-spin ${isV62 ? 'text-[#3B664A]' : 'text-sand-500'}`} />
          </div>
        ) : displayedProducts.length === 0 ? (
          <div
            className={`bg-white border p-10 sm:p-12 text-center space-y-3 max-w-xl mx-auto shadow-sm ${
              isV62 ? 'border-[#E5E8E3]/80 rounded-[24px]' : 'border-ivory-200 rounded-xs'
            }`}
          >
            <Sparkles className={`w-8 h-8 mx-auto ${isV62 ? 'text-[#3B664A]' : 'text-sand-500'}`} />
            <h3 className={isV62 ? 'text-xl font-semibold text-[#181A18]' : 'font-serif text-xl font-medium text-charcoal-900'}>
              {hasAnyFilter
                ? 'No footwear matches these filters'
                : selectedCategory === 'All'
                  ? 'New silhouettes are being curated'
                  : `No active ${selectedCategory.toLowerCase()} available right now`}
            </h3>
            <p className="text-xs text-charcoal-500 leading-relaxed">
              {hasAnyFilter
                ? 'Try widening your price range, clearing a size or brand filter, or browsing all categories.'
                : 'Our Agra atelier is preparing the next batch of handcrafted leather footwear.'}
            </p>
            {(selectedCategory !== 'All' || hasAnyFilter) && (
              <div className="pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSelectedCategory('All');
                    resetAllFilters();
                  }}
                  className={isV62 ? '!rounded-full' : ''}
                >
                  {hasAnyFilter ? 'Reset Filters' : 'View All Categories'}
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-5 lg:gap-8">
            {displayedProducts.map((product, index) => (
              <div key={product.id || product.slug} className={index >= customMobileLimit ? 'hidden lg:flex' : 'flex'}>
                <ProductCard product={product} compactMobile priority={index < 2} className="w-full" />
              </div>
            ))}
          </div>
        )}

        {/* View All Button */}
        {displayedProducts.length > 0 && (
          <div className="mt-7 sm:mt-10 lg:mt-14 text-center">
            <Link to={exploreHref}>
              <Button
                variant="outline"
                size="lg"
                className={`gap-2 ${
                  isV62 ? '!rounded-full !bg-white !border-[#D4D9D2] hover:!bg-[#111311] hover:!text-white hover:!border-[#111311]' : ''
                }`}
              >
                Explore All Footwear Styles <ArrowRight className="w-4 h-4" />
              </Button>
            </Link>
          </div>
        )}
      </div>

      <CuratedFilterSheet
        open={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        filters={filters}
        onChange={setFilters}
        onReset={resetAllFilters}
        matchCount={filteredProducts.length}
        availableBrands={availableBrands}
        availableColors={availableColors}
        isV62={isV62}
      />
    </section>
  );
};
