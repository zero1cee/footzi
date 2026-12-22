import { Request } from 'express';
import { Product } from '../models/Product.js';
import { cacheService } from '../utils/cache.js';
import { supportEmail } from './emailService.js';
import { settingsService, shippingFor } from './settingsService.js';

/** Public origin of the site. APP_URL wins, then Render's URL; avoids trusting Host header in production. */
export const publicBaseUrl = (req: Request): string => {
  const configured = process.env.APP_URL || process.env.RENDER_EXTERNAL_URL;
  if (configured) return configured.replace(/\/$/, '');
  if (process.env.NODE_ENV === 'production') return 'https://footzi.in';
  const proto = req.protocol === 'https' ? 'https' : 'http';
  const rawHost = String(req.get('host') || 'footzi.in').replace(/[^a-zA-Z0-9.:-]/g, '');
  return `${proto}://${rawHost || 'footzi.in'}`.replace(/\/$/, '');
};

const SITE_NAME = 'Footzi';
const LEGAL_NAME = 'FOOTZI LUXURY FOOTWEAR PRIVATE LIMITED';
export const DEFAULT_TITLE = 'Footzi – Trendy Sneakers & Footwear Online in India';
export const DEFAULT_DESCRIPTION =
  'Shop Footzi trendy sneakers, loafers, oxfords & boots online in India. Handcrafted in Agra from full-grain leather with express delivery & size exchange.';

export const escapeHtml = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** JSON that is safe to place inside a <script> tag: "</script>" in a product name cannot end the tag early. */
export const safeJson = (value: unknown): string =>
  JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/\u2028|\u2029/g, '');

const trimTo = (text: string, max: number): string => {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
};

const absolute = (base: string, url: string): string =>
  (/^https?:\/\//.test(url) ? url : `${base}${url.startsWith('/') ? '' : '/'}${url}`);

const safeIsoDate = (value: unknown): string | undefined => {
  if (!value) return undefined;
  const d = new Date(value as string | number | Date);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
};

const formatInr = (amount: number): string => `₹${Math.round(amount).toLocaleString('en-IN')}`;

export interface PageSeo {
  title: string;
  description: string;
  url: string;
  image?: string;
  type?: 'website' | 'product';
  noindex?: boolean;
  jsonLd?: Record<string, unknown>;
  extraJsonLd?: Record<string, unknown>[];
  bodyHtml?: string;
}

const CANONICAL_CATEGORIES = ['Sports', 'Sneakers', 'Oxfords', 'Boots', 'Slip-ons'] as const;

const CATEGORY_SEO: Record<string, { title: string; heading: string; description: string }> = {
  Sports: {
    title: 'Sports & Running Footwear Online in India — Footzi',
    heading: 'Sports & Performance Footwear',
    description:
      'Shop Footzi lightweight running trainers and athletic footwear in India. Cushioned midsoles, breathable uppers, and pan-India express shipping.',
  },
  Sneakers: {
    title: 'Trendy Sneakers Online in India — Footzi',
    heading: 'Trendy Sneakers & Court Trainers',
    description:
      'Buy trendy sneakers for men and everyday minimalist court & terrace sneakers online in India. Handcrafted in Agra with memory foam comfort.',
  },
  Oxfords: {
    title: 'Handcrafted Leather Oxfords & Monks — Footzi India',
    heading: 'Handcrafted Leather Oxfords & Monks',
    description:
      'Shop handcrafted full-grain leather oxfords, brogues, and double monk strap shoes in India by Footzi Atelier with complimentary doorstep size exchange.',
  },
  Boots: {
    title: 'Leather Chelsea & Ankle Boots Online — Footzi India',
    heading: 'Handcrafted Leather Chelsea & Ankle Boots',
    description:
      'Explore Footzi handcrafted leather Chelsea and Jodhpur boots in India. Water-resistant nubuck, Blake-stitched soles, and express pan-India delivery.',
  },
  'Slip-ons': {
    title: 'Casual Leather Slip-Ons & Loafers Online — Footzi India',
    heading: 'Casual Slip-Ons, Mules & Loafers',
    description:
      'Discover casual footwear online at Footzi India: handcrafted leather loafers, driving mocs, and suede slip-on mules built for daily comfort.',
  },
};

export const OFFICIAL_INSTAGRAM_URL = 'https://www.instagram.com/footzi.in/';

/** Parses SOCIAL_LINKS into deduplicated http(s) URLs (always including the official Instagram handle) for Schema.org Organization.sameAs. */
export const configuredSocialLinks = (raw = process.env.SOCIAL_LINKS): string[] => {
  const seen = new Set<string>([OFFICIAL_INSTAGRAM_URL]);
  const out: string[] = [OFFICIAL_INSTAGRAM_URL];
  if (!raw) return out;
  for (const part of raw.split(/[,\s]+/)) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && !seen.has(parsed.href)) {
        seen.add(parsed.href);
        out.push(parsed.href);
      }
    } catch {
      // Ignore malformed social URLs configured in env
    }
  }
  return out;
};

