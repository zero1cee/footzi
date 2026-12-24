import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { X, Star, Check, ShoppingBag, ArrowRight, Maximize2, ChevronLeft, ChevronRight } from 'lucide-react';
import { useCartStore } from '@/store/useCartStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { formatINR, optimizeImageUrl, getColorImages, isLightColor } from '@/lib/utils';
import { ShoeSize } from '@/types';
import { Button } from '@/components/ui/Button';
import { useDialogA11y } from '@/hooks/useDialogA11y';
import { ImageLightbox } from './ImageLightbox';
import { SizeGuideModal } from './SizeGuideModal';

export const QuickViewModal: React.FC = () => {
  const { quickViewProduct, setQuickViewProduct, addItem } = useCartStore();
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [selectedSize, setSelectedSize] = useState<ShoeSize | null>(null);
  const [selectedColor, setSelectedColor] = useState<{ name: string; hex: string } | null>(null);
  const [isAdded, setIsAdded] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);
  const galleryRef = useRef<HTMLDivElement>(null);

  const activeImages = quickViewProduct
    ? getColorImages(quickViewProduct, selectedColor?.name)
    : [];

  const scrollToAngle = (index: number) => {
    setSelectedImageIndex(index);
    const el = galleryRef.current;
    if (el && el.clientWidth > 0 && typeof el.scrollTo === 'function') {
      el.scrollTo({ left: index * el.clientWidth, behavior: 'smooth' });
    }
  };

  const handleGalleryScroll = () => {
    const el = galleryRef.current;
    if (!el || el.clientWidth <= 0 || !quickViewProduct) return;
    const nextIdx = Math.max(
      0,
      Math.min(activeImages.length - 1, Math.round(el.scrollLeft / el.clientWidth))
    );
    if (nextIdx !== selectedImageIndex) {
      setSelectedImageIndex(nextIdx);
    }
  };

  useEffect(() => {
    if (quickViewProduct) {
      setSelectedImageIndex(0);
      if (galleryRef.current) {
        galleryRef.current.scrollLeft = 0;
      }
      setSelectedSize(quickViewProduct.sizes[0] || null);
      if (quickViewProduct.colors.length > 0) {
        setSelectedColor({
          name: quickViewProduct.colors[0].name,
          hex: quickViewProduct.colors[0].hex,
        });
      }
      setIsAdded(false);
    }
  }, [quickViewProduct]);

  const dialogRef = useDialogA11y<HTMLDivElement>(Boolean(quickViewProduct), () => setQuickViewProduct(null));
  const isV62 = useSettingsStore((s) => s.settings.storefrontTheme) !== 'classic';

  if (!quickViewProduct) return null;

  const currentVariant = quickViewProduct.variants.find(
    (v) => v.size === selectedSize && (!selectedColor || v.color === selectedColor.name)
  );

  const availableStock = currentVariant ? currentVariant.stock : 0;
  const isOutOfStock = availableStock <= 0;

  const handleAddToCart = () => {
    if (!selectedSize || !selectedColor) return;
    addItem(quickViewProduct, selectedSize, selectedColor.name, selectedColor.hex, 1);
    setIsAdded(true);
    setTimeout(() => {
      setIsAdded(false);
      setQuickViewProduct(null);
    }, 1200);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4 sm:p-6 lg:p-8">
      {/* Backdrop */}
      <div
        aria-hidden="true"
        className="fixed inset-0 bg-charcoal-950/70 backdrop-blur-sm transition-opacity"
        onClick={() => setQuickViewProduct(null)}
      />

      {/* Modal Dialog */}
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Quick view: ${quickViewProduct.name}`}
        tabIndex={-1}
        className={`relative max-w-3xl w-full shadow-2xl border overflow-y-auto no-scrollbar overscroll-contain max-h-[90vh] z-10 animate-fade-in focus:outline-none ${
          isV62 ? 'bg-[#ECEEEB] rounded-[28px] border-[#DFE3DC]' : 'bg-ivory-100 rounded-sm border-ivory-300'
        }`}
      >
        {/* Sticky Close Button so it stays accessible while scrolling on mobile */}
        <div className="sticky top-0 z-30 h-0 overflow-visible flex justify-end pointer-events-none">
          <button
            onClick={() => setQuickViewProduct(null)}
            className={`mt-3.5 mr-3.5 sm:mt-4 sm:mr-4 pointer-events-auto w-8 h-8 rounded-full flex items-center justify-center transition-colors shadow-xs focus:outline-none focus-visible:ring-2 ${
              isV62
                ? 'bg-white/95 hover:bg-[#F3F5F2] text-[#181A18] border border-[#E5E8E3] focus-visible:ring-[#3B664A]'
                : 'bg-ivory-200/95 hover:bg-ivory-300 text-charcoal-800 focus-visible:ring-charcoal-700'
            }`}
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2">
          {/* Product Gallery: Horizontal Swipe Carousel (keeps vertical page/modal scroll free) */}
          <div className={`p-3.5 sm:p-5 md:p-6 flex items-center justify-center ${isV62 ? 'bg-[#F4F6F3]' : 'bg-ivory-200/60'}`}>
            <div
              className={`aspect-[4/3] max-h-[38vh] md:aspect-square md:max-h-[55vh] w-full overflow-hidden bg-white shadow-inner relative ${
                isV62 ? 'rounded-[20px]' : 'rounded-xs'
              }`}
            >
              <div
                ref={galleryRef}
                onScroll={handleGalleryScroll}
                aria-label="Scrollable shoe gallery"
                className="flex flex-row h-full w-full overflow-x-auto overflow-y-hidden snap-x snap-mandatory no-scrollbar scroll-smooth"
              >
                {activeImages.map((img, idx) => (
                  <div
                    key={`${selectedColor?.name || 'default'}-${img}-${idx}`}
                    onClick={() => {
                      setSelectedImageIndex(idx);
                      setLightboxOpen(true);
                    }}
                    className="w-full h-full shrink-0 snap-start snap-always flex items-center justify-center p-4 sm:p-6 cursor-pointer group"
                  >
                    <img
                      decoding="async"
                      loading={idx === 0 ? 'eager' : 'lazy'}
                      src={optimizeImageUrl(img, 800)}
                      alt={`${quickViewProduct.name}, ${selectedColor?.name || 'default'}, view ${idx + 1}`}
                      className={`w-full h-full object-contain object-center transition-transform duration-300 group-hover:scale-105 ${
                        isV62 ? 'mix-blend-multiply' : ''
                      }`}
                    />
                  </div>
                ))}
              </div>

              {/* Angle Counter & Bottom Horizontal Control Bar (aligned cleanly with Inspect) */}
              {activeImages.length > 1 && (
                <>
                  <div className="absolute top-3 left-3 bg-white/90 backdrop-blur-xs text-[#181A18] border border-[#E5E8E3] px-2.5 py-1 rounded-full text-[10px] font-semibold tracking-wider shadow-xs pointer-events-none z-10">
                    {selectedImageIndex + 1} / {activeImages.length}
                  </div>

                  <div className="absolute bottom-3 left-3 flex items-center gap-1 bg-white/90 backdrop-blur-xs px-2 py-1.5 rounded-full border border-[#E5E8E3] shadow-xs z-10">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        scrollToAngle(Math.max(0, selectedImageIndex - 1));
                      }}
                      disabled={selectedImageIndex === 0}
                      aria-label="Previous shoe angle"
                      className="text-charcoal-600 hover:text-[#111311] disabled:opacity-30 transition-colors cursor-pointer disabled:cursor-default focus:outline-none"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    {activeImages.map((_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          scrollToAngle(idx);
                        }}
                        aria-label={`View angle ${idx + 1}`}
                        aria-pressed={selectedImageIndex === idx}
                        className={`h-1.5 rounded-full transition-all cursor-pointer focus:outline-none ${
                          selectedImageIndex === idx
                            ? 'w-4 bg-[#111311]'
                            : 'w-1.5 bg-[#C5CBC3] hover:bg-[#3B664A]'
                        }`}
                      />
                    ))}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        scrollToAngle(Math.min(activeImages.length - 1, selectedImageIndex + 1));
                      }}
                      disabled={selectedImageIndex >= activeImages.length - 1}
                      aria-label="Next shoe angle"
                      className="text-charcoal-600 hover:text-[#111311] disabled:opacity-30 transition-colors cursor-pointer disabled:cursor-default focus:outline-none"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </>
              )}

              {/* Fixed Inspect Button in bottom-right corner over current shoe */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxOpen(true);
                }}
                className={`absolute bottom-3 right-3 bg-charcoal-950/85 hover:bg-charcoal-900 text-ivory-100 backdrop-blur-xs px-3 py-1.5 rounded-full text-[10px] font-medium tracking-wider flex items-center gap-1 shadow-md border transition-all cursor-pointer z-10 focus:outline-none ${
                  isV62 ? 'border-[#98C19F]/40' : 'border-sand-500/40'
                }`}
                aria-label="Inspect craftsmanship"
              >
                <Maximize2 className={`w-3 h-3 ${isV62 ? 'text-[#98C19F]' : 'text-sand-400'}`} />
                <span>Inspect</span>
              </button>
            </div>
          </div>

          {/* Product Details & Selection */}
          <div className={`p-5 sm:p-6 md:p-8 flex flex-col justify-between ${isV62 ? 'bg-white' : 'bg-ivory-50'}`}>
            <div>
              <div className={`flex items-center gap-2 text-xs uppercase tracking-widest font-semibold mb-1 ${isV62 ? 'text-[#3B664A]' : 'text-sand-600'}`}>
                <span>{quickViewProduct.category}</span>
                <span>•</span>
                <span className="text-charcoal-500 font-normal">Agra Atelier</span>
              </div>

              <h2 className={isV62 ? 'text-xl sm:text-2xl font-semibold text-[#181A18] leading-tight' : 'font-serif text-2xl font-medium text-charcoal-900 leading-tight'}>
                {quickViewProduct.name}
              </h2>

              <div className="flex items-center gap-2 mt-2">
                <div className="flex items-center text-xs text-charcoal-800 font-medium">
                  <Star className={`w-3.5 h-3.5 mr-1 ${isV62 ? 'fill-[#3B664A] text-[#3B664A]' : 'fill-sand-400 text-sand-400'}`} />
                  {quickViewProduct.rating}
                </div>
                <span className="text-charcoal-400 text-xs">
                  ({quickViewProduct.reviewCount} reviews)
                </span>
              </div>

              {/* Price */}
              <div className="flex items-baseline gap-3 my-3.5 sm:my-4">
                <span className="text-xl font-bold text-charcoal-950 font-sans">
                  {formatINR(currentVariant?.priceOverride ?? quickViewProduct.price)}
                </span>
                {quickViewProduct.originalPrice > (currentVariant?.priceOverride ?? quickViewProduct.price) && (
                  <span className="text-sm text-charcoal-400 line-through">
                    {formatINR(quickViewProduct.originalPrice)}
                  </span>
                )}
                {quickViewProduct.discountPercent > 0 && (
                  <span
                    className={`text-[11px] font-semibold px-2.5 py-0.5 ${
                      isV62 ? 'bg-[#E3F2E7] text-[#2F6242] rounded-full' : 'text-emerald-800 bg-emerald-100 rounded-xs'
                    }`}
                  >
                    Save {quickViewProduct.discountPercent}%
                  </span>
                )}
              </div>

              <p className="text-xs text-charcoal-600 line-clamp-3 leading-relaxed mb-4 sm:mb-5">
                {quickViewProduct.description}
              </p>

              {/* Color Selector */}
              {quickViewProduct.colors.length > 0 && (
                <div className="mb-4">
                  <div className="text-xs uppercase tracking-wider text-charcoal-700 font-medium mb-2 flex justify-between">
                    <span>Color: <strong>{selectedColor?.name}</strong></span>
                  </div>
                  <div className="flex gap-2">
                    {quickViewProduct.colors.map((c) => {
                      const isLight = isLightColor(c.hex);
                      const isSelected = selectedColor?.name === c.name;
                      return (
                        <button
                          key={c.name}
                          type="button"
                          onClick={() => {
                            const prevHasOwn = Boolean(
                              quickViewProduct.colors
                                .find((col) => col.name === selectedColor?.name)
                                ?.images?.filter(Boolean).length
                            );
                            const nextHasOwn = Boolean(c.images?.filter(Boolean).length);
                            setSelectedColor({ name: c.name, hex: c.hex });
                            if (nextHasOwn || prevHasOwn) {
                              setSelectedImageIndex(0);
                              if (galleryRef.current) {
                                galleryRef.current.scrollLeft = 0;
                              }
                            } else {
                              scrollToAngle(c.imageIndex);
                            }
                            const sizesForColour = quickViewProduct.variants.filter((v) => v.color === c.name).map((v) => v.size);
                            if (sizesForColour.length > 0 && !(selectedSize && sizesForColour.includes(selectedSize))) {
                              setSelectedSize(quickViewProduct.sizes.find((s) => sizesForColour.includes(s)) ?? sizesForColour[0]);
                            }
                          }}
                          aria-label={`Select shade ${c.name}`}
                          aria-pressed={isSelected}
                          className={`w-7 h-7 rounded-full border-2 flex items-center justify-center transition-all ${
                            isSelected
                              ? isV62
                                ? 'border-[#111311] ring-2 ring-[#3B664A]/35 scale-105'
                                : 'border-charcoal-900 ring-2 ring-sand-400/50 scale-105'
                              : isLight
                                ? 'border-charcoal-300 hover:scale-105'
                                : 'border-white hover:scale-105'
                          }`}
                          style={{ backgroundColor: c.hex }}
                          title={c.name}
                        >
                          {isSelected && (
                            <Check className={`w-3 h-3 ${isLight ? 'text-charcoal-950' : 'text-white drop-shadow'}`} />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Size Selector */}
              <div className="mb-5 sm:mb-6">
                <div className="text-xs uppercase tracking-wider text-charcoal-700 font-medium mb-2 flex justify-between">
                  <span>Shoe Size: <strong>{selectedSize}</strong></span>
                  <button
                    type="button"
                    onClick={() => setSizeGuideOpen(true)}
                    className={`text-[11px] underline cursor-pointer ${isV62 ? 'text-[#3B664A]' : 'text-sand-600'}`}
                  >
                    Indian Fit Guide
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {quickViewProduct.sizes.map((size) => {
                    const variantForSize = quickViewProduct.variants.find(
                      (v) => v.size === size && (!selectedColor || v.color === selectedColor.name)
                    );
                    const isAvailable = variantForSize ? variantForSize.stock > 0 : false;

                    return (
                      <button
                        key={size}
                        disabled={!isAvailable}
                        onClick={() => setSelectedSize(size)}
                        className={`py-2 text-xs font-semibold border transition-all ${
                          isV62 ? 'rounded-xl' : 'rounded-xs'
                        } ${
                          selectedSize === size
                            ? isV62
                              ? 'bg-[#111311] text-white border-[#111311] shadow-sm'
                              : 'bg-charcoal-900 text-white border-charcoal-900 shadow-sm'
                            : isAvailable
                            ? isV62
                              ? 'bg-white text-[#181A18] border-[#DFE3DC] hover:border-[#3B664A]'
                              : 'bg-white text-charcoal-800 border-ivory-300 hover:border-charcoal-700'
                            : 'bg-ivory-200 text-charcoal-400 border-ivory-200 line-through cursor-not-allowed opacity-50'
                        }`}
                      >
                        {size}
                      </button>
                    );
                  })}
                </div>
                {availableStock > 0 && availableStock <= 5 && (
                  <p className="text-[11px] text-amber-700 font-medium mt-1.5">
                    Only {availableStock} pairs remaining in this size!
                  </p>
                )}
              </div>
            </div>

            {/* Actions */}
            <div className={`space-y-3 pt-4 border-t ${isV62 ? 'border-[#ECEEEB]' : 'border-ivory-200'}`}>
              <Button
                variant="primary"
                size="md"
                disabled={isOutOfStock || !selectedSize}
                onClick={handleAddToCart}
                className={`w-full flex items-center justify-center gap-2 ${
                  isV62 ? '!rounded-full !bg-[#111311] hover:!bg-[#3B664A]' : ''
                }`}
              >
                {isAdded ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-400" />
                    Added to Bag!
                  </>
                ) : isOutOfStock ? (
                  'Out of Stock'
                ) : (
                  <>
                    <ShoppingBag className="w-4 h-4" />
                    Add to Bag
                  </>
                )}
              </Button>

              <Link
                to={`/product/${quickViewProduct.slug}`}
                onClick={() => setQuickViewProduct(null)}
                className={`text-xs uppercase tracking-widest font-medium flex items-center justify-center gap-1.5 py-1 text-center ${
                  isV62 ? 'text-[#3B664A] hover:text-[#181A18]' : 'text-charcoal-700 hover:text-charcoal-950'
                }`}
              >
                View Full Product Details & Craft Notes <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Fullscreen High-Resolution Image Lightbox */}
      <ImageLightbox
        isOpen={lightboxOpen}
        onClose={() => setLightboxOpen(false)}
        images={activeImages}
        currentIndex={selectedImageIndex}
        onIndexChange={setSelectedImageIndex}
        productName={quickViewProduct.name}
        craftsmanshipDetail={quickViewProduct.material || quickViewProduct.craftsmanshipLocation}
      />

      <SizeGuideModal isOpen={sizeGuideOpen} onClose={() => setSizeGuideOpen(false)} />
    </div>
  );
};
