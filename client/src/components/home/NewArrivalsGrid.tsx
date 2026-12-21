import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Loader2, Sparkles } from 'lucide-react';
import { useProducts } from '@/hooks/useProducts';
import { ProductCard } from '@/components/ui/ProductCard';
import { Button } from '@/components/ui/Button';
import { useSettingsStore } from '@/store/useSettingsStore';

const CATEGORIES = ['All', 'Sports', 'Sneakers', 'Oxfords', 'Boots', 'Slip-ons'] as const;

export const NewArrivalsGrid: React.FC = () => {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const storefrontTheme = useSettingsStore((s) => s.settings.storefrontTheme);
  const isV62 = storefrontTheme !== 'classic';

  // Share the homepage catalog query with HeroSection & FeaturedCollections so
  // initial load sends 1 product request instead of 2 and tab switches are instant.
  const { data, isLoading } = useProducts({ limit: 100 });

  // When the server responds with an empty list (e.g. all items archived), honour it faithfully.
  const displayedProducts = useMemo(() => {
    const all = data ? data.products ?? [] : [];
    const filtered = selectedCategory === 'All' ? all : all.filter((p) => p.category === selectedCategory);
    return filtered.slice(0, 12);
  }, [data, selectedCategory]);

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
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 sm:gap-5 mb-5 sm:mb-8 lg:mb-10">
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
                onClick={() => setSelectedCategory(cat)}
                className={
                  isV62
                    ? `px-3 sm:px-4 py-1.5 text-[11px] sm:text-xs font-medium rounded-full whitespace-nowrap shrink-0 transition-all ${
                        selectedCategory === cat
                          ? 'bg-[#111311] text-white'
                          : 'text-[#6E736D] hover:text-[#181A18] hover:bg-[#F3F5F2]'
                      }`
                    : `px-4 py-2.5 text-xs uppercase tracking-wider font-medium rounded-xs whitespace-nowrap shrink-0 transition-all ${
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

        {/* Product Grid */}
        {isLoading && !data ? (
          <div className="py-20 flex justify-center items-center">
            <Loader2 className={`w-8 h-8 animate-spin ${isV62 ? 'text-[#3B664A]' : 'text-sand-500'}`} />
          </div>
        ) : displayedProducts.length === 0 ? (
          <div
            className={`bg-white border p-12 text-center space-y-3 max-w-xl mx-auto shadow-sm ${
              isV62 ? 'border-[#E5E8E3]/80 rounded-[24px]' : 'border-ivory-200 rounded-xs'
            }`}
          >
            <Sparkles className={`w-8 h-8 mx-auto ${isV62 ? 'text-[#3B664A]' : 'text-sand-500'}`} />
            <h3 className={isV62 ? 'text-xl font-semibold text-[#181A18]' : 'font-serif text-xl font-medium text-charcoal-900'}>
              {selectedCategory === 'All'
                ? 'New silhouettes are being curated'
                : `No active ${selectedCategory.toLowerCase()} available right now`}
            </h3>
            <p className="text-xs text-charcoal-500 leading-relaxed">
              Our Agra atelier is preparing the next batch of handcrafted leather footwear.
            </p>
            {selectedCategory !== 'All' && (
              <div className="pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedCategory('All')}
                  className={isV62 ? '!rounded-full' : ''}
                >
                  View All Categories
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-5 lg:gap-8">
            {displayedProducts.map((product, index) => (
              <div key={product.id || product.slug} className={index >= 8 ? 'hidden lg:flex' : 'flex'}>
                <ProductCard product={product} compactMobile className="w-full" />
              </div>
            ))}
          </div>
        )}

        {/* View All Button */}
        {displayedProducts.length > 0 && (
          <div className="mt-7 sm:mt-10 lg:mt-14 text-center">
            <Link to="/shop">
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
    </section>
  );
};