export const buildOrganizationAndWebsiteJsonLd = (base: string): Record<string, unknown> => {
  const contactEmail = supportEmail();
  const sameAs = configuredSocialLinks();
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${base}/#organization`,
        name: SITE_NAME,
        legalName: LEGAL_NAME,
        url: `${base}/`,
        logo: {
          '@type': 'ImageObject',
          url: `${base}/logo.png`,
          width: 512,
          height: 512,
        },
        description:
          'Footzi is an Indian footwear brand crafting trendy sneakers, loafers, oxfords, boots and slip-ons from full-grain leather in Agra.',
        email: contactEmail,
        telephone: '+91-562-284-9000',
        ...(sameAs.length ? { sameAs } : {}),
        address: {
          '@type': 'PostalAddress',
          streetAddress: 'Taj Nagari Phase II, Fatehabad Road',
          addressLocality: 'Agra',
          addressRegion: 'Uttar Pradesh',
          postalCode: '282001',
          addressCountry: 'IN',
        },
        contactPoint: {
          '@type': 'ContactPoint',
          contactType: 'customer service',
          email: contactEmail,
          telephone: '+91-562-284-9000',
          areaServed: 'IN',
          availableLanguage: ['en'],
        },
      },
      {
        '@type': 'WebSite',
        '@id': `${base}/#website`,
        name: SITE_NAME,
        alternateName: ['Footzi India', 'Footzi Shoes', 'Footzi Sneakers'],
        url: `${base}/`,
        publisher: { '@id': `${base}/#organization` },
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${base}/shop?search={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      },
    ],
  };
};

const buildBreadcrumbJsonLd = (
  base: string,
  items: Array<{ name: string; path: string }>
): Record<string, unknown> => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map((item, idx) => ({
    '@type': 'ListItem',
    position: idx + 1,
    name: item.name,
    item: `${base}${item.path === '/' ? '/' : item.path}`,
  })),
});

/** The tags that go between the seo markers in index.html. Everything is escaped. */
export const renderSeoBlock = (seo: PageSeo): string => {
  const lines = [
    `<title>${escapeHtml(seo.title)}</title>`,
    `<meta name="description" content="${escapeHtml(seo.description)}" />`,
    `<link rel="canonical" href="${escapeHtml(seo.url)}" />`,
    seo.noindex
      ? '<meta name="robots" content="noindex, nofollow" />'
      : '<meta name="robots" content="index, follow, max-image-preview:large" />',
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:locale" content="en_IN" />`,
    `<meta property="og:type" content="${seo.type === 'product' ? 'product' : 'website'}" />`,
    `<meta property="og:title" content="${escapeHtml(seo.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(seo.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(seo.url)}" />`,
    seo.image ? `<meta property="og:image" content="${escapeHtml(seo.image)}" />` : '',
    `<meta name="twitter:card" content="${seo.image ? 'summary_large_image' : 'summary'}" />`,
    `<meta name="twitter:title" content="${escapeHtml(seo.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(seo.description)}" />`,
    seo.image ? `<meta name="twitter:image" content="${escapeHtml(seo.image)}" />` : '',
    seo.jsonLd ? `<script type="application/ld+json" id="seo-jsonld">${safeJson(seo.jsonLd)}</script>` : '',
    ...(seo.extraJsonLd || []).map(
      (doc, idx) =>
        `<script type="application/ld+json" id="${idx === 0 ? 'seo-breadcrumb-jsonld' : `seo-extra-jsonld-${idx}`}">${safeJson(doc)}</script>`
    ),
  ];
  return lines.filter(Boolean).join('\n    ');
};

const SEO_BLOCK = /<!--seo:start-->[\s\S]*?<!--seo:end-->/;

