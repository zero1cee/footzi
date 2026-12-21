import { useEffect } from 'react';

const DEFAULT_TITLE = 'Footzi – Trendy Sneakers & Footwear Online in India';
const DEFAULT_DESCRIPTION =
  'Shop Footzi trendy sneakers, loafers, oxfords & boots online in India. Handcrafted in Agra from full-grain leather with express delivery & size exchange.';

export interface DocumentMeta {
  title: string;
  description?: string;
  /** Optional explicit canonical URL (useful for canonicalizing category/filter queries). */
  canonicalUrl?: string;
  /** Absolute or site-relative image used for link previews. */
  image?: string;
  /** Keeps private pages (bag, checkout, account) out of search results. */
  noindex?: boolean;
  type?: 'website' | 'product';
  /** Structured data for search engines, e.g. a schema.org Product or Organization graph. */
  jsonLd?: Record<string, unknown> | null;
  /** Additional JSON-LD blocks (e.g. BreadcrumbList). */
  extraJsonLd?: Record<string, unknown>[];
}

const head = () => document.head;

const upsertMeta = (attr: 'name' | 'property', key: string, content: string | null) => {
  let el = head().querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (content === null) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    head().appendChild(el);
  }
  el.setAttribute('content', content);
};

const upsertCanonical = (href: string) => {
  let el = head().querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.rel = 'canonical';
    head().appendChild(el);
  }
  el.href = href;
};

const writeJsonLdScript = (id: string, data: Record<string, unknown> | null | undefined) => {
  const existing = document.getElementById(id);
  if (!data) {
    existing?.remove();
    return;
  }
  const el = existing ?? document.createElement('script');
  el.id = id;
  el.setAttribute('type', 'application/ld+json');
  // "<" is escaped so a product name can never close the script tag
  el.textContent = JSON.stringify(data).replace(/</g, '\\u003c');
  if (!existing) head().appendChild(el);
};

const setExtraJsonLd = (extras?: Record<string, unknown>[]) => {
  head()
    .querySelectorAll('script[id="seo-breadcrumb-jsonld"], script[id^="seo-extra-jsonld-"]')
    .forEach((node) => node.remove());
  if (!extras?.length) return;
  extras.forEach((doc, idx) => {
    const id = idx === 0 ? 'seo-breadcrumb-jsonld' : `seo-extra-jsonld-${idx}`;
    writeJsonLdScript(id, doc);
  });
};

const apply = (meta: DocumentMeta) => {
  const description = meta.description ?? DEFAULT_DESCRIPTION;
  const fallbackUrl = `${window.location.origin}${window.location.pathname.replace(/\/$/, '') || ''}`;
  const url = meta.canonicalUrl ?? (fallbackUrl || window.location.origin);
  const image = meta.image ?? `${window.location.origin}/og-image.png`;
  document.title = meta.title;
  upsertMeta('name', 'description', description);
  upsertCanonical(url);
  upsertMeta('name', 'robots', meta.noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large');
  upsertMeta('property', 'og:site_name', 'Footzi');
  upsertMeta('property', 'og:locale', 'en_IN');
  upsertMeta('property', 'og:title', meta.title);
  upsertMeta('property', 'og:description', description);
  upsertMeta('property', 'og:type', meta.type ?? 'website');
  upsertMeta('property', 'og:url', url);
  upsertMeta('property', 'og:image', image);
  if (meta.image && meta.image !== `${window.location.origin}/og-image.png`) {
    upsertMeta('property', 'og:image:width', null);
    upsertMeta('property', 'og:image:height', null);
  }
  upsertMeta('name', 'twitter:card', image ? 'summary_large_image' : 'summary');
  upsertMeta('name', 'twitter:title', meta.title);
  upsertMeta('name', 'twitter:description', description);
  upsertMeta('name', 'twitter:image', image);
  writeJsonLdScript('seo-jsonld', meta.jsonLd);
  setExtraJsonLd(meta.extraJsonLd);
};

/**
 * Gives the current screen its own title, description and share tags, and puts the
 * site defaults back when the screen goes away, so a page that sets nothing never
 * inherits the previous page's title. The server sends the same tags in the first
 * response, so crawlers and link previews do not depend on this running.
 */
export const useDocumentMeta = (meta: DocumentMeta) => {
  const key = JSON.stringify(meta);

  useEffect(() => {
    apply(meta);
    return () => apply({ title: DEFAULT_TITLE });
    // `key` captures every field of `meta`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
};

export { DEFAULT_TITLE, DEFAULT_DESCRIPTION };
