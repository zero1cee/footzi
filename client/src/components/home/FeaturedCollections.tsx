import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { useProducts } from '@/hooks/useProducts';
import { Product } from '@/types';
import { optimizeImageUrl, buildImageSrcSet } from '@/lib/utils';
import { useSettingsStore } from '@/store/useSettingsStore';

const PASTEL_STYLES = [
  { bg: 'bg-[#EAF2EC]', badgeBg: 'bg-white text-[#234530]', title: 'text-[#182B1E]' },
  { bg: 'bg-[#F5EFE0]', badgeBg: 'bg-white text-[#6E5326]', title: 'text-[#2D2210]' },
  { bg: 'bg-[#E6EFF3]', badgeBg: 'bg-white text-[#2B4E5C]', title: 'text-[#16272E]' },
  { bg: 'bg-[#ECEAF6]', badgeBg: 'bg-white text-[#44407A]', title: 'text-[#222040]' },
];

const CATEGORIES = [
  {
    name: 'Performance Sports',
    subtitle: 'Lightweight runners, knit trainers & cushioned soles for daily motion',
    category: 'Sports',
    image: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=800&q=80',
  },
  {
    name: 'Minimal Court Sneakers',
    subtitle: 'Ultra-clean Italian Nappa leather with stitched cupsole',
    category: 'Sneakers',
    image: 'https://images.unsplash.com/photo-1560769629-975ec94e6a86?auto=format&fit=crop&w=800&q=80',
  },
  {
    name: 'Monk Straps & Oxfords',
    subtitle: 'Hand-burnished museum patina and solid brass buckles',
    category: 'Oxfords',
    image: 'https://images.unsplash.com/photo-1614252235316-8c857d38b5f4?auto=format&fit=crop&w=800&q=80',
  },
  {
    name: 'Sandstone Chelsea Boots',
    subtitle: 'Oiled water-resistant nubuck with shock-absorbing crepe soles',
    category: 'Boots',
    image: 'https://images.unsplash.com/photo-1638247025967-b4e38f787b76?auto=format&fit=crop&w=800&q=80',
  },
] as const;

const hasInStock = (p: Product): boolean => Boolean(p.variants?.some((v) => v.stock > 0));