/** Swaps the default tags in index.html for this page's, plus server-rendered semantic HTML for search engines. */
export const injectSeo = (template: string, seo: PageSeo): string => {
  let out = template.replace(SEO_BLOCK, () => `<!--seo:start-->\n    ${renderSeoBlock(seo)}\n    <!--seo:end-->`);
  if (seo.bodyHtml) {
    out = out.replace('<div id="root"></div>', () => `<div id="root">${seo.bodyHtml}</div>`);
  }
  return out;
};

// Pages that belong to one customer or to staff are kept out of search results
const PRIVATE_PREFIXES = [
  '/account',
  '/order',
  '/track-order',
  '/admin',
  '/checkout',
  '/cart',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/wishlist',
];

const STATIC_PAGES: Record<string, { title: string; heading: string; description: string; priority: string }> = {
  '/shop': {
    title: 'Shop Sneakers & Handcrafted Footwear Online — Footzi India',
    heading: 'All Handcrafted Footwear',
    description:
      'Browse Footzi sneakers, sports shoes, leather loafers, oxfords, boots and slip-ons online in India. Handcrafted in Agra with express delivery & easy size exchange.',
    priority: '0.9',
  },
  '/size-guide': {
    title: 'Indian Shoe Size Guide (UK 6–11) — Footzi',
    heading: 'Indian Shoe Size & Fit Guide',
    description:
      'Find your exact UK shoe size with the Footzi India size guide: foot length chart in cm, UK to EU/US conversions, and how to measure at home.',
    priority: '0.8',
  },
  '/leather-care': {
    title: 'Leather & Suede Care Guide — Footzi',
    heading: 'Leather & Material Care Rituals',
    description:
      'How to clean, condition and store full-grain leather sneakers, loafers, oxfords and suede boots so your Footzi pair lasts for years.',
    priority: '0.8',
  },
  '/shipping-policy': {
    title: 'Shipping & Delivery Policy — Footzi India',
    heading: 'Shipping & Delivery Policy',
    description:
      'Pan-India express footwear delivery powered by Delhivery, 24-hour Agra atelier dispatch, free shipping thresholds, and live tracking.',
    priority: '0.6',
  },
  '/refund-policy': {
    title: 'Return, Size Exchange & Refund Policy — Footzi',
    heading: 'Return, Exchange & Refund Policy',
    description:
      'Complimentary doorstep size exchange and easy refunds across India at Footzi with reverse courier pickup.',
    priority: '0.6',
  },
  '/privacy-policy': {
    title: 'Privacy Policy — Footzi',
    heading: 'Privacy Policy',
    description:
      'Learn how Footzi protects customer personal data, processes secure payments via Razorpay, and complies with Indian IT Act 2000 standards.',
    priority: '0.5',
  },
  '/terms': {
    title: 'Terms of Service — Footzi',
    heading: 'Terms of Service',
    description:
      'Official terms and conditions governing purchases, footwear care, and deliveries on footzi.in.',
    priority: '0.5',
  },
  '/contact': {
    title: 'Contact Us & Atelier Concierge — Footzi',
    heading: 'Contact & Grievance Desk',
    description:
      'Contact Footzi Agra atelier customer concierge for sizing advice, bespoke orders, and statutory grievance support.',
    priority: '0.7',
  },
};

const renderShellNav = (): string => `
<header style="max-width:80rem;margin:0 auto;padding:1rem 1.5rem;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:1rem">
  <a href="/" style="font-weight:700;letter-spacing:0.18em;text-transform:uppercase;color:#181A18;text-decoration:none">FOOTZI</a>
  <nav aria-label="Primary navigation" style="display:flex;flex-wrap:wrap;gap:1rem;font-size:0.875rem">
    <a href="/shop">Collections</a>
    <a href="/shop?category=Sneakers">Sneakers</a>
    <a href="/shop?category=Sports">Sports</a>
    <a href="/shop?category=Oxfords">Oxfords</a>
    <a href="/shop?category=Boots">Boots</a>
    <a href="/shop?category=Slip-ons">Slip-ons</a>
    <a href="/size-guide">Size Guide</a>
    <a href="/leather-care">Leather Care</a>
  </nav>
</header>`.trim();

