import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { useProducts } from '@/hooks/useProducts';
import { Product } from '@/types';
import { optimizeImageUrl } from '@/lib/utils';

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

export const FeaturedCollections: React.FC = () => {
  const { data, isLoading } = useProducts({ limit: 100 });

  const categoryStats = useMemo(() => {
    const map = new Map<string, { count: number; coverImage?: string }>();
    const list: Product[] = data?.products ?? [];
    for (const p of list) {
      const existing = map.get(p.category);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(p.category, { count: 1, coverImage: p.images?.[0] });
      }
    }
    return map;
  }, [data]);

  return (
    <section className="py-16 md:py-24 bg-ivory-100 border-b border-ivory-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-12">
          <div>
            <span className="text-[11px] uppercase tracking-widest text-sand-600 font-semibold block mb-1">
              Curated Architecture
            </span>
            <h2 className="font-serif text-3xl sm:text-4xl font-medium text-charcoal-950">
              Shop by Silhouette
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-charcoal-500 max-w-md mt-2 md:mt-0 font-light">
            Form follows function. Each category is engineered around anatomical lasts designed specifically for Indian feet.
          </p>
        </div>

        {/* 4-Column Responsive Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {CATEGORIES.map((cat) => {
            const stats = categoryStats.get(cat.category);
            const activeCount = stats?.count ?? 0;
            const isLoaded = Boolean(data) || !isLoading;
            const isUnavailable = isLoaded && activeCount === 0;
            const cardImage = stats?.coverImage || cat.image;

            const badgeLabel =
              isLoading && !data
                ? 'Checking…'
                : activeCount === 0
                  ? '0 Available • Restocking'
                  : `${activeCount} ${activeCount === 1 ? 'Silhouette' : 'Silhouettes'}`;

            return (
              <Link
                key={cat.name}
                to={`/shop?category=${cat.category}`}
                className="group relative flex flex-col h-96 rounded-xs overflow-hidden border border-ivory-300 bg-charcoal-900 shadow-sm"
              >
                {/* Background Image */}
                <img
                  decoding="async"
                  loading="lazy"
                  src={optimizeImageUrl(cardImage, 700)}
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