export const FeaturedCollections: React.FC = () => {
  const storefrontTheme = useSettingsStore((s) => s.settings.storefrontTheme);
  const isV62 = storefrontTheme !== 'classic';
  const { data, isLoading } = useProducts({ limit: 100 });

  const categoryStats = useMemo(() => {
    const map = new Map<string, { count: number; inStockCount: number; coverImage?: string }>();
    const list: Product[] = data?.products ?? [];
    for (const p of list) {
      const inStock = hasInStock(p) ? 1 : 0;
      const existing = map.get(p.category);
      if (existing) {
        existing.count += 1;
        existing.inStockCount += inStock;
      } else {
        map.set(p.category, { count: 1, inStockCount: inStock, coverImage: p.images?.[0] });
      }
    }
    return map;
  }, [data]);

  return (
    <section className={isV62 ? 'py-12 md:py-16 bg-[#ECEEEB]' : 'py-16 md:py-24 bg-ivory-100 border-b border-ivory-200'}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-10">
          <div>
            <span className={`text-[11px] uppercase tracking-widest font-semibold block mb-1 ${isV62 ? 'text-[#3B664A]' : 'text-sand-600'}`}>
              Curated Architecture
            </span>
            <h2 className={`${isV62 ? 'text-2xl sm:text-4xl font-semibold text-[#181A18]' : 'font-serif text-3xl sm:text-4xl font-medium text-charcoal-950'}`}>
              Shop by Silhouette
            </h2>
          </div>
          <p className={`text-xs sm:text-sm max-w-md mt-2 md:mt-0 ${isV62 ? 'text-[#565B55]' : 'text-charcoal-500 font-light'}`}>
            Form follows function. Each category is engineered around anatomical lasts designed specifically for Indian feet.
          </p>
        </div>

        {/* 4-Column Responsive Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 sm:gap-6">
          {CATEGORIES.map((cat, idx) => {
            const stats = categoryStats.get(cat.category);
            const activeCount = stats?.count ?? 0;
            const inStockCount = stats?.inStockCount ?? 0;
            const isLoaded = Boolean(data) || !isLoading;
            const isUnavailable = isLoaded && activeCount === 0;
            const isOutOfStock = isLoaded && inStockCount === 0;
            const hideOnMobileTablet =
              isOutOfStock ||
              ((cat.category === 'Oxfords' || cat.category === 'Boots') && isLoading && !data);
            const cardImage = stats?.coverImage || cat.image;

            const badgeLabel =
              isLoading && !data
                ? 'Checking…'
                : activeCount === 0
                  ? '0 Available • Restocking'
                  : `${activeCount} ${activeCount === 1 ? 'Silhouette' : 'Silhouettes'}`;

            if (isV62) {
              const pastel = PASTEL_STYLES[idx % PASTEL_STYLES.length];
              return (
                <Link
                  key={cat.name}
                  to={`/shop?category=${cat.category}`}
                  className={`group rounded-[24px] p-5 ${pastel.bg} border border-black/5 shadow-[0_4px_20px_rgba(0,0,0,0.03)] hover:-translate-y-1 transition-all duration-300 ${
                    hideOnMobileTablet ? 'hidden lg:flex' : 'flex'
                  } flex-col justify-between gap-4`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-[10px] uppercase tracking-wider font-semibold px-2.5 py-1 rounded-full ${pastel.badgeBg}`}>
                      {badgeLabel}
                    </span>
                    <div className="w-8 h-8 rounded-full bg-[#111311] text-white group-hover:bg-[#3B664A] flex items-center justify-center transition-colors shrink-0">
                      <ArrowUpRight className="w-4 h-4" />
                    </div>
                  </div>

                  <div className="aspect-[4/3] w-full rounded-2xl bg-white/95 overflow-hidden flex items-center justify-center p-3">
                    <img
                      decoding="async"
                      loading="lazy"
                      width={480}
                      height={360}
                      src={optimizeImageUrl(cardImage, 480)}
                      srcSet={buildImageSrcSet(cardImage, [320, 480, 640])}
                      sizes="(max-width: 639px) 88vw, (max-width: 1023px) 44vw, 270px"
                      alt={cat.name}
                      className={`w-full h-full object-contain object-center mix-blend-multiply transition-transform duration-500 ${
                        isUnavailable ? 'opacity-45 grayscale' : 'group-hover:scale-105'
                      }`}
                    />
                  </div>

                  <div>
                    <h3 className={`text-lg font-semibold ${pastel.title}`}>{cat.name}</h3>
                    <p className="text-xs text-[#4A4E49] mt-1 line-clamp-2">
                      {isUnavailable ? 'Currently archived or awaiting restock from Agra atelier.' : cat.subtitle}
                    </p>
                  </div>
                </Link>
              );
            }

            return (
              <Link
                key={cat.name}
                to={`/shop?category=${cat.category}`}
                className={`group relative ${
                  hideOnMobileTablet ? 'hidden lg:flex' : 'flex'
                } flex-col h-96 rounded-xs overflow-hidden border border-ivory-300 bg-charcoal-900 shadow-sm`}
              >
                {/* Background Image */}
                <img
                  decoding="async"
                  loading="lazy"
                  width={480}
                  height={384}
                  src={optimizeImageUrl(cardImage, 480)}
                  srcSet={buildImageSrcSet(cardImage, [320, 480, 700])}
                  sizes="(max-width: 639px) 92vw, (max-width: 1023px) 45vw, 290px"
                  alt={cat.name}
                  className={`w-full h-full object-cover object-center transition-all duration-700 ease-out ${
                    isUnavailable
                      ? 'opacity-45 grayscale group-hover:scale-102'
                      : 'opacity-85 group-hover:scale-105 group-hover:opacity-95'
                  }`}
                />

                {/* Gradient Overlay */}
                <div className="absolute inset-0 bg-gradient-to-t from-charcoal-950/90 via-charcoal-950/30 to-transparent" />

                {/* Top Badge */}
                <div className="absolute top-4 left-4">
                  <span
                    className={`text-[10px] uppercase tracking-widest backdrop-blur-sm px-2.5 py-1 rounded-xs border ${
                      isUnavailable
                        ? 'text-charcoal-200 bg-charcoal-950/90 border-charcoal-600'
                        : 'text-ivory-100 bg-charcoal-900/80 border-charcoal-700'
                    }`}
                  >
                    {badgeLabel}
                  </span>
                </div>

                {/* Bottom Content */}
                <div className="absolute inset-x-0 bottom-0 p-6 flex flex-col justify-end text-ivory-50">
                  <div className="flex items-center justify-between">
                    <h3 className="font-serif text-xl font-medium tracking-wide group-hover:text-sand-300 transition-colors">
                      {cat.name}
                    </h3>
                    <div className="w-8 h-8 rounded-full bg-ivory-100/10 group-hover:bg-sand-400 group-hover:text-charcoal-950 flex items-center justify-center transition-all">
                      <ArrowUpRight className="w-4 h-4" />
                    </div>
                  </div>
                  <p className="text-xs text-ivory-300/80 mt-1 line-clamp-2 font-light">
                    {isUnavailable ? 'Currently archived or awaiting restock from Agra atelier.' : cat.subtitle}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>

      </div>
    </section>
  );
};