const renderShellFooter = (): string => `
<footer style="max-width:80rem;margin:2rem auto 0;padding:1.5rem;border-top:1px solid #DFE3DC;font-size:0.8125rem;color:#4A4E49">
  <p><strong>${SITE_NAME}</strong> (${LEGAL_NAME}) — Handcrafted Sneakers &amp; Footwear in Agra, India.</p>
  <nav aria-label="Footer navigation" style="display:flex;flex-wrap:wrap;gap:1rem;margin-top:0.5rem">
    <a href="/shop">Shop Footwear</a>
    <a href="/size-guide">Size Guide</a>
    <a href="/leather-care">Leather Care</a>
    <a href="/shipping-policy">Shipping Policy</a>
    <a href="/refund-policy">Refund Policy</a>
    <a href="/privacy-policy">Privacy Policy</a>
    <a href="/terms">Terms</a>
    <a href="/contact">Contact</a>
  </nav>
</footer>`.trim();

const renderProductCardsHtml = (
  base: string,
  products: Array<{ name: string; slug: string; category: string; price: number; images?: string[] }>
): string => {
  if (!products.length) return '';
  return `<section aria-label="Footzi Footwear Collection" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:1rem;margin-top:1.5rem">
    ${products
      .map((p) => {
        const img = p.images?.[0] ? absolute(base, p.images[0]) : '';
        return `<article style="background:#FFFFFF;border:1px solid #E5E8E3;border-radius:16px;padding:1rem">
          <a href="/product/${escapeHtml(p.slug)}" style="text-decoration:none;color:inherit">
            ${img ? `<img src="${escapeHtml(img)}" alt="${escapeHtml(p.name)} — ${escapeHtml(p.category)} by Footzi" width="320" height="320" style="width:100%;height:180px;object-fit:contain" />` : ''}
            <p style="font-size:0.75rem;color:#3B664A;text-transform:uppercase">${escapeHtml(p.category)}</p>
            <h3 style="font-size:1rem;font-weight:600;margin:0.25rem 0">${escapeHtml(p.name)}</h3>
            <p style="font-weight:600">${formatInr(p.price)}</p>
          </a>
        </article>`;
      })
      .join('')}
  </section>`;
};

export interface SeoResult {
  seo: PageSeo;
  status: number;
}

