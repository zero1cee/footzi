import React, { useState, useEffect, useRef } from 'react';
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Star,
  Heart,
  ShoppingBag,
  Check,
  ShieldCheck,
  Truck,
  RotateCcw,
  Sparkles,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  Minus,
  Plus,
  Ruler,
  CheckCircle2,
  MessageSquare,
  Maximize2,
} from 'lucide-react';
import { useProducts, useProductBySlug, useSubmitReview } from '@/hooks/useProducts';
import { useDocumentMeta } from '@/hooks/useDocumentMeta';
import { useCartStore } from '@/store/useCartStore';
import { useAuthStore } from '@/store/useAuthStore';
import { formatINR, optimizeImageUrl, buildImageSrcSet, getColorImages, getColorThumbnail, isLightColor } from '@/lib/utils';
import { Product, ShoeSize, ProductReview } from '@/types';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { ProductCard } from '@/components/ui/ProductCard';
import { SizeGuideModal } from '@/components/common/SizeGuideModal';
import { ImageLightbox } from '@/components/common/ImageLightbox';
import { RecentlyViewed } from '@/components/ui/RecentlyViewed';
import { NotifyWhenBack } from '@/components/ui/NotifyWhenBack';
import { PincodeEstimator } from '@/components/ui/PincodeEstimator';
import { useRecentStore } from '@/store/useRecentStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { trackViewContent, trackAddToCart } from '@/lib/analytics';

const NotFound: React.FC = () => {
  useDocumentMeta({ title: 'Product not found — Footzi', noindex: true });
  return (
    <div className="py-24 text-center bg-ivory-100 min-h-[60vh]">
      <h1 className="font-serif text-3xl font-medium text-charcoal-900">This style is no longer available</h1>
      <p className="text-xs text-charcoal-500 mt-2">It may have been retired from the collection, or the link is mistyped.</p>
      <Link to="/shop" className="mt-4 inline-block text-xs uppercase tracking-widest font-semibold text-sand-600 underline">
        Browse the collection
      </Link>
    </div>
  );
};

/** Loads the product, and only then renders the page, so its form state starts from the real product. */
export const ProductDetailPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { data: product, isLoading } = useProductBySlug(slug);

  if (isLoading) {
    return (
      <div role="status" aria-label="Loading product" className="py-20 text-center bg-ivory-100 min-h-[70vh] flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-charcoal-900 border-t-transparent rounded-full animate-spin mx-auto" />
      </div>
    );
  }
  if (!product) return <NotFound />;
  return <ProductDetailContent key={product.id} product={product} />;
};

