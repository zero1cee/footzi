import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useProducts } from '@/hooks/useProducts';
import { formatINR, optimizeImageUrl, buildImageSrcSet } from '@/lib/utils';
import type { Product } from '@/types';

const FALLBACK_HERO_IMG =
  'https://images.unsplash.com/photo-1614252235316-8c857d38b5f4?auto=format&fit=crop&w=1200&q=85';

interface ShowcaseProps {
  variant: 'bento' | 'dark_drop';
  shoes: Product[];
}

const V62HeroShowcaseCard: React.FC<ShowcaseProps> = ({ variant, shoes }) => {
  const [activeIdx, setActiveIdx] = useState(0);
  const dark = variant === 'dark_drop';
  const activeShoe = shoes[activeIdx] ?? shoes[0];
  const heroImage = activeShoe?.images?.[0] || FALLBACK_HERO_IMG;
  const altShoe = shoes.length > 1 ? shoes[(activeIdx + 1) % shoes.length] : undefined;

  return (
    <div
      className={
        dark
          ? 'bg-[#1D221D] border border-[#2C332C] rounded-[24px] p-4 sm:p-5 space-y-3 sm:space-y-4'
          : 'bg-white rounded-[24px] sm:rounded-[28px] p-4 sm:p-5 lg:p-6 border border-[#E5E8E3]/80 shadow-[0_4px_24px_rgba(0,0,0,0.03)] lg:rotate-[0.6deg] hover:rotate-0 transition-transform duration-300 flex flex-col justify-between gap-3 sm:gap-4 relative h-full'
      }
    >
      <Link
        to={activeShoe ? `/product/${activeShoe.slug}` : '/shop'}
        className="flex items-center justify-between gap-2 group focus:outline-none"
        aria-label={activeShoe ? `View ${activeShoe.name}` : 'Explore Footwear'}
      >
        <span
          className={
            dark
              ? 'px-2.5 sm:px-3 py-1 rounded-full bg-[#24392C] text-[#98C19F] text-[10px] sm:text-[11px] font-semibold truncate'
              : 'px-2.5 sm:px-3 py-1 rounded-full bg-[#F6EFE2] text-[#8E6F3E] text-[10px] sm:text-[11px] font-semibold truncate'
          }
        >
          Agra Origin • Mughal Atelier
        </span>
        {activeShoe && (
          <span
            className={
              dark
                ? 'px-2.5 sm:px-3 py-1 rounded-full bg-[#141714] border border-[#2C332C] text-[#98C19F] text-xs font-semibold shrink-0'
                : 'px-2.5 sm:px-3 py-1 rounded-full bg-[#E3F2E7] text-[#2F6242] text-xs font-semibold shrink-0'
            }
          >
            {formatINR(activeShoe.price)}
          </span>
        )}
      </Link>

      <div className="relative">
        <Link
          to={activeShoe ? `/product/${activeShoe.slug}` : '/shop'}
          aria-label={activeShoe ? `Open ${activeShoe.name}` : 'Explore Footwear'}
          className={`${
            dark
              ? 'aspect-[16/9] max-h-[180px] sm:max-h-[240px] md:aspect-[5/4] md:max-h-[360px] rounded-[18px]'
              : 'aspect-[16/9] max-h-[180px] sm:max-h-[240px] md:aspect-[4/3] md:max-h-none rounded-[20px]'
          } w-full bg-[radial-gradient(circle_at_center,#FFFFFF_0%,#EEF1EC_100%)] flex items-center justify-center p-3 sm:p-5 overflow-hidden shadow-inner group block`}
        >
          <img
            decoding="async"
            ref={(el) => el?.setAttribute('fetchpriority', 'high')}
            width={640}
            height={480}
            src={optimizeImageUrl(heroImage, 640)}
            srcSet={buildImageSrcSet(heroImage, [480, 640, 960])}
            sizes="(max-width: 1023px) 0px, 460px"
            alt={activeShoe?.name || 'Footzi Handcrafted Agra Footwear'}
            className="w-full h-full object-contain object-center mix-blend-multiply group-hover:scale-105 transition-transform duration-700"
          />
        </Link>

        {shoes.length > 1 && (
          <div className="absolute bottom-2.5 sm:bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-white/90 backdrop-blur-xs px-2.5 py-1 rounded-full border border-[#DFE3DC] z-10 shadow-xs">
            {shoes.map((shoe, idx) => (
              <button
                key={shoe.id}
                type="button"
                onClick={() => setActiveIdx(idx)}
                aria-label={`Preview ${shoe.name}`}
                aria-pressed={idx === activeIdx}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  idx === activeIdx ? 'w-5 bg-[#111311]' : 'w-1.5 bg-[#B8BEB6] hover:bg-[#6E736D]'
                }`}
              />
            ))}
          </div>
        )}
      </div>

      {activeShoe && (
        <Link
          to={`/product/${activeShoe.slug}`}
          aria-label={`Shop ${activeShoe.name}`}
          className="flex items-center justify-between gap-3 pt-0.5 sm:pt-1 group focus:outline-none"
        >
          <div className="min-w-0">
            <span
              className={`text-[10px] uppercase tracking-wider font-semibold block ${
                dark ? 'text-[#98C19F]' : 'text-[#3B664A]'
              }`}
            >
              Featured Masterpiece
            </span>
            <p
              className={`text-sm sm:text-base font-semibold truncate transition-colors ${
                dark ? 'text-white group-hover:text-[#98C19F]' : 'text-[#181A18] group-hover:text-[#3B664A]'
              }`}
            >
              {activeShoe.name}
            </p>
            <p className={`hidden sm:block text-xs truncate ${dark ? 'text-[#A9AEA8]' : 'text-[#565B55]'}`}>
              {activeShoe.material}
              {dark ? ` • ${formatINR(activeShoe.price)}` : ''}
            </p>
          </div>
          <span
            className={
              dark
                ? 'w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#98C19F] text-[#0E1A12] group-hover:bg-white flex items-center justify-center transition-colors shrink-0'
                : 'w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#111311] text-white group-hover:bg-[#3B664A] flex items-center justify-center transition-colors shrink-0'
            }
            aria-hidden="true"
          >
            <ArrowRight className="w-4 h-4" />
          </span>
        </Link>
      )}

      {altShoe && (
        <Link
          to={`/product/${altShoe.slug}`}
          className={
            dark
              ? 'hidden sm:flex w-full items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-[#141714] border border-[#2C332C] hover:border-[#98C19F]/60 transition-colors text-xs text-left'
              : 'hidden sm:flex w-full mt-1 items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl bg-[#F6F7F5] hover:bg-[#ECEEEB] transition-colors border border-[#E5E8E3] text-left'
          }
          aria-label={`View ${altShoe.name}`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              decoding="async"
              loading="lazy"
              src={optimizeImageUrl(
                altShoe.images?.[0] ||
                  'https://images.unsplash.com/photo-1560769629-975ec94e6a86?auto=format&fit=crop&w=400&q=80',
                240
              )}
              alt={altShoe.name}
              className={`w-9 h-9 rounded-xl object-contain mix-blend-multiply p-1 shrink-0 ${dark ? 'bg-[#F4F6F3]' : 'bg-white'}`}
            />
            <span className={`text-xs font-medium truncate ${dark ? 'text-[#E4E7E3]' : 'text-[#181A18]'}`}>
              {altShoe.name}
            </span>
          </div>
          <span className={`text-xs font-semibold shrink-0 ${dark ? 'text-[#98C19F]' : 'text-[#2F6242]'}`}>
            {formatINR(altShoe.price)}
          </span>
        </Link>
      )}
    </div>
  );
};

export const HeroSection: React.FC = () => {
  const { freeShippingThreshold, returnWindowDays, storefrontTheme, featuredProductIds } = useSettingsStore((s) => s.settings);
  const { data } = useProducts({ limit: 100 });

  const activeProducts = data?.products ?? [];
  const featuredShoe =
    (featuredProductIds?.[0]
      ? activeProducts.find((p) => (p.id || (p as any)._id) === featuredProductIds[0])
      : undefined) ||
    activeProducts.find((p) => p.slug === 'agra-belgravia-penny-loafer') ||
    activeProducts[0];
  const secondaryShoe =
    (featuredProductIds?.[1]
      ? activeProducts.find((p) => (p.id || (p as any)._id) === featuredProductIds[1] && p.id !== featuredShoe?.id)
      : undefined) ||
    activeProducts.find((p) => p.slug === 'monolith-minimalist-court-sneaker' && p.id !== featuredShoe?.id) ||
    activeProducts.find((p) => p.category === 'Sneakers' && p.id !== featuredShoe?.id) ||
    activeProducts.find((p) => p.id !== featuredShoe?.id);
  const spotlightShoes = [featuredShoe, secondaryShoe].filter((p): p is Product => Boolean(p));

  const heroImage = featuredShoe?.images?.[0] || FALLBACK_HERO_IMG;

  // Design 1: Bento Atelier (Storefront Twin of v62)
  if (storefrontTheme === 'bento') {
    return (
      <section className="bg-[#ECEEEB] pt-2 sm:pt-4 pb-8 md:pb-14">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
            {/* Left Bento Editorial Card */}
            <div className="lg:col-span-7 bg-white rounded-[24px] sm:rounded-[28px] p-5 sm:p-7 lg:p-10 border border-[#E5E8E3]/80 shadow-[0_4px_24px_rgba(0,0,0,0.03)] flex flex-col justify-between gap-5 sm:gap-6">
              <div className="space-y-3 sm:space-y-4">
                <span className="inline-flex items-center gap-1.5 sm:gap-2 px-3 py-1 rounded-full bg-[#E3F2E7] text-[#2F6242] text-[11px] sm:text-xs font-semibold">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  Agra Leathercraft • Contemporary Design
                </span>
                <h1 className="text-2xl sm:text-4xl lg:text-[2.75rem] xl:text-5xl font-semibold tracking-tight text-[#181A18] leading-[1.1]">
                  The Architectural Shoe. Handcrafted in Agra, Designed for Now.
                </h1>
                <p className="text-[13px] sm:text-sm lg:text-[15px] text-[#5E635D] max-w-2xl leading-[1.65] text-pretty">
                  At Footzi, we bring you genuine quality and contemporary footwear sourced directly from trusted manufacturers in Agra. By eliminating unnecessary intermediaries and retail markups, we deliver premium craftsmanship, exceptional comfort, and authentic designs at honest, factory-direct prices.
                </p>
              </div>

              <div className="space-y-4 sm:space-y-5">
                <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                  <Link
                    to="/shop"
                    className="inline-flex items-center gap-2 px-5 sm:px-6 py-2.5 sm:py-3 rounded-full bg-[#111311] text-white text-xs sm:text-sm font-medium hover:bg-[#2A2D2A] transition-colors shadow-sm"
                  >
                    Explore Footwear <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link
                    to="/shop?badge=Artisan+Heritage"
                    className="inline-flex items-center gap-2 px-4 sm:px-5 py-2.5 sm:py-3 rounded-full border border-[#D4D9D2] bg-white text-[#181A18] text-xs sm:text-sm font-medium hover:bg-[#F5F7F4] transition-colors"
                  >
                    The Agra Heritage Series
                  </Link>
                </div>

                <div className="pt-4 sm:pt-5 border-t border-[#ECEEEB] grid grid-cols-3 gap-2.5 sm:gap-4">
                  <div>
                    <p className="text-base sm:text-xl lg:text-2xl font-semibold text-[#181A18]">100%</p>
                    <p className="text-[10px] sm:text-[11px] text-[#565B55] mt-0.5 leading-tight">Full-Grain Leather</p>
                  </div>
                  <div>
                    <p className="text-base sm:text-xl lg:text-2xl font-semibold text-[#3B664A]">{formatINR(freeShippingThreshold)}+</p>
                    <p className="text-[10px] sm:text-[11px] text-[#565B55] mt-0.5 leading-tight">Free Express Shipping</p>
                  </div>
                  <div>
                    <p className="text-base sm:text-xl lg:text-2xl font-semibold text-[#181A18]">{returnWindowDays} Days</p>
                    <p className="text-[10px] sm:text-[11px] text-[#565B55] mt-0.5 leading-tight">Doorstep Exchange</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Bento Showcase Card with subtle v62 tilt (desktop only) */}
            <div className="hidden lg:block lg:col-span-5">
              <V62HeroShowcaseCard variant="bento" shoes={spotlightShoes} />
            </div>
          </div>
        </div>
      </section>
    );
  }

  // Design 3: Dark Hero Drop (Obsidian Spotlight inside v62 Shell)
  if (storefrontTheme === 'dark_drop') {
    return (
      <section className="bg-[#ECEEEB] pt-2 sm:pt-4 pb-8 md:pb-14">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-4 sm:space-y-5">
          {/* Obsidian Hero Card */}
          <div className="bg-[#141714] text-white rounded-[26px] sm:rounded-[30px] p-5 sm:p-8 lg:p-12 shadow-[0_12px_40px_rgba(0,0,0,0.12)] grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8 items-center">
            <div className="lg:col-span-6 space-y-4 sm:space-y-6 text-center lg:text-left">
              <span className="inline-flex items-center gap-1.5 sm:gap-2 px-3 py-1 rounded-full bg-[#24392C] text-[#98C19F] text-[11px] sm:text-xs font-semibold">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                Agra Craft • Limited Atelier Release
              </span>

              <div className="space-y-2.5 sm:space-y-3">
                <h1 className="text-2xl sm:text-4xl lg:text-5xl font-semibold tracking-tight text-white leading-[1.1]">
                  The Architectural Shoe. Crafted in Shadow &amp; Patina.
                </h1>
                <p className="text-xs sm:text-sm lg:text-base text-[#A9AEA8] max-w-xl mx-auto lg:mx-0 leading-relaxed">
                  Full-grain leathers, Blake-stitched durability, and memory footbeds engineered in Agra for modern India.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2.5 sm:gap-3 pt-1">
                <Link
                  to="/shop"
                  className="inline-flex items-center gap-2 px-5 sm:px-6 py-2.5 sm:py-3 rounded-full bg-[#98C19F] text-[#0E1A12] text-xs sm:text-sm font-semibold hover:bg-[#B2D5B8] transition-colors"
                >
                  Explore Footwear <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/shop?badge=Artisan+Heritage"
                  className="inline-flex items-center gap-2 px-4 sm:px-5 py-2.5 sm:py-3 rounded-full border border-[#343A34] text-[#D8DDD6] text-xs sm:text-sm font-medium hover:bg-[#1E231E] transition-colors"
                >
                  The Agra Heritage Series
                </Link>
              </div>
            </div>

            <div className="hidden lg:block lg:col-span-6">
              <V62HeroShowcaseCard variant="dark_drop" shoes={spotlightShoes} />
            </div>
          </div>

          {/* 3 Floating Pastel Value Pills below Dark Hero */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
            <div className="bg-white rounded-[22px] p-4 border border-[#E5E8E3] shadow-xs md:-rotate-[0.5deg] hover:rotate-0 transition-transform flex items-center gap-3.5">
              <span className="w-10 h-10 rounded-full bg-[#E3F2E7] text-[#2F6242] font-bold text-sm flex items-center justify-center shrink-0">100%</span>
              <div>
                <p className="text-sm font-semibold text-[#181A18]">Full-Grain Leather</p>
                <p className="text-xs text-[#565B55]">Certified Agra craftsmanship</p>
              </div>
            </div>
            <div className="bg-white rounded-[22px] p-4 border border-[#E5E8E3] shadow-xs flex items-center gap-3.5">
              <span className="w-10 h-10 rounded-full bg-[#F5EFE0] text-[#8E6F3E] font-bold text-xs flex items-center justify-center shrink-0">₹</span>
              <div>
                <p className="text-sm font-semibold text-[#181A18]">Free Ship {formatINR(freeShippingThreshold)}+</p>
                <p className="text-xs text-[#565B55]">Insured Delhivery Express</p>
              </div>
            </div>
            <div className="bg-white rounded-[22px] p-4 border border-[#E5E8E3] shadow-xs md:rotate-[0.5deg] hover:rotate-0 transition-transform flex items-center gap-3.5">
              <span className="w-10 h-10 rounded-full bg-[#ECEAF6] text-[#5B5896] font-bold text-sm flex items-center justify-center shrink-0">{returnWindowDays}d</span>
              <div>
                <p className="text-sm font-semibold text-[#181A18]">{returnWindowDays}-Day Size Swap</p>
                <p className="text-xs text-[#565B55]">Doorstep reverse pickup</p>
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="relative overflow-hidden bg-ivory-100 border-b border-ivory-200">
      {/* Subtle architectural background texture */}
      <div className="absolute inset-0 bg-marble-subtle pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 md:py-20 lg:py-24 relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8 items-center">
          
          {/* Left Editorial Copy */}
          <div className="lg:col-span-6 space-y-6 sm:space-y-8 text-center lg:text-left">
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-ivory-200/80 border border-ivory-300 rounded-full text-[11px] font-medium tracking-widest uppercase text-charcoal-700">
              <Sparkles className="w-3 h-3 text-sand-500" />
              <span>Agra Shoemaking Tradition • Contemporary Minimalist Design</span>
            </div>

            <div className="space-y-3">
              <h1 className="font-serif text-4xl sm:text-5xl lg:text-6xl font-medium tracking-tight text-charcoal-950 leading-[1.1]">
                The Architectural Shoe. Handcrafted in Agra, Designed for Now.
              </h1>
              <p className="text-sm sm:text-base text-charcoal-600 max-w-xl mx-auto lg:mx-0 leading-relaxed font-light">
                Infused with the geometric poise and marble-inlay precision of Agra’s artisanal legacy. Premium full-grain leathers, anatomic memory footbeds, and modern silhouettes made for discerning Indian lifestyles.
              </p>
            </div>

            {/* CTAs */}
            <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-4 pt-2">
              <Link to="/shop">
                <Button variant="primary" size="lg" className="w-full sm:w-auto shadow-md flex items-center gap-2">
                  Explore Footwear <ArrowRight className="w-4 h-4" />
                </Button>
              </Link>
              <Link to="/shop?badge=Artisan+Heritage">
                <Button variant="outline" size="lg" className="w-full sm:w-auto">
                  The Agra Heritage Series
                </Button>
              </Link>
            </div>

            {/* Value Indicators */}
            <div className="pt-6 border-t border-ivory-300 grid grid-cols-3 gap-4 text-center lg:text-left">
              <div>
                <p className="font-serif text-2xl font-bold text-charcoal-900">100%</p>
                <p className="text-[11px] uppercase tracking-wider text-charcoal-500 mt-0.5">Full-Grain Leather</p>
              </div>
              <div>
                <p className="font-serif text-2xl font-bold text-charcoal-900">{formatINR(freeShippingThreshold)}+</p>
                <p className="text-[11px] uppercase tracking-wider text-charcoal-500 mt-0.5">Free Express Shipping</p>
              </div>
              <div>
                <p className="font-serif text-2xl font-bold text-charcoal-900">{returnWindowDays} Days</p>
                <p className="text-[11px] uppercase tracking-wider text-charcoal-500 mt-0.5">Doorstep Exchange</p>
              </div>
            </div>
          </div>

          {/* Right Editorial Showcase Images (desktop only) */}
          <div className="hidden lg:block lg:col-span-6 relative">
            <div className="relative mx-auto max-w-md lg:max-w-none">
              {/* Primary Main Image with architectural framing */}
              <div className="aspect-square lg:aspect-[5/4] max-h-[min(66vh,520px)] w-full rounded-sm overflow-hidden bg-white shadow-elevated border border-ivory-200 relative group flex items-center justify-center p-6 pb-24">
                <img
                  decoding="async"
                  ref={(el) => el?.setAttribute('fetchpriority', 'high')}
                  src={optimizeImageUrl(heroImage, 960)}
                  alt={featuredShoe?.name || 'Footzi Handcrafted Agra Footwear'}
                  className="w-full h-full object-contain object-center group-hover:scale-102 transition-transform duration-700"
                />

                {/* Subtle Floating Product Badge (only shown when active shoes exist) */}
                {featuredShoe && (
                  <div className="absolute bottom-6 left-6 right-6 bg-white/95 backdrop-blur-md p-4 rounded-xs border border-ivory-200 shadow-lg flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-[10px] uppercase tracking-widest text-sand-600 font-semibold block">
                        Featured Masterpiece
                      </span>
                      <p className="font-serif text-base font-medium text-charcoal-900 truncate">
                        {featuredShoe.name}
                      </p>
                      <p className="text-xs text-charcoal-500 font-sans truncate">
                        {featuredShoe.material} • {formatINR(featuredShoe.price)}
                      </p>
                    </div>
                    <Link
                      to={`/product/${featuredShoe.slug}`}
                      className="p-2.5 rounded-full bg-charcoal-900 text-white hover:bg-sand-500 hover:text-charcoal-950 transition-colors shrink-0"
                      aria-label={`View ${featuredShoe.name}`}
                    >
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>
                )}
              </div>

              {/* Secondary Offset Architectural Card (only shown when a second active style exists) */}
              {secondaryShoe && (
                <Link
                  to={`/product/${secondaryShoe.slug}`}
                  className="hidden sm:block absolute -bottom-6 -left-8 w-44 bg-ivory-50 p-2 rounded-xs shadow-xl border border-ivory-300 hover:border-sand-400 transition-colors"
                >
                  <img
                    decoding="async"
                    loading="lazy"
                    src={optimizeImageUrl(
                      secondaryShoe.images?.[0] || 'https://images.unsplash.com/photo-1560769629-975ec94e6a86?auto=format&fit=crop&w=500&q=80',
                      400
                    )}
                    alt={secondaryShoe.name}
                    className="w-full aspect-square object-contain bg-white p-1.5 rounded-xs"
                  />
                  <div className="p-1.5 text-center">
                    <p className="font-serif text-xs font-semibold text-charcoal-900 truncate">{secondaryShoe.name}</p>
                    <p className="text-[10px] text-charcoal-500 truncate">{formatINR(secondaryShoe.price)}</p>
                  </div>
                </Link>
              )}

              {/* Agra Heritage Stamp */}
              <div className="absolute top-3 right-3 sm:-top-4 sm:-right-4 bg-charcoal-900 text-ivory-50 px-3 py-2 rounded-xs shadow-md border border-charcoal-800 text-center">
                <p className="text-[9px] uppercase tracking-widest text-sand-300 font-semibold">Agra Origin</p>
                <p className="font-serif text-xs font-bold tracking-wider">MUGHAL ATELIER</p>
              </div>
            </div>
          </div>

        </div>
      </div>
    </section>
  );
};