/** Works out the tags (and status code) for a page address. Unknown product addresses are real 404s, not soft ones. */
export const seoForPath = async (
  pathname: string,
  base: string,
  query?: Record<string, unknown>
): Promise<SeoResult> => {
  const cleanPath = pathname === '/' ? '' : pathname.replace(/\/$/, '');
  const url = `${base}${cleanPath}`;
  const defaultImage = `${base}/og-image.png`;
  const homeBase: PageSeo = {
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    url: `${base}/`,
    image: defaultImage,
    type: 'website',
  };

  const productMatch = pathname.match(/^\/product\/([a-z0-9-]+)\/?$/i);
  if (productMatch) {
    const slug = productMatch[1].toLowerCase();
    const settings = await settingsService.get();
    const cacheKey = `products:seo:${base}:${slug}:${settings.freeShippingThreshold}:${settings.shippingFee}:${settings.returnWindowDays}`;
    const cached = cacheService.get<SeoResult>(cacheKey);
    if (cached) return cached;

    const product = await Product.findOne({ slug, isActive: true }).lean();
    if (!product) {
      return {
        status: 404,
        seo: {
          ...homeBase,
          url,
          title: `Product not found — ${SITE_NAME}`,
          description: 'This style is no longer available.',
          noindex: true,
          bodyHtml: `${renderShellNav()}<main style="max-width:60rem;margin:0 auto;padding:2rem 1.5rem"><h1>This style is no longer available</h1><p>Explore current handcrafted footwear in our <a href="/shop">Footzi collection</a>.</p></main>${renderShellFooter()}`,
        },
      };
    }

    const image = product.images?.[0] ? absolute(base, product.images[0]) : defaultImage;
    const inStock = (product.variants || []).some((v) => v.stock > 0);
    const primarySku = product.variants?.[0]?.sku;
    const brandName = product.brand || 'Footzi Atelier';
    const description = trimTo(
      `Buy ${product.name} (${product.category}) online at Footzi India for ${formatInr(product.price)}. ${product.description}`,
      160
    );
    const reviewsList = Array.isArray(product.reviews) ? product.reviews : [];
    const hasValidRating = product.reviewCount > 0 && product.rating > 0;
    const reviewItems =
      reviewsList.length > 0
        ? reviewsList.slice(0, 5).map((r: any) => ({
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
          }))
        : undefined;

    const shippingCost = shippingFor(product.price, settings);
    const priceValidUntil = new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10);

    const result: SeoResult = {
      status: 200,
      seo: {
        title: `${product.name} — ${SITE_NAME}`,
        description,
        url,
        image,
        type: 'product',
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'Product',
          name: product.name,
          description: trimTo(product.description, 500),
          url,
          image: (product.images || []).filter(Boolean).map((i) => absolute(base, i)),
          ...(primarySku ? { sku: primarySku } : {}),
          category: product.category,
          ...(product.material ? { material: product.material } : {}),
          brand: { '@type': 'Brand', name: brandName },
          offers: {
            '@type': 'Offer',
            url,
            priceCurrency: 'INR',
            price: product.price,
            priceValidUntil,
            availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
            itemCondition: 'https://schema.org/NewCondition',
            seller: {
              '@type': 'Organization',
              name: SITE_NAME,
              url: `${base}/`,
            },
            shippingDetails: {
              '@type': 'OfferShippingDetails',
              shippingRate: {
                '@type': 'MonetaryAmount',
                value: shippingCost,
                currency: 'INR',
              },
              shippingDestination: {
                '@type': 'DefinedRegion',
                addressCountry: 'IN',
              },
              deliveryTime: {
                '@type': 'ShippingDeliveryTime',
                handlingTime: {
                  '@type': 'QuantitativeValue',
                  minValue: 1,
                  maxValue: 2,
                  unitCode: 'DAY',
                },
                transitTime: {
                  '@type': 'QuantitativeValue',
                  minValue: 2,
                  maxValue: 6,
                  unitCode: 'DAY',
                },
              },
            },
            hasMerchantReturnPolicy: {
              '@type': 'MerchantReturnPolicy',
              applicableCountry: 'IN',
              returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
              merchantReturnDays: settings.returnWindowDays,
              returnMethod: 'https://schema.org/ReturnByMail',
              returnFees: 'https://schema.org/FreeReturn',
            },
          },
          ...(hasValidRating
            ? {
                aggregateRating: {
                  '@type': 'AggregateRating',
                  ratingValue: product.rating,
                  reviewCount: product.reviewCount,
                  bestRating: 5,
                  worstRating: 1,
                },
              }
            : {}),
          ...(reviewItems ? { review: reviewItems } : {}),
        },
        extraJsonLd: [
          buildBreadcrumbJsonLd(base, [
            { name: 'Home', path: '/' },
            { name: 'Shop', path: '/shop' },
            { name: product.category, path: `/shop?category=${encodeURIComponent(product.category)}` },
            { name: product.name, path: `/product/${product.slug}` },
          ]),
        ],
        bodyHtml: `${renderShellNav()}
<main style="max-width:80rem;margin:0 auto;padding:1.5rem">
  <nav aria-label="Breadcrumb" style="font-size:0.75rem;margin-bottom:1rem">
    <a href="/">Home</a> / <a href="/shop?category=${encodeURIComponent(product.category)}">${escapeHtml(product.category)}</a> / <span>${escapeHtml(product.name)}</span>
  </nav>
  <article style="background:#FFFFFF;border:1px solid #E5E8E3;border-radius:22px;padding:1.5rem">
    <p style="font-size:0.75rem;text-transform:uppercase;color:#3B664A">${escapeHtml(brandName)}${product.craftsmanshipLocation ? ` • ${escapeHtml(product.craftsmanshipLocation)}` : ''}</p>
    <h1 style="font-size:2rem;font-weight:600;margin:0.5rem 0">${escapeHtml(product.name)}</h1>
    ${product.subtitle ? `<p style="color:#5E635D">${escapeHtml(product.subtitle)}</p>` : ''}
    ${image ? `<img src="${escapeHtml(image)}" alt="${escapeHtml(product.name)} — ${escapeHtml(product.category)} by ${escapeHtml(brandName)}" width="640" height="480" style="max-width:100%;height:auto;max-height:420px;object-fit:contain;margin:1rem 0" />` : ''}
    <p style="font-size:1.5rem;font-weight:700">${formatInr(product.price)} <span style="font-size:0.875rem;font-weight:400">(INR • ${inStock ? 'In Stock' : 'Out of Stock'})</span></p>
    ${primarySku ? `<p style="font-size:0.8125rem;color:#5E635D">SKU: ${escapeHtml(primarySku)}</p>` : ''}
    <p style="margin:1rem 0;line-height:1.6">${escapeHtml(product.description)}</p>
    <p style="font-size:0.875rem"><strong>Material:</strong> ${escapeHtml(product.material)} | <strong>Sole:</strong> ${escapeHtml(product.sole)}</p>
    ${product.sizes?.length ? `<p style="font-size:0.875rem"><strong>Sizes:</strong> ${escapeHtml(product.sizes.join(', '))} (<a href="/size-guide">Indian Size Guide</a>)</p>` : ''}
    ${hasValidRating ? `<p style="font-size:0.875rem"><strong>Customer Rating:</strong> ${product.rating} / 5 (${product.reviewCount} reviews)</p>` : ''}
  </article>
</main>
${renderShellFooter()}`,
      },
    };
    cacheService.set(cacheKey, result, 120);
    return result;
  }

  if (PRIVATE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return { status: 200, seo: { ...homeBase, url, title: `${SITE_NAME}`, noindex: true } };
  }

  if (cleanPath === '/shop') {
    const rawSearch = typeof query?.search === 'string' ? trimTo(query.search, 60) : '';
    const rawCat = typeof query?.category === 'string' ? query.category.trim() : '';
    const matchedCat = CANONICAL_CATEGORIES.find((c) => c.toLowerCase() === rawCat.toLowerCase());

    if (rawSearch) {
      return {
        status: 200,
        seo: {
          ...homeBase,
          title: `Search "${rawSearch}" — ${SITE_NAME}`,
          url: `${base}/shop`,
          noindex: true,
        },
      };
    }

    const cacheKey = `products:seo:shop:${base}:${matchedCat || 'all'}`;
    const cached = cacheService.get<SeoResult>(cacheKey);
    if (cached) return cached;

    const filter: Record<string, unknown> = { isActive: true };
    if (matchedCat) filter.category = matchedCat;
    const products = await Product.find(filter)
      .select('name slug category price images')
      .sort({ createdAt: -1 })
      .limit(24)
      .lean();

    const catInfo = matchedCat ? CATEGORY_SEO[matchedCat] : undefined;
    const canonicalUrl = matchedCat ? `${base}/shop?category=${encodeURIComponent(matchedCat)}` : `${base}/shop`;
    const title = catInfo ? catInfo.title : STATIC_PAGES['/shop'].title;
    const description = catInfo ? catInfo.description : STATIC_PAGES['/shop'].description;
    const heading = catInfo ? catInfo.heading : STATIC_PAGES['/shop'].heading;
    const crumbs = matchedCat
      ? [
          { name: 'Home', path: '/' },
          { name: 'Shop', path: '/shop' },
          { name: matchedCat, path: `/shop?category=${encodeURIComponent(matchedCat)}` },
        ]
      : [
          { name: 'Home', path: '/' },
          { name: 'Shop', path: '/shop' },
        ];

    const result: SeoResult = {
      status: 200,
      seo: {
        ...homeBase,
        title,
        description,
        url: canonicalUrl,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: heading,
          description,
          url: canonicalUrl,
        },
        extraJsonLd: [buildBreadcrumbJsonLd(base, crumbs)],
        bodyHtml: `${renderShellNav()}
<main style="max-width:80rem;margin:0 auto;padding:1.5rem">
  <nav aria-label="Breadcrumb" style="font-size:0.75rem;margin-bottom:1rem"><a href="/">Home</a> / <a href="/shop">Shop</a>${matchedCat ? ` / <span>${escapeHtml(matchedCat)}</span>` : ''}</nav>
  <h1 style="font-size:2rem;font-weight:600">${escapeHtml(heading)}</h1>
  <p style="margin:0.5rem 0 1rem;color:#5E635D">${escapeHtml(description)}</p>
  ${renderProductCardsHtml(base, products)}
</main>
${renderShellFooter()}`,
      },
    };
    cacheService.set(cacheKey, result, 120);
    return result;
  }

  const known = STATIC_PAGES[cleanPath];
  if (known) {
    const pageUrl = url || `${base}${cleanPath}`;
    return {
      status: 200,
      seo: {
        ...homeBase,
        url: pageUrl,
        title: known.title,
        description: known.description,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          name: known.title,
          description: known.description,
          url: pageUrl,
        },
        extraJsonLd: [
          buildBreadcrumbJsonLd(base, [
            { name: 'Home', path: '/' },
            { name: known.heading, path: cleanPath },
          ]),
        ],
        bodyHtml: `${renderShellNav()}
<main style="max-width:64rem;margin:0 auto;padding:1.5rem">
  <nav aria-label="Breadcrumb" style="font-size:0.75rem;margin-bottom:1rem"><a href="/">Home</a> / <span>${escapeHtml(known.heading)}</span></nav>
  <h1 style="font-size:2rem;font-weight:600">${escapeHtml(known.heading)}</h1>
  <p style="margin:0.75rem 0;line-height:1.6">${escapeHtml(known.description)}</p>
  <p><a href="/shop">Browse all Footzi footwear</a></p>
</main>
${renderShellFooter()}`,
      },
    };
  }

  // /brand-story is a redirect to the home page's heritage section
  if (pathname === '/' || pathname === '' || pathname === '/brand-story') {
    const socialKey = configuredSocialLinks().join(',');
    const cacheKey = `products:seo:home:${base}:${socialKey}`;
    const cached = cacheService.get<SeoResult>(cacheKey);
    if (cached) return cached;

    const products = await Product.find({ isActive: true })
      .select('name slug category price images')
      .sort({ createdAt: -1 })
      .limit(12)
      .lean();

    const result: SeoResult = {
      status: 200,
      seo: {
        ...homeBase,
        url: `${base}/`,
        jsonLd: buildOrganizationAndWebsiteJsonLd(base),
        bodyHtml: `${renderShellNav()}
<main style="max-width:80rem;margin:0 auto;padding:1.5rem">
  <section style="background:#FFFFFF;border:1px solid #E5E8E3;border-radius:24px;padding:2rem">
    <p style="font-size:0.75rem;text-transform:uppercase;color:#2F6242;font-weight:600">Footzi India • Handcrafted in Agra</p>
    <h1 style="font-size:2.25rem;font-weight:600;margin:0.5rem 0">The Architectural Shoe. Handcrafted in Agra, Designed for Now.</h1>
    <p style="color:#5E635D;max-width:46rem;line-height:1.6">${escapeHtml(DEFAULT_DESCRIPTION)}</p>
    <p style="margin-top:1rem"><a href="/shop">Explore Footwear</a> • <a href="/shop?category=Sneakers">Trendy Sneakers</a> • <a href="/size-guide">Size Guide</a></p>
  </section>
  ${renderProductCardsHtml(base, products)}
</main>
${renderShellFooter()}`,
      },
    };
    cacheService.set(cacheKey, result, 120);
    return result;
  }

  // The client renders its own "not found" page; the status and tags say so too
  return {
    status: 404,
    seo: {
      ...homeBase,
      url,
      title: `Page not found — ${SITE_NAME}`,
      noindex: true,
    },
  };
};