const ProductDetailContent: React.FC<{ product: Product }> = ({ product }) => {
  const returnWindowDays = useSettingsStore((s) => s.settings.returnWindowDays);
  const codEnabled = useSettingsStore((s) => s.settings.codEnabled);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { addItem, toggleWishlist, isInWishlist } = useCartStore();

  const wishlisted = isInWishlist(product.id);
  const colorParam = searchParams.get('color');
  const initialColor =
    (colorParam
      ? product.colors.find((c) => c.name.toLowerCase() === colorParam.trim().toLowerCase())
      : undefined) ||
    product.colors[0] || { name: 'Natural', hex: '#8C4E28' };
  const initialColorHasOwn = Boolean(
    'images' in initialColor && Array.isArray(initialColor.images) && initialColor.images.filter(Boolean).length > 0
  );
  const initialAngle =
    !initialColorHasOwn && 'imageIndex' in initialColor && typeof initialColor.imageIndex === 'number'
      ? Math.max(0, Math.min(product.images.length - 1, initialColor.imageIndex))
      : 0;

  const [activeImageIndex, setActiveImageIndex] = useState(initialAngle);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [isHoverZooming, setIsHoverZooming] = useState(false);
  const [zoomOrigin, setZoomOrigin] = useState({ x: 50, y: 50 });
  const galleryRef = useRef<HTMLDivElement>(null);

  const [selectedSize, setSelectedSize] = useState<ShoeSize>(() => {
    const sizesForInitial = product.variants
      .filter((v) => v.color === initialColor.name)
      .map((v) => v.size);
    if (sizesForInitial.length > 0) {
      return product.sizes.find((s) => sizesForInitial.includes(s)) ?? sizesForInitial[0];
    }
    return product.sizes[0] || 'UK 8';
  });
  const [selectedColor, setSelectedColor] = useState<{ name: string; hex: string }>({
    name: initialColor.name,
    hex: initialColor.hex,
  });
  const activeImages = getColorImages(product, selectedColor.name);

  const scrollToAngle = (index: number) => {
    setActiveImageIndex(index);
    const el = galleryRef.current;
    if (el && el.clientWidth > 0 && typeof el.scrollTo === 'function') {
      el.scrollTo({ left: index * el.clientWidth, behavior: 'smooth' });
    }
  };

  const handleGalleryScroll = () => {
    const el = galleryRef.current;
    if (!el || el.clientWidth <= 0) return;
    const nextIdx = Math.max(
      0,
      Math.min(activeImages.length - 1, Math.round(el.scrollLeft / el.clientWidth))
    );
    if (nextIdx !== activeImageIndex) {
      setActiveImageIndex(nextIdx);
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    setZoomOrigin({ x, y });
  };
  const [quantity, setQuantity] = useState(1);
  const [isAddedFeedback, setIsAddedFeedback] = useState(false);
  const [openAccordion, setOpenAccordion] = useState<string | null>('specs');
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);
  const [showStickyBar, setShowStickyBar] = useState(false);
  const ctaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ctaRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        // Show sticky bar when primary purchase buttons have scrolled above the viewport
        const isPast = entry.boundingClientRect.bottom < 0;
        setShowStickyBar(isPast);
      },
      { threshold: 0 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Review Form State
  const { isAuthenticated, user } = useAuthStore();
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewCity, setReviewCity] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewSubmitted, setReviewSubmitted] = useState(false);
  const [reviewsList, setReviewsList] = useState<ProductReview[]>(product.reviews || []);

  const submitReviewMutation = useSubmitReview(product.id);

  useEffect(() => {
    const targetColor =
      (colorParam
        ? product.colors.find((c) => c.name.toLowerCase() === colorParam.trim().toLowerCase())
        : undefined) || product.colors[0];
    let rafId: number | null = null;
    if (targetColor) {
      setSelectedColor({ name: targetColor.name, hex: targetColor.hex });
      const sizesForColour = product.variants.filter((v) => v.color === targetColor.name).map((v) => v.size);
      setSelectedSize(
        sizesForColour.length > 0
          ? product.sizes.find((s) => sizesForColour.includes(s)) ?? sizesForColour[0]
          : product.sizes[0] || 'UK 8'
      );
      const hasOwn = Boolean(targetColor.images?.filter(Boolean).length);
      const startIdx = !hasOwn && typeof targetColor.imageIndex === 'number'
        ? Math.max(0, Math.min(product.images.length - 1, targetColor.imageIndex))
        : 0;
      setActiveImageIndex(startIdx);
      const alignScroll = () => {
        const el = galleryRef.current;
        if (el) {
          el.scrollLeft = startIdx * (el.clientWidth || 0);
        }
      };
      alignScroll();
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        rafId = window.requestAnimationFrame(alignScroll);
      }
    } else {
      setSelectedSize(product.sizes[0] || 'UK 8');
      setActiveImageIndex(0);
      if (galleryRef.current) galleryRef.current.scrollLeft = 0;
    }
    setReviewsList(product.reviews || []);
    trackViewContent({
      id: product.id,
      name: product.name,
      price: product.price,
      category: product.category,
    });
    return () => {
      if (rafId !== null && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(rafId);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id]);

  // Preload alternate colour covers during idle time so swatch switching feels instant
  useEffect(() => {
    if (product.colors.length <= 1 || typeof Image === 'undefined') return;
    const preload = () => {
      for (const c of product.colors) {
        if (c.name === selectedColor.name) continue;
        const cover = getColorThumbnail(product, c.name);
        if (!cover) continue;
        const img = new Image();
        img.src = optimizeImageUrl(cover, 800);
      }
    };
    const w = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(preload, { timeout: 1500 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(preload, 400);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id]);

  // Variant resolution
  const currentVariant = product.variants.find(
    (v) => v.size === selectedSize && v.color === selectedColor.name
  );
  const availableStock = currentVariant ? currentVariant.stock : 0;
  const isOutOfStock = availableStock <= 0;
  const activeSku = currentVariant?.sku || product.variants?.[0]?.sku;
  const activePrice = currentVariant?.priceOverride ?? product.price;
  const activeDiscountPercent =
    product.originalPrice > activePrice && activePrice > 0
      ? Math.round(((product.originalPrice - activePrice) / product.originalPrice) * 100)
      : 0;
  const anyVariantInStock = (product.variants || []).some((v) => v.stock > 0);
  const displayReviewCount = product.reviewCount > 0 ? product.reviewCount : reviewsList.length;
  const shopSettings = useSettingsStore.getState().settings;
  const shippingCost = activePrice >= shopSettings.freeShippingThreshold ? 0 : shopSettings.shippingFee;
  const priceValidUntil = new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10);

  const seoLeadImages = Array.from(new Set([...activeImages, ...(product.images || [])].filter(Boolean)));
  const seoPrimaryImage = seoLeadImages[0]
    ? new URL(seoLeadImages[0], window.location.origin).href
    : `${window.location.origin}/og-image.png`;

  useDocumentMeta({
    title: `${product.name} — Footzi`,
    description: `Buy ${product.name} (${product.category}) online at Footzi India for ${formatINR(activePrice)}. ${product.description}`
      .replace(/\s+/g, ' ')
      .slice(0, 160),
    canonicalUrl: `${window.location.origin}/product/${product.slug}`,
    image: seoPrimaryImage,
    type: 'product',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: product.name,
      description: product.description,
      url: `${window.location.origin}/product/${product.slug}`,
      image: seoLeadImages.map((i) => new URL(i, window.location.origin).href),
      ...(activeSku ? { sku: activeSku } : {}),
      category: product.category,
      ...(product.material ? { material: product.material } : {}),
      brand: { '@type': 'Brand', name: product.brand || 'Footzi Atelier' },
      offers: {
        '@type': 'Offer',
        url: `${window.location.origin}/product/${product.slug}`,
        priceCurrency: 'INR',
        price: activePrice,
        priceValidUntil,
        availability: anyVariantInStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        itemCondition: 'https://schema.org/NewCondition',
        seller: {
          '@type': 'Organization',
          name: 'Footzi',
          url: `${window.location.origin}/`,
        },
        shippingDetails: {
          '@type': 'OfferShippingDetails',
          shippingRate: { '@type': 'MonetaryAmount', value: shippingCost, currency: 'INR' },
          shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'IN' },
          deliveryTime: {
            '@type': 'ShippingDeliveryTime',
            handlingTime: { '@type': 'QuantitativeValue', minValue: 1, maxValue: 2, unitCode: 'DAY' },
            transitTime: { '@type': 'QuantitativeValue', minValue: 2, maxValue: 6, unitCode: 'DAY' },
          },
        },
        hasMerchantReturnPolicy: {
          '@type': 'MerchantReturnPolicy',
          applicableCountry: 'IN',
          returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
          merchantReturnDays: shopSettings.returnWindowDays,
          returnMethod: 'https://schema.org/ReturnByMail',
          returnFees: 'https://schema.org/FreeReturn',
        },
      },
      ...(displayReviewCount > 0 && product.rating > 0
        ? {
            aggregateRating: {
              '@type': 'AggregateRating',
              ratingValue: product.rating,
              reviewCount: displayReviewCount,
              bestRating: 5,
              worstRating: 1,
            },
          }
        : {}),
      ...(reviewsList.length > 0
        ? {
            review: reviewsList.slice(0, 5).map((r) => ({
              '@type': 'Review',
              author: { '@type': 'Person', name: r.author },
              reviewRating: {
                '@type': 'Rating',
                ratingValue: r.rating,
                bestRating: 5,
                worstRating: 1,
              },
              name: r.title,
              reviewBody: r.comment,
            })),
          }
        : {}),
    },
    extraJsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${window.location.origin}/` },
          { '@type': 'ListItem', position: 2, name: 'Shop', item: `${window.location.origin}/shop` },
          {
            '@type': 'ListItem',
            position: 3,
            name: product.category,
            item: `${window.location.origin}/shop?category=${encodeURIComponent(product.category)}`,
          },
          {
            '@type': 'ListItem',
            position: 4,
            name: product.name,
            item: `${window.location.origin}/product/${product.slug}`,
          },
        ],
      },
    ],
  });

  const handleAddToCart = () => {
    if (isOutOfStock) return;
    addItem(product, selectedSize, selectedColor.name, selectedColor.hex, quantity);
    trackAddToCart({
      id: product.id,
      name: product.name,
      price: activePrice,
      size: selectedSize,
      color: selectedColor.name,
      quantity,
    });
    setIsAddedFeedback(true);
    setTimeout(() => setIsAddedFeedback(false), 2000);
  };

  const handleBuyNow = () => {
    if (isOutOfStock) return;
    addItem(product, selectedSize, selectedColor.name, selectedColor.hex, quantity);
    trackAddToCart({
      id: product.id,
      name: product.name,
      price: activePrice,
      size: selectedSize,
      color: selectedColor.name,
      quantity,
    });
    navigate('/checkout');
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewComment.trim()) return;
    setReviewError(null);

    try {
      const published = await submitReviewMutation.mutateAsync({
        rating: reviewRating,
        city: reviewCity || undefined,
        title: reviewTitle || undefined,
        comment: reviewComment,
        sizePurchased: selectedSize,
      });

      setReviewsList([published, ...reviewsList]);
      setReviewSubmitted(true);
      setReviewCity('');
      setReviewTitle('');
      setReviewComment('');
    } catch (err: any) {
      setReviewError(err.message || 'Could not publish your review. Please try again.');
    }
  };

  // Related styles come from the live catalogue (so archived items stay hidden and prices/stock are current).
  const { data: sameCategory } = useProducts({ category: product.category, limit: 6 });
  const relatedPool = sameCategory ? sameCategory.products ?? [] : [];
  const relatedProducts = relatedPool.filter((p) => p.id !== product.id).slice(0, 3);

  const rememberViewed = useRecentStore((s) => s.add);
  useEffect(() => {
    rememberViewed({ id: product.id, slug: product.slug, name: product.name, image: product.images?.[0] ?? '', price: product.price });
  }, [product.id, product.slug, product.name, product.price, rememberViewed]);

  return (
    <div className="py-3 sm:py-5 lg:py-12 bg-ivory-100">
      <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8">
        
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 lg:gap-2 text-[10px] lg:text-xs uppercase tracking-widest text-charcoal-400 mb-2.5 lg:mb-6">
          <Link to="/" className="hover:text-charcoal-900 transition-colors">Home</Link>
          <span>/</span>
          <Link to="/shop" className="hover:text-charcoal-900 transition-colors">Shop</Link>
          <span>/</span>
          <Link to={`/shop?category=${encodeURIComponent(product.category)}`} className="hover:text-charcoal-900 transition-colors">
            {product.category}
          </Link>
          <span>/</span>
          <span className="text-charcoal-800 font-semibold truncate max-w-xs">{product.name}</span>
        </nav>

        {/* Product Core Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-5 lg:gap-12 items-start">
          
          {/* Left Column: Horizontal Roll-Over Gallery with Fixed Badge & Inspect Overlay */}
          <div className="lg:col-span-6 lg:sticky lg:top-24 relative">
            <div
              className="w-full h-[215px] sm:h-[300px] lg:h-[min(64vh,520px)] rounded-[20px] lg:rounded-[22px] overflow-hidden bg-white border border-ivory-200 shadow-sm relative group"
              onMouseEnter={() => setIsHoverZooming(true)}
              onMouseLeave={() => setIsHoverZooming(false)}
              onMouseMove={handleMouseMove}
            >
              <div
                ref={galleryRef}
                onScroll={handleGalleryScroll}
                aria-label="Horizontal scrollable shoe gallery"
                className="flex h-full w-full overflow-x-auto snap-x snap-mandatory no-scrollbar scroll-smooth"
              >
                {activeImages.map((img, idx) => (
                  <div
                    key={`${selectedColor.name}-${img}-${idx}`}
                    onClick={() => {
                      setActiveImageIndex(idx);
                      setLightboxOpen(true);
                    }}
                    className="w-full h-full shrink-0 snap-start snap-always flex items-center justify-center p-2.5 sm:p-4 lg:p-6 cursor-pointer"
                  >
                    <img
                      decoding="async"
                      loading={idx === 0 ? 'eager' : 'lazy'}
                      ref={idx === 0 ? (el) => el?.setAttribute('fetchpriority', 'high') : undefined}
                      width={800}
                      height={800}
                      src={optimizeImageUrl(img, 800)}
                      srcSet={buildImageSrcSet(img, [480, 768, 1200])}
                      sizes="(max-width: 639px) 92vw, (max-width: 1023px) 88vw, 560px"
                      alt={`${product.name} — ${selectedColor.name} (${product.category} by ${product.brand || 'Footzi Atelier'}, View ${idx + 1})`}
                      style={{
                        transformOrigin:
                          isHoverZooming && activeImageIndex === idx
                            ? `${zoomOrigin.x}% ${zoomOrigin.y}%`
                            : 'center center',
                      }}
                      className={`w-full h-full object-contain object-center transition-transform duration-300 select-none ${
                        isHoverZooming && activeImageIndex === idx ? 'scale-[1.75]' : 'scale-100'
                      }`}
                      onError={(e) => {
                        const target = e.currentTarget;
                        if (!target.src.includes('placeholder-shoe.svg')) {
                          target.src = '/images/placeholder-shoe.svg';
                        }
                      }}
                    />
                  </div>
                ))}
              </div>

              {product.badge && (
                <div className="absolute top-4 left-4 z-10 pointer-events-none">
                  <Badge variant={product.badge === 'Artisan Heritage' ? 'sand' : 'default'}>
                    {product.badge}
                  </Badge>
                </div>
              )}

              {/* Pinned Angle Counter */}
              {activeImages.length > 1 && (
                <div className="absolute top-4 right-4 bg-white/90 backdrop-blur-xs text-[#181A18] border border-[#E5E8E3] px-2.5 py-1 rounded-full text-[10px] font-semibold tracking-wider shadow-xs pointer-events-none z-10">
                  {activeImageIndex + 1} / {activeImages.length}
                </div>
              )}

              {/* Inspect Button - Fixed at bottom-right over active shoe; hidden while hover zooming */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxOpen(true);
                }}
                className={`absolute bottom-2.5 right-2.5 lg:bottom-4 lg:right-4 bg-charcoal-950/85 hover:bg-charcoal-900 text-ivory-100 backdrop-blur-xs px-2.5 py-1 lg:px-3 lg:py-1.5 rounded-full text-[10px] lg:text-[11px] font-medium tracking-wider flex items-center gap-1 lg:gap-1.5 shadow-md border border-sand-500/40 transition-all hover:scale-105 cursor-pointer z-10 ${
                  isHoverZooming ? 'opacity-0 pointer-events-none' : 'opacity-100'
                }`}
                aria-label="Inspect craftsmanship"
              >
                <Maximize2 className="w-3 h-3 lg:w-3.5 lg:h-3.5 text-sand-400" />
                <span>Inspect</span>
              </button>
            </div>

            {/* Angle Control Bar: overlaid compact pill on mobile/tablet, thumbnails + arrows on desktop */}
            {activeImages.length > 1 && (
              <>
                <div className="lg:hidden absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center justify-center z-10">
                  <div className="inline-flex items-center gap-1.5 bg-white/95 backdrop-blur-xs px-2.5 py-1 rounded-full border border-[#E5E8E3] shadow-xs">
                    <button
                      type="button"
                      onClick={() => scrollToAngle(Math.max(0, activeImageIndex - 1))}
                      disabled={activeImageIndex === 0}
                      aria-label="Previous shoe angle"
                      className="text-charcoal-600 hover:text-[#111311] disabled:opacity-30 transition-colors cursor-pointer disabled:cursor-default p-0.5"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <div className="flex items-center gap-1.5">
                      {activeImages.map((_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => scrollToAngle(idx)}
                          aria-label={`View angle ${idx + 1}`}
                          aria-pressed={activeImageIndex === idx}
                          className={`h-1.5 rounded-full transition-all cursor-pointer ${
                            activeImageIndex === idx
                              ? 'w-5 bg-[#111311]'
                              : 'w-1.5 bg-[#C5CBC3] hover:bg-[#3B664A]'
                          }`}
                        />
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => scrollToAngle(Math.min(activeImages.length - 1, activeImageIndex + 1))}
                      disabled={activeImageIndex >= activeImages.length - 1}
                      aria-label="Next shoe angle"
                      className="text-charcoal-600 hover:text-[#111311] disabled:opacity-30 transition-colors cursor-pointer disabled:cursor-default p-0.5"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Desktop clickable angle thumbnail strip */}
                <div
                  className="hidden lg:flex items-center gap-2.5 mt-3 overflow-x-auto no-scrollbar pb-1"
                  aria-label="Angle thumbnails"
                >
                  {activeImages.map((img, idx) => (
                    <button
                      key={`thumb-${selectedColor.name}-${img}-${idx}`}
                      type="button"
                      onClick={() => scrollToAngle(idx)}
                      aria-label={`Thumbnail view ${idx + 1}`}
                      aria-pressed={activeImageIndex === idx}
                      className={`w-16 h-16 shrink-0 rounded-[14px] bg-white border p-1 overflow-hidden transition-all cursor-pointer ${
                        activeImageIndex === idx
                          ? 'border-[#111311] ring-2 ring-[#111311]/15 shadow-xs'
                          : 'border-[#E5E8E3] hover:border-[#8E948C] opacity-75 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={optimizeImageUrl(img, 160)}
                        alt=""
                        loading="lazy"
                        width={64}
                        height={64}
                        className="w-full h-full object-contain object-center"
                      />
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Right Column: Buying Options & Details */}
          <div className="lg:col-span-6 flex flex-col justify-start gap-3 sm:gap-4 lg:gap-6">
            <div className="order-1">
              {/* Origin & Brand badge (desktop only) */}
              <div className="hidden lg:inline-flex flex-wrap items-center gap-1.5 text-[11px] uppercase tracking-widest text-sand-600 font-semibold mb-2">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{product.brand || 'Footzi Atelier'}</span>
                <span aria-hidden="true">•</span>
                <span>{product.craftsmanshipLocation}</span>
              </div>

              <h1 className="font-serif text-xl sm:text-3xl lg:text-4xl font-medium text-charcoal-950 leading-tight">
                {product.name}
              </h1>
              {product.subtitle && (
                <p className="hidden lg:block text-xs text-charcoal-500 mt-1">{product.subtitle}</p>
              )}

              {/* Rating & Verified Stock / SKU Summary */}
              <div className="flex flex-wrap items-center gap-x-2.5 lg:gap-x-3 gap-y-0.5 lg:gap-y-1 mt-1.5 lg:mt-3 text-[11px] lg:text-xs">
                {displayReviewCount > 0 ? (
                  <div className="flex items-center gap-1.5">
                    <span className="flex items-center text-charcoal-800 font-semibold">
                      <Star className="w-3.5 h-3.5 fill-sand-400 text-sand-400 mr-1" />
                      {product.rating}
                    </span>
                    <span className="text-charcoal-400">
                      • {displayReviewCount} patron chronicles
                    </span>
                  </div>
                ) : (
                  <span className="text-charcoal-500">New Atelier Release</span>
                )}
                <span className="text-charcoal-300" aria-hidden="true">•</span>
                <span className={anyVariantInStock ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
                  {anyVariantInStock ? 'In Stock' : 'Out of Stock'}
                </span>
                {activeSku && (
                  <>
                    <span className="hidden sm:inline text-charcoal-300" aria-hidden="true">•</span>
                    <span className="hidden sm:inline text-charcoal-500 font-mono text-[11px]">SKU: {activeSku}</span>
                  </>
                )}
              </div>

              {/* Price */}
              <div className="flex items-baseline gap-2.5 lg:gap-3 mt-2.5 lg:mt-5">
                <span className="text-xl lg:text-2xl font-bold text-charcoal-950 font-sans">
                  {formatINR(activePrice)}
                </span>
                {product.originalPrice > activePrice && (
                  <span className="text-xs lg:text-sm text-charcoal-400 line-through">
                    {formatINR(product.originalPrice)}
                  </span>
                )}
                {activeDiscountPercent > 0 && (
                  <span className="text-[11px] lg:text-xs font-semibold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-xs">
                    Save {activeDiscountPercent}%
                  </span>
                )}
                <span className="text-[10px] lg:text-[11px] text-charcoal-500 font-normal ml-auto">
                  Taxes Included
                </span>
              </div>
            </div>

            {/* Description: below Instant Buy Now on mobile/tablet, directly below price on desktop */}
            <p className="order-5 lg:order-2 text-xs text-charcoal-600 leading-relaxed font-light pt-4 border-t border-ivory-200 lg:pt-0 lg:-mt-1 lg:border-t-0">
              {product.description}
            </p>

            {/* Color Swatches */}
            {product.colors.length > 0 && (
              <div className="order-2 lg:order-3 space-y-1.5 lg:space-y-2 pt-2 border-t border-ivory-200">
                <div className="flex items-center justify-between text-[11px] lg:text-xs uppercase tracking-wider text-charcoal-700 font-medium">
                  <span>Selected Shade: <strong className="text-charcoal-900">{selectedColor.name}</strong></span>
                </div>
                <div className="flex gap-2 lg:gap-2.5">
                  {product.colors.map((c) => {
                    const isLight = isLightColor(c.hex);
                    const isSelected = selectedColor.name === c.name;
                    return (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() => {
                          const prevHasOwn = Boolean(
                            product.colors.find((col) => col.name === selectedColor.name)?.images?.filter(Boolean).length
                          );
                          const nextHasOwn = Boolean(c.images?.filter(Boolean).length);
                          setSelectedColor({ name: c.name, hex: c.hex });
                          const nextParams = new URLSearchParams(searchParams);
                          nextParams.set('color', c.name);
                          setSearchParams(nextParams, { replace: true });
                          if (nextHasOwn || prevHasOwn) {
                            setActiveImageIndex(0);
                            if (galleryRef.current) {
                              galleryRef.current.scrollLeft = 0;
                            }
                          } else {
                            scrollToAngle(c.imageIndex);
                          }
                          // Keep the size if this colour comes in it; otherwise move to the first size it does come in
                          const sizesForColour = product.variants.filter((v) => v.color === c.name).map((v) => v.size);
                          if (sizesForColour.length > 0 && !sizesForColour.includes(selectedSize)) {
                            setSelectedSize(product.sizes.find((s) => sizesForColour.includes(s)) ?? sizesForColour[0]);
                          }
                        }}
                        aria-label={`Select shade ${c.name}`}
                        aria-pressed={isSelected}
                        className={`w-7 h-7 lg:w-8 lg:h-8 rounded-full border-2 flex items-center justify-center transition-all ${
                          isSelected
                            ? 'border-charcoal-900 ring-2 ring-sand-400/50 scale-105'
                            : isLight
                              ? 'border-charcoal-300 hover:scale-105'
                              : 'border-white hover:scale-105'
                        }`}
                        style={{ backgroundColor: c.hex }}
                        title={c.name}
                      >
                        {isSelected && (
                          <Check className={`w-3.5 h-3.5 ${isLight ? 'text-charcoal-950' : 'text-white drop-shadow'}`} />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Shoe Size Selector */}
            <div className="order-3 lg:order-4 space-y-1.5 lg:space-y-2 pt-2 border-t border-ivory-200">
              <div className="flex items-center justify-between text-[11px] lg:text-xs uppercase tracking-wider text-charcoal-700 font-medium">
                <span>Select Indian Size (UK): <strong className="text-charcoal-900">{selectedSize}</strong></span>
                <button
                  type="button"
                  onClick={() => setSizeGuideOpen(true)}
                  className="text-[11px] text-sand-600 underline flex items-center gap-1 hover:text-sand-800 py-0.5 lg:py-2"
                >
                  <Ruler className="w-3 h-3" /> Indian Fit Guide
                </button>
              </div>
              <div className="grid grid-cols-5 sm:grid-cols-6 gap-1.5 lg:gap-2">
                {product.sizes.map((size) => {
                  const variant = product.variants.find(
                    (v) => v.size === size && v.color === selectedColor.name
                  );
                  // A size the style is not made in for this colour cannot be bought, however the grid was filled
                  const isAvailable = variant ? variant.stock > 0 : false;

                  return (
                    <button
                      key={size}
                      // A sold-out size stays selectable: choosing it offers "tell me when it's back"
                      aria-label={isAvailable ? size : variant ? `${size}, sold out` : `${size}, not made in ${selectedColor.name}`}
                      aria-pressed={selectedSize === size}
                      onClick={() => setSelectedSize(size)}
                      className={`py-1.5 sm:py-2 lg:py-2.5 text-[11px] lg:text-xs font-semibold rounded-xs border transition-all ${
                        selectedSize === size
                          ? 'bg-charcoal-900 text-white border-charcoal-900 shadow-sm'
                          : isAvailable
                          ? 'bg-white text-charcoal-800 border-ivory-300 hover:border-charcoal-700'
                          : 'bg-ivory-200 text-charcoal-500 border-ivory-200 line-through hover:border-charcoal-500'
                      }`}
                    >
                      {size}
                    </button>
                  );
                })}
              </div>

              {/* Stock status indicator */}
              <div className="pt-1">
                {isOutOfStock ? (
                  currentVariant ? (
                    <>
                      <span className="text-xs font-semibold text-red-600">
                        Currently out of stock for this size/color combination.
                      </span>
                      <NotifyWhenBack key={currentVariant.sku} sku={currentVariant.sku} sizeLabel={selectedSize} />
                    </>
                  ) : (
                    <span className="text-xs font-semibold text-charcoal-600">
                      {selectedSize} is not made in {selectedColor.name}. Choose another size or colour.
                    </span>
                  )
                ) : availableStock <= 5 ? (
                  <span className="text-xs font-medium text-amber-700">
                    Limited Batch: Only {availableStock} pair{availableStock === 1 ? '' : 's'} remaining in Agra atelier
                  </span>
                ) : (
                  <span className="text-xs text-emerald-700 flex items-center gap-1 font-medium">
                    <Check className="w-3.5 h-3.5" /> In Stock • Ready for 24-Hour Atelier Dispatch
                  </span>
                )}
              </div>
            </div>

            {/* Quantity and Purchase Buttons */}
            <div ref={ctaRef} className="order-4 lg:order-5 space-y-2 lg:space-y-4 pt-1 lg:pt-3">
              <div className="flex items-center gap-3 lg:gap-4">
                <span className="text-[11px] lg:text-xs uppercase tracking-wider text-charcoal-700 font-semibold">Quantity:</span>
                <div className="flex items-center border border-ivory-300 rounded-xs bg-white">
                  <button
                    type="button"
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    disabled={quantity <= 1}
                    className="p-2 lg:p-3 text-charcoal-600 hover:text-charcoal-950 disabled:opacity-30"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="px-3 lg:px-4 text-xs font-bold text-charcoal-900 select-none">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuantity(Math.min(availableStock, quantity + 1))}
                    disabled={quantity >= availableStock}
                    className="p-2 lg:p-3 text-charcoal-600 hover:text-charcoal-950 disabled:opacity-30"
                    aria-label="Increase quantity"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex gap-2 lg:gap-3">
                <Button
                  variant="primary"
                  size="lg"
                  disabled={isOutOfStock}
                  onClick={handleAddToCart}
                  className="flex-1 flex items-center justify-center gap-2 !py-2.5 lg:!py-3.5 !text-xs lg:!text-sm"
                >
                  {isAddedFeedback ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-400" />
                      Added to Bag!
                    </>
                  ) : (
                    <>
                      <ShoppingBag className="w-4 h-4" />
                      Add to Bag
                    </>
                  )}
                </Button>

                <button
                  onClick={() => toggleWishlist(product.id)}
                  aria-label="Wishlist toggle"
                  className="w-10 h-10 lg:w-13 lg:h-13 rounded-xs border border-charcoal-300 hover:border-charcoal-900 bg-white flex items-center justify-center text-charcoal-800 transition-colors shrink-0"
                >
                  <Heart
                    className={`w-4 h-4 lg:w-5 lg:h-5 ${
                      wishlisted ? 'fill-red-600 text-red-600' : 'text-charcoal-800'
                    }`}
                  />
                </button>
              </div>

              <Button
                variant="sand"
                size="lg"
                disabled={isOutOfStock}
                onClick={handleBuyNow}
                className="w-full flex items-center justify-center gap-2 !py-2.5 lg:!py-3.5 !text-xs lg:!text-sm"
              >
                Instant Buy Now <ArrowRight className="w-4 h-4" />
              </Button>
            </div>

            {/* Pincode & Delivery Serviceability Widget */}
            <div className="order-6">
              <PincodeEstimator />
            </div>

            {/* Trust Assurances */}
            <div className="order-7 grid grid-cols-3 gap-3 pt-4 border-t border-ivory-200 text-center">
              <div className="p-2.5 bg-white rounded-xs border border-ivory-200">
                <Truck className="w-4 h-4 text-sand-500 mx-auto mb-1" />
                <p className="text-[10px] font-semibold text-charcoal-900">Complimentary</p>
                <p className="text-[9px] text-charcoal-500">Pan-India Express</p>
              </div>
              <div className="p-2.5 bg-white rounded-xs border border-ivory-200">
                <RotateCcw className="w-4 h-4 text-sand-500 mx-auto mb-1" />
                <p className="text-[10px] font-semibold text-charcoal-900">{returnWindowDays}-Day Swap</p>
                <p className="text-[9px] text-charcoal-500">Doorstep Size Exchange</p>
              </div>
              <div className="p-2.5 bg-white rounded-xs border border-ivory-200">
                <ShieldCheck className="w-4 h-4 text-sand-500 mx-auto mb-1" />
                <p className="text-[10px] font-semibold text-charcoal-900">100% Genuine</p>
                <p className="text-[9px] text-charcoal-500">Agra Leather Certificate</p>
              </div>
            </div>

            <div className="order-8 flex items-center justify-between px-3 py-2 bg-ivory-50 border border-ivory-200 rounded-xs text-[11px] text-charcoal-700">
              <span className="font-medium">Accepted Payments</span>
              <span className="font-semibold text-charcoal-900">
                {codEnabled ? 'Cash on Delivery & Prepaid (UPI / Cards)' : 'Prepaid Only (UPI / Cards / NetBanking)'}
              </span>
            </div>

            {/* Accordion Sections: Specs, Delivery, Return */}
            <div className="order-9 space-y-2 pt-2 border-t border-ivory-200">
              {/* Product Specifications */}
              <div className="border border-ivory-300 rounded-xs bg-white overflow-hidden">
                <button
                  onClick={() => setOpenAccordion(openAccordion === 'specs' ? null : 'specs')}
                  className="w-full p-3.5 text-left text-xs uppercase tracking-wider font-semibold text-charcoal-900 flex items-center justify-between"
                >
                  <span>Materials & Specifications</span>
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${openAccordion === 'specs' ? 'rotate-180' : ''}`}
                  />
                </button>
                {openAccordion === 'specs' && (
                  <div className="p-4 pt-0 text-xs text-charcoal-600 space-y-2 border-t border-ivory-100">
                    <p><strong>Brand:</strong> {product.brand || 'Footzi Atelier'}</p>
                    {activeSku && <p><strong>SKU:</strong> {activeSku}</p>}
                    <p><strong>Upper Material:</strong> {product.material}</p>
                    <p><strong>Sole Engineering:</strong> {product.sole}</p>
                    <p><strong>Origin &amp; Craft:</strong> {product.craftsmanshipLocation}</p>
                    <ul className="list-disc pl-4 space-y-1 mt-2 text-charcoal-500">
                      {product.features.map((feat, i) => (
                        <li key={i}>{feat}</li>
                      ))}
                    </ul>
                    <div className="pt-2 flex flex-wrap gap-4 text-[11px] font-semibold">
                      <Link to="/size-guide" className="text-sand-700 underline hover:text-charcoal-950">
                        Indian Shoe Size Guide
                      </Link>
                      <Link to="/leather-care" className="text-sand-700 underline hover:text-charcoal-950">
                        Leather &amp; Suede Care Rituals
                      </Link>
                    </div>
                  </div>
                )}
              </div>

              {/* Delivery Information */}
              <div className="border border-ivory-300 rounded-xs bg-white overflow-hidden">
                <button
                  onClick={() => setOpenAccordion(openAccordion === 'delivery' ? null : 'delivery')}
                  className="w-full p-3.5 text-left text-xs uppercase tracking-wider font-semibold text-charcoal-900 flex items-center justify-between"
                >
                  <span>Pan-India Express Delivery & Tracking</span>
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${openAccordion === 'delivery' ? 'rotate-180' : ''}`}
                  />
                </button>
                {openAccordion === 'delivery' && (
                  <div className="p-4 pt-0 text-xs text-charcoal-600 space-y-2 border-t border-ivory-100 font-light">
                    <p>• Dispatched within 24–48 hours directly from our partner artisan workshop in Agra.</p>
                    <p>• Delivery across Delhi NCR, Mumbai, Bengaluru, Hyderabad, Chennai, and tier-1 cities within 2–4 business days.</p>
                    <p>• Live Delhivery Express AWB tracking updates sent straight to your email and account.</p>
                    <p>
                      •{' '}
                      {codEnabled
                        ? 'Cash on Delivery (COD) & Prepaid (UPI, Cards, NetBanking) available across India.'
                        : 'Prepaid payments accepted via Razorpay (UPI, Cards, NetBanking, RuPay). Cash on Delivery is paused due to high demand.'}
                    </p>
                  </div>
                )}
              </div>

              {/* Return & Exchange */}
              <div className="border border-ivory-300 rounded-xs bg-white overflow-hidden">
                <button
                  onClick={() => setOpenAccordion(openAccordion === 'returns' ? null : 'returns')}
                  className="w-full p-3.5 text-left text-xs uppercase tracking-wider font-semibold text-charcoal-900 flex items-center justify-between"
                >
                  <span>{returnWindowDays}-Day Return & Size Exchange Policy</span>
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${openAccordion === 'returns' ? 'rotate-180' : ''}`}
                  />
                </button>
                {openAccordion === 'returns' && (
                  <div className="p-4 pt-0 text-xs text-charcoal-600 space-y-2 border-t border-ivory-100 font-light">
                    <p>• We offer a {returnWindowDays}-day complimentary doorstep size exchange if your pair doesn't fit perfectly.</p>
                    <p>• Footwear must be unworn, in original packaging with dust bag and authenticity cards intact.</p>
                    <p>• Easy 1-click exchange initiation through your customer dashboard.</p>
                  </div>
                )}
              </div>
            </div>

          </div>
        </div>

        {/* Customer Reviews Section */}
        <div className="mt-20 pt-12 border-t border-ivory-300">
          <div className="max-w-4xl mx-auto">
            <div className="text-center mb-10">
              <span className="text-[11px] uppercase tracking-widest text-sand-600 font-semibold block mb-1">
                Patron Testimonies
              </span>
              <h2 className="font-serif text-3xl font-medium text-charcoal-950">
                Customer Chronicles & Reviews
              </h2>
            </div>

            {/* Reviews Summary Header */}
            <div className="bg-white p-6 sm:p-8 rounded-xs border border-ivory-200 shadow-sm mb-8 flex flex-col sm:flex-row items-center justify-between gap-6">
              <div className="text-center sm:text-left">
                <div className="flex items-center gap-2 justify-center sm:justify-start">
                  <span className="font-serif text-4xl font-bold text-charcoal-950">{product.rating}</span>
                  <div className="flex text-sand-400">
                    {[...Array(5)].map((_, i) => (
                      <Star key={i} className="w-5 h-5 fill-current" />
                    ))}
                  </div>
                </div>
                <p className="text-xs text-charcoal-500 mt-1">
                  Based on {reviewsList.length} wearer ratings across India
                </p>
              </div>

              <div className="text-center sm:text-right">
                <p className="text-xs text-emerald-700 font-semibold flex items-center gap-1 justify-center sm:justify-end">
                  <CheckCircle2 className="w-4 h-4" /> 100% Verified Purchases
                </p>
                <p className="text-[11px] text-charcoal-500 mt-0.5">Ratings from Footzi patrons</p>
              </div>
            </div>

            {/* List of Reviews */}
            <div className="space-y-4 mb-12">
              {reviewsList.map((rev) => (
                <div key={rev.id} className="bg-white p-6 rounded-xs border border-ivory-200 shadow-sm space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1">
                      {[...Array(rev.rating)].map((_, i) => (
                        <Star key={i} className="w-3.5 h-3.5 fill-sand-400 text-sand-400" />
                      ))}
                    </div>
                    <span className="text-[11px] text-charcoal-400">{rev.date}</span>
                  </div>

                  <h3 className="font-serif text-base font-semibold text-charcoal-900">
                    "{rev.title}"
                  </h3>

                  <p className="text-xs text-charcoal-600 leading-relaxed font-light">
                    {rev.comment}
                  </p>

                  <div className="pt-2 border-t border-ivory-100 flex items-center justify-between text-[11px] text-charcoal-500">
                    <span className="font-medium text-charcoal-800">
                      {rev.author} • {rev.city}
                    </span>
                    <span className="bg-ivory-100 px-2 py-0.5 rounded-xs text-[10px] text-charcoal-600">
                      Size: {rev.sizePurchased}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Review Submission Form */}
            <div className="bg-white p-6 sm:p-8 rounded-xs border border-ivory-200 shadow-sm">
              <h3 className="font-serif text-lg font-medium text-charcoal-950 mb-1 flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-sand-600" />
                Share Your Footzi Experience
              </h3>
              <p className="text-xs text-charcoal-500 mb-6">
                Tell fellow patrons how this pair fits, feels, and performs in Indian environments.
              </p>

              {!isAuthenticated ? (
                <div className="p-4 bg-ivory-50 border border-ivory-300 rounded-xs text-xs text-charcoal-700 flex flex-wrap items-center justify-between gap-3">
                  <span>Sign in to share your experience. Reviews from verified buyers are marked as such.</span>
                  <Link to="/login" className="font-semibold text-charcoal-900 underline underline-offset-2">
                    Sign in
                  </Link>
                </div>
              ) : reviewSubmitted ? (
                <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xs text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                  <span>Thank you! Your review has been published.</span>
                </div>
              ) : (
                <form onSubmit={handleReviewSubmit} className="space-y-4 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="text-charcoal-700 font-medium">Your Rating:</span>
                    <div className="flex gap-1">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setReviewRating(s)}
                          aria-label={`${s} star${s === 1 ? '' : 's'}`}
                          aria-pressed={s === reviewRating}
                          className="p-1 rounded-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-charcoal-900"
                        >
                          <Star
                            className={`w-4 h-4 ${
                              s <= reviewRating ? 'fill-sand-400 text-sand-400' : 'text-charcoal-300'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-semibold text-charcoal-700 uppercase mb-1">
                        Posting As
                      </label>
                      <div className="w-full bg-ivory-100 border border-ivory-300 p-2 text-xs rounded-xs text-charcoal-700">
                        {user?.name}
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-charcoal-700 uppercase mb-1">
                        City / State
                      </label>
                      <input
                        type="text"
                        value={reviewCity}
                        onChange={(e) => setReviewCity(e.target.value)}
                        placeholder="e.g. Lucknow, UP"
                        className="w-full bg-ivory-50 border border-ivory-300 p-2 text-xs rounded-xs focus:outline-none focus:border-charcoal-900"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-charcoal-700 uppercase mb-1">
                      Review Headline
                    </label>
                    <input
                      type="text"
                      value={reviewTitle}
                      onChange={(e) => setReviewTitle(e.target.value)}
                      placeholder="e.g. Sublime leather quality and perfect arch fit"
                      className="w-full bg-ivory-50 border border-ivory-300 p-2 text-xs rounded-xs focus:outline-none focus:border-charcoal-900"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-charcoal-700 uppercase mb-1">
                      Detailed Impressions
                    </label>
                    <textarea
                      required
                      rows={3}
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder="Describe the break-in, comfort during daily commutes, and overall craftsmanship..."
                      className="w-full bg-ivory-50 border border-ivory-300 p-2 text-xs rounded-xs focus:outline-none focus:border-charcoal-900"
                    />
                  </div>

                  {reviewError && (
                    <p role="alert" className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-xs p-2">{reviewError}</p>
                  )}

                  <Button type="submit" variant="primary" size="md" isLoading={submitReviewMutation.isPending}>
                    Publish Review
                  </Button>
                </form>
              )}
            </div>
          </div>
        </div>

        {/* Related Footwear Collection */}
        {relatedProducts.length > 0 && (
          <div className="mt-24 pt-12 border-t border-ivory-300">
            <div className="flex items-center justify-between mb-8">
              <div>
                <span className="text-[11px] uppercase tracking-widest text-sand-600 font-semibold block mb-1">
                  You May Also Admire
                </span>
                <h2 className="font-serif text-2xl sm:text-3xl font-medium text-charcoal-950">
                  Complementary {product.category} Silhouettes
                </h2>
              </div>
              <Link to={`/shop?category=${product.category}`} className="text-xs uppercase tracking-widest text-charcoal-800 hover:text-charcoal-950 font-medium">
                View All
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {relatedProducts.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </div>
        )}

        <RecentlyViewed excludeId={product.id} />
      </div>

      {/* Indian Shoe Size Conversion Guide Modal */}
      <SizeGuideModal isOpen={sizeGuideOpen} onClose={() => setSizeGuideOpen(false)} />

      {/* Sticky Mobile Add-to-Bag Bar */}
      {showStickyBar && (
        <div
          data-testid="sticky-mobile-cta"
          className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-ivory-300 p-3 shadow-2xl animate-fade-in"
        >
          <div className="max-w-md mx-auto flex items-center justify-between gap-3">
            <img
              src={activeImages[activeImageIndex] || activeImages[0]}
              alt={product.name}
              className="w-11 h-12 object-cover rounded-xs border border-ivory-300 shrink-0 bg-ivory-200"
            />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-charcoal-900 truncate">{product.name}</p>
              <div className="flex items-center gap-1.5 text-[11px] text-charcoal-600 mt-0.5">
                <span className="font-bold text-charcoal-950">{formatINR(activePrice)}</span>
                <span>•</span>
                <span className="bg-ivory-200 px-1.5 py-0.5 rounded-xs font-semibold text-charcoal-800">
                  {selectedSize}
                </span>
              </div>
            </div>
            <Button
              variant="primary"
              size="sm"
              disabled={isOutOfStock}
              onClick={handleAddToCart}
              aria-label={isOutOfStock ? 'Sold Out' : 'Quick add to bag'}
              className="px-4 py-2.5 text-xs whitespace-nowrap shrink-0 flex items-center gap-1.5 shadow-md"
            >
              {isAddedFeedback ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  Added!
                </>
              ) : isOutOfStock ? (
                'Sold Out'
              ) : (
                <>
                  <ShoppingBag className="w-3.5 h-3.5" />
                  Add to Bag
                </>
              )}
            </Button>
          </div>
        </div>
      )}

      {/* Fullscreen High-Resolution Image Lightbox */}
      <ImageLightbox
        isOpen={lightboxOpen}
        onClose={() => setLightboxOpen(false)}
        images={activeImages}
        currentIndex={activeImageIndex}
        onIndexChange={setActiveImageIndex}
        productName={product.name}
        craftsmanshipDetail={product.material || product.craftsmanshipLocation}
      />
    </div>
  );
};
