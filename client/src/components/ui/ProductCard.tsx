import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, Eye, Star } from 'lucide-react';
import { Product } from '@/types';
import { formatINR, optimizeImageUrl, buildImageSrcSet, getColorImages } from '@/lib/utils';
import { useCartStore } from '@/store/useCartStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { Badge } from './Badge';

interface ProductCardProps {
  product: Product;
  compactMobile?: boolean;
  priority?: boolean;
  className?: string;
}

export const ProductCard: React.FC<ProductCardProps> = ({ product, compactMobile = false, priority = false, className = '' }) => {
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [selectedColorName, setSelectedColorName] = useState<string | null>(null);
  const [isHovered, setIsHovered] = useState(false);
  const { toggleWishlist, isInWishlist, setQuickViewProduct } = useCartStore();
  const storefrontTheme = useSettingsStore((s) => s.settings.storefrontTheme);
  const isV62 = storefrontTheme !== 'classic';
  const wishlisted = isInWishlist(product.id);

  const selectedColorObj = selectedColorName
    ? product.colors.find((c) => c.name === selectedColorName)
    : undefined;
  const hasDedicatedColorImages = Boolean(selectedColorObj?.images && selectedColorObj.images.filter(Boolean).length > 0);
  const activeGallery = selectedColorName ? getColorImages(product, selectedColorName) : product.images;
  const productHref = selectedColorName
    ? `/product/${product.slug}?color=${encodeURIComponent(selectedColorName)}`
    : `/product/${product.slug}`;

  // If there is a secondary image and card is hovered (and color isn't manually switched to a shared index), show secondary image
  const displayImage = hasDedicatedColorImages
    ? isHovered && activeGallery.length > 1
      ? activeGallery[1]
      : activeGallery[0]
    : isHovered && product.images.length > 1 && selectedImageIndex === 0
      ? product.images[1]
      : product.images[selectedImageIndex] || product.images[0];

  return (
    <div
      className={`${
        isV62
          ? `group relative flex flex-col h-full bg-white border border-[#E5E8E3]/80 overflow-hidden transition-all duration-300 hover:shadow-[0_10px_30px_rgba(0,0,0,0.06)] hover:-translate-y-0.5 ${
              compactMobile ? 'rounded-[18px] sm:rounded-[22px] lg:rounded-[24px] p-1.5 sm:p-2' : 'rounded-[24px] p-2'
            }`
          : `group relative flex flex-col h-full bg-ivory-50 border border-ivory-200/90 rounded-sm overflow-hidden transition-all duration-300 hover:border-sand-300 hover:shadow-card`
      } ${className}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Image container */}
      <div
        className={`relative aspect-square w-full overflow-hidden ${
          isV62
            ? compactMobile
              ? 'bg-[#F4F6F3] rounded-[14px] sm:rounded-[16px] lg:rounded-[18px]'
              : 'bg-[#F4F6F3] rounded-[18px]'
            : 'bg-white'
        }`}
      >
        <Link
          to={productHref}
          className={`flex items-center justify-center w-full h-full ${
            compactMobile ? 'p-2.5 sm:p-3.5 lg:p-4' : 'p-3 sm:p-4'
          }`}
        >
          <img
            src={optimizeImageUrl(displayImage, 480)}
            srcSet={buildImageSrcSet(displayImage, [280, 400, 600])}
            sizes="(max-width: 639px) 45vw, (max-width: 1023px) 44vw, 340px"
            width={480}
            height={480}
            alt={`${product.name} — ${product.category} footwear by ${product.brand || 'Footzi'}`}
            decoding="async"
            ref={priority ? (el) => el?.setAttribute('fetchpriority', 'high') : undefined}
            className={`w-full h-full object-contain object-center transition-transform duration-500 ease-out group-hover:scale-105 ${
              isV62 ? 'mix-blend-multiply' : ''
            }`}
            loading={priority ? 'eager' : 'lazy'}
            onError={(e) => {
              const target = e.currentTarget;
              if (!target.src.includes('placeholder-shoe.svg')) {
                target.src = '/images/placeholder-shoe.svg';
              }
            }}
          />
        </Link>

        {/* Top Badges */}
        <div
          className={`absolute flex flex-col gap-1 z-10 ${
            compactMobile ? 'top-2 left-2 sm:top-2.5 sm:left-2.5 lg:top-3 lg:left-3' : 'top-3 left-3 gap-1.5'
          }`}
        >
          {product.badge && (
            <Badge
              variant={product.badge === 'Artisan Heritage' ? 'sand' : 'default'}
              className={compactMobile ? 'hidden sm:inline-flex' : ''}
            >
              {product.badge}
            </Badge>
          )}
          {product.discountPercent > 0 && (
            <span
              className={`text-[10px] font-semibold tracking-wider w-max px-2 sm:px-2.5 py-0.5 ${
                isV62 ? 'bg-[#E3F2E7] text-[#2F6242] rounded-full' : 'text-white bg-charcoal-900 rounded-xs'
              }`}
            >
              -{product.discountPercent}%
            </span>
          )}
        </div>

        {/* Wishlist Button */}
        <button
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleWishlist(product.id);
          }}
          aria-label={wishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
          className={`absolute z-10 rounded-full bg-white/90 backdrop-blur-sm flex items-center justify-center text-charcoal-700 hover:text-red-600 hover:bg-white transition-colors duration-200 shadow-sm ${
            compactMobile
              ? 'top-2 right-2 sm:top-2.5 sm:right-2.5 lg:top-3 lg:right-3 w-8 h-8 sm:w-9 sm:h-9 lg:w-10 lg:h-10'
              : 'top-3 right-3 w-10 h-10'
          }`}
        >
          <Heart
            className={`transition-transform duration-200 ${
              compactMobile ? 'w-3.5 h-3.5 sm:w-4 sm:h-4' : 'w-4 h-4'
            } ${wishlisted ? 'fill-red-600 text-red-600 scale-110' : 'text-charcoal-800'}`}
          />
        </button>

        {/* Mobile Quick View Action (always accessible on touch devices) */}
        <button
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setQuickViewProduct(product);
          }}
          aria-label={`Quick view ${product.name}`}
          className={`${
            compactMobile
              ? 'lg:hidden bottom-2 right-2 sm:bottom-2.5 sm:right-2.5 w-8 h-8 sm:w-9 sm:h-9'
              : 'sm:hidden bottom-3 right-3 w-9 h-9'
          } absolute z-10 rounded-full bg-white/95 backdrop-blur-sm flex items-center justify-center text-charcoal-800 shadow-md border hover:bg-charcoal-900 hover:text-white transition-colors ${
            isV62 ? 'border-[#DFE3DC]' : 'border-ivory-300'
          }`}
        >
          <Eye className={compactMobile ? 'w-3.5 h-3.5 sm:w-4 sm:h-4' : 'w-4 h-4'} />
        </button>

        {/* Quick View pill button */}
        <div
          className={`${
            compactMobile ? 'hidden lg:block' : 'hidden sm:block'
          } absolute inset-x-3 bottom-3 opacity-0 group-hover:opacity-100 transition-opacity duration-300 z-10`}
        >
          <button
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setQuickViewProduct(product);
            }}
            className={`w-full py-2.5 px-3 backdrop-blur-md text-[11px] font-medium tracking-widest uppercase transition-all duration-200 flex items-center justify-center gap-1.5 shadow-md ${
              isV62
                ? 'bg-white/95 hover:bg-[#111311] hover:text-white text-[#181A18] rounded-full'
                : 'bg-white/95 hover:bg-charcoal-900 hover:text-white text-charcoal-900 rounded-xs'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            Quick View
          </button>
        </div>
      </div>

      {/* Product Information */}
      <div className={`flex flex-col flex-1 ${compactMobile ? 'p-2.5 sm:p-3.5 lg:p-4' : 'p-4'}`}>
        {/* Category & Rating */}
        <div className="flex items-center justify-between text-xs text-charcoal-500 mb-1 gap-1.5">
          <span
            className={`uppercase font-semibold truncate text-[10px] ${
              compactMobile ? 'tracking-wider sm:tracking-widest' : 'tracking-widest'
            } ${isV62 ? 'text-[#3B664A]' : 'text-sand-600'}`}
          >
            {product.category}
          </span>
          {product.reviewCount > 0 ? (
            <div className="flex items-center gap-0.5 sm:gap-1 text-[11px] sm:text-xs text-charcoal-700 shrink-0">
              <Star className={`w-3 h-3 ${isV62 ? 'fill-[#3B664A] text-[#3B664A]' : 'fill-sand-400 text-sand-400'}`} />
              <span>{product.rating}</span>
              <span className={`${compactMobile ? 'hidden sm:inline' : 'inline'} text-charcoal-400`}>
                ({product.reviewCount})
              </span>
            </div>
          ) : (
            <span className={`${compactMobile ? 'hidden sm:inline' : 'inline'} text-[10px] uppercase tracking-wider text-charcoal-400 font-medium`}>
              Atelier Edit
            </span>
          )}
        </div>

        {/* Product Title */}
        <Link to={productHref} className={`${isV62 ? 'group-hover:text-[#3B664A]' : 'group-hover:text-sand-600'} transition-colors duration-200`}>
          <h3
            className={
              isV62
                ? `${
                    compactMobile
                      ? 'text-[13px] sm:text-[15px] lg:text-base line-clamp-2 sm:line-clamp-1 mb-1'
                      : 'text-base line-clamp-1'
                  } font-semibold text-[#181A18] leading-snug`
                : `font-serif ${
                    compactMobile ? 'text-sm sm:text-base lg:text-lg line-clamp-2 sm:line-clamp-1 mb-1' : 'text-lg line-clamp-1'
                  } font-medium text-charcoal-900 leading-snug`
            }
          >
            {product.name}
          </h3>
        </Link>
        <p className={`${compactMobile ? 'hidden sm:block text-xs mb-2.5' : 'block text-[11px] mb-3'} text-charcoal-500 line-clamp-1`}>
          {product.subtitle}
        </p>

        {/* Color swatches preview */}
        {product.colors.length > 0 && (
          <div className={`${compactMobile ? 'hidden sm:flex' : 'flex'} items-center gap-1.5 mb-3`}>
            {product.colors.map((c) => {
              const isSelected = selectedColorName ? selectedColorName === c.name : selectedImageIndex === c.imageIndex;
              return (
                <button
                  key={c.name}
                  type="button"
                  aria-label={`Preview ${c.name} shade`}
                  onClick={() => {
                    setSelectedColorName(c.name);
                    setSelectedImageIndex(c.images && c.images.length > 0 ? 0 : c.imageIndex);
                  }}
                  className={`w-3.5 h-3.5 rounded-full border transition-all ${
                    isSelected
                      ? 'ring-1 ring-charcoal-900 ring-offset-1 scale-110'
                      : 'border-charcoal-300 hover:scale-105'
                  }`}
                  style={{ backgroundColor: c.hex }}
                  title={c.name}
                />
              );
            })}
            <span className="text-[10px] text-charcoal-400 ml-1">
              {product.colors.length} {product.colors.length > 1 ? 'shades' : 'shade'}
            </span>
          </div>
        )}

        {/* Footer: Price & Sizes */}
        <div
          className={`mt-auto border-t flex items-center justify-between gap-1.5 ${
            compactMobile ? 'pt-2 sm:pt-2.5 lg:pt-3' : 'pt-3'
          } ${isV62 ? 'border-[#ECEEEB]' : 'border-ivory-200/80'}`}
        >
          <div className={`flex items-baseline flex-wrap ${compactMobile ? 'gap-x-1.5 gap-y-0' : 'gap-2'}`}>
            <span
              className={`font-sans font-semibold text-charcoal-900 ${
                compactMobile ? 'text-[13px] sm:text-sm' : 'text-sm'
              }`}
            >
              {formatINR(product.price)}
            </span>
            {product.originalPrice > product.price && (
              <span
                className={`text-charcoal-400 line-through ${
                  compactMobile ? 'text-[11px] sm:text-xs' : 'text-xs'
                }`}
              >
                {formatINR(product.originalPrice)}
              </span>
            )}
          </div>

          <div
            className={`${
              compactMobile ? 'hidden sm:block' : 'block'
            } text-[10px] uppercase tracking-wider text-charcoal-500 font-medium shrink-0`}
          >
            {product.sizes.length} {product.sizes.length === 1 ? 'Size' : 'Sizes'}
          </div>
        </div>
      </div>
    </div>
  );
};