export const robotsTxt = (base: string): string =>
  [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    ...PRIVATE_PREFIXES.map((p) => `Disallow: ${p}`),
    'Disallow: /shop?*search=',
    '',
    `Sitemap: ${base}/sitemap.xml`,
    '',
  ].join('\n');

const xml = (s: unknown): string =>
  String(s ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);

export const buildMerchantFeed = async (base: string): Promise<string> => {
  const cacheKey = `products:merchant-feed:${base}`;
  const cached = cacheService.get<string>(cacheKey);
  if (cached) return cached;

  const [products, settings] = await Promise.all([
    Product.find({ isActive: true, price: { $gt: 0 } })
      .select('name slug description category brand price originalPrice images colors sizes variants updatedAt')
      .sort({ updatedAt: -1 })
      .limit(5000)
      .lean(),
    settingsService.get(),
  ]);

  const validProducts = products.filter(
    (p) => typeof p.slug === 'string' && /^[a-z0-9-]+$/i.test(p.slug) && Array.isArray(p.images) && p.images.length > 0
  );

  const itemsXml = validProducts
    .map((p: any) => {
      const id = String(p.variants?.[0]?.sku || p._id);
      const groupId = String(p._id);
      const link = `${base}/product/${p.slug}`;
      const primaryImage = absolute(base, p.images[0]);
      const additionalImages = (p.images as string[])
        .slice(1, 10)
        .map((img) => `      <g:additional_image_link>${xml(absolute(base, img))}</g:additional_image_link>`)
        .join('\n');

      const inStock = Array.isArray(p.variants) && p.variants.some((v: any) => Number(v.stock) > 0);
      const hasDiscount = typeof p.originalPrice === 'number' && p.originalPrice > p.price;
      const listPrice = hasDiscount ? p.originalPrice : p.price;
      const shippingFee = p.price >= settings.freeShippingThreshold ? 0 : settings.shippingFee;
      const primaryColor = p.colors?.[0]?.name;
      const sizeList = Array.isArray(p.sizes) && p.sizes.length ? p.sizes.join(', ') : '';

      return [
        '    <item>',
        `      <g:id>${xml(id)}</g:id>`,
        `      <g:item_group_id>${xml(groupId)}</g:item_group_id>`,
        `      <g:title>${xml(trimTo(String(p.name || ''), 150))}</g:title>`,
        `      <g:description>${xml(trimTo(String(p.description || ''), 5000))}</g:description>`,
        `      <g:link>${xml(link)}</g:link>`,
        `      <g:image_link>${xml(primaryImage)}</g:image_link>`,
        ...(additionalImages ? [additionalImages] : []),
        `      <g:availability>${inStock ? 'in_stock' : 'out_of_stock'}</g:availability>`,
        `      <g:price>${Number(listPrice).toFixed(2)} INR</g:price>`,
        ...(hasDiscount ? [`      <g:sale_price>${Number(p.price).toFixed(2)} INR</g:sale_price>`] : []),
        '      <g:condition>new</g:condition>',
        `      <g:brand>${xml(p.brand || SITE_NAME)}</g:brand>`,
        '      <g:google_product_category>187</g:google_product_category>',
        `      <g:product_type>${xml(`Footwear > ${p.category}`)}</g:product_type>`,
        '      <g:identifier_exists>no</g:identifier_exists>',
        ...(primaryColor ? [`      <g:color>${xml(primaryColor)}</g:color>`] : []),
        ...(sizeList ? [`      <g:size>${xml(sizeList)}</g:size>`] : []),
        '      <g:shipping>',
        '        <g:country>IN</g:country>',
        '        <g:service>Pan-India Express</g:service>',
        `        <g:price>${Number(shippingFee).toFixed(2)} INR</g:price>`,
        '      </g:shipping>',
        '    </item>',
      ].join('\n');
    })
    .join('\n');

  const out = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">',
    '  <channel>',
    `    <title>${xml(`${SITE_NAME} Product Catalog`)}</title>`,
    `    <link>${xml(`${base}/`)}</link>`,
    '    <description>Handcrafted leather footwear and trendy sneakers crafted in Agra, India.</description>',
    ...(itemsXml ? [itemsXml] : []),
    '  </channel>',
    '</rss>',
    '',
  ].join('\n');

  cacheService.set(cacheKey, out, 120);
  return out;
};

export const buildSitemap = async (base: string): Promise<string> => {
  const cacheKey = `products:sitemap:${base}`;
  const cached = cacheService.get<string>(cacheKey);
  if (cached) return cached;

  const products = await Product.find({ isActive: true, price: { $gt: 0 } })
    .select('slug category updatedAt')
    .sort({ updatedAt: -1 })
    .limit(5000)
    .lean();

  const validProducts = products.filter((p) => typeof p.slug === 'string' && /^[a-z0-9-]+$/i.test(p.slug));
  const fallbackDate = new Date().toISOString().slice(0, 10);
  const latestMod = safeIsoDate(validProducts[0]?.updatedAt) || fallbackDate;

  const activeCategories = CANONICAL_CATEGORIES.filter((cat) =>
    validProducts.some((p) => p.category === cat)
  );

  const entries: Array<{ loc: string; lastmod?: string; changefreq?: string; priority: string }> = [
    { loc: `${base}/`, lastmod: latestMod, changefreq: 'daily', priority: '1.0' },
    { loc: `${base}/shop`, lastmod: latestMod, changefreq: 'daily', priority: '0.9' },
    ...activeCategories.map((cat) => ({
      loc: `${base}/shop?category=${encodeURIComponent(cat)}`,
      lastmod: latestMod,
      changefreq: 'daily',
      priority: '0.85',
    })),
    ...Object.entries(STATIC_PAGES)
      .filter(([pathKey]) => pathKey !== '/shop')
      .map(([pathKey, info]) => ({
        loc: `${base}${pathKey}`,
        changefreq: 'monthly',
        priority: info.priority,
      })),
    ...validProducts.map((p) => ({
      loc: `${base}/product/${p.slug}`,
      lastmod: safeIsoDate(p.updatedAt),
      changefreq: 'weekly',
      priority: '0.8',
    })),
  ];

  const body = entries
    .map(
      (e) =>
        `  <url><loc>${xml(e.loc)}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ''}${e.changefreq ? `<changefreq>${e.changefreq}</changefreq>` : ''}<priority>${e.priority}</priority></url>`
    )
    .join('\n');

  const out = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
  cacheService.set(cacheKey, out, 120);
  return out;
};
