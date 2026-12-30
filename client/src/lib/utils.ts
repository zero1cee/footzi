import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const SUPPORT_EMAIL = 'customer@support.footzi.in';
export const GRIEVANCE_EMAIL = 'admin@support.footzi.in';
export const INSTAGRAM_HANDLE = '@footzi.in';
export const INSTAGRAM_URL = 'https://www.instagram.com/footzi.in/';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Adds on-the-fly WebP/AVIF format, quality, and width resizing parameters to
 * Cloudinary URLs so cards and thumbnails download tens of KB instead of megabytes.
 */
export function optimizeImageUrl(url: string | undefined, width = 800): string {
  if (!url) return '';
  if (url.startsWith('https://res.cloudinary.com/') && url.includes('/image/upload/')) {
    const marker = '/image/upload/';
    const idx = url.indexOf(marker);
    const prefix = url.slice(0, idx + marker.length);
    const rest = url.slice(idx + marker.length);
    // If the URL already carries an explicit width transform on a versioned path, replace it cleanly for srcset sizing;
    // preserve URLs already marked f_auto without a width so callers keep their exact transform contract.
    if (rest.startsWith('f_auto') && !/(?:^|,)w_\d+/.test(rest.split('/')[0] || '')) {
      return url;
    }
    const versionMatch = rest.match(/^(?:[^/]+\/)?(v\d+\/.+)$/);
    if (versionMatch && !rest.startsWith('v')) {
      return `${prefix}f_auto,q_auto,w_${width},c_limit/${versionMatch[1]}`;
    }
    if (!rest.startsWith('f_auto') && !rest.startsWith('w_')) {
      return `${prefix}f_auto,q_auto,w_${width},c_limit/${rest}`;
    }
  }
  if (url.startsWith('https://images.unsplash.com/')) {
    try {
      const parsed = new URL(url);
      parsed.searchParams.set('w', String(width));
      parsed.searchParams.set('fm', 'webp');
      parsed.searchParams.set('auto', 'format');
      parsed.searchParams.set('fit', 'crop');
      parsed.searchParams.set('q', '80');
      return parsed.toString();
    } catch {
      return url;
    }
  }
  return url;
}

/** Builds responsive srcset candidates for Cloudinary and Unsplash URLs; returns undefined for other hosts. */
export function buildImageSrcSet(
  url: string | undefined,
  widths: number[] = [320, 480, 640]
): string | undefined {
  if (!url) return undefined;
  const supported =
    (url.startsWith('https://res.cloudinary.com/') && url.includes('/image/upload/')) ||
    url.startsWith('https://images.unsplash.com/');
  if (!supported) return undefined;
  return widths.map((w) => `${optimizeImageUrl(url, w)} ${w}w`).join(', ');
}

type ColorImageSource = {
  images: string[];
  colors?: { name: string; hex: string; imageIndex: number; images?: string[] }[];
};

/** Returns the gallery array for a colour when it has dedicated photos; otherwise falls back to product.images. */
export function getColorImages(product: ColorImageSource, colorName?: string): string[] {
  const color = colorName ? product.colors?.find((c) => c.name === colorName) : undefined;
  const own = (color?.images ?? []).filter(Boolean);
  return own.length > 0 ? own : product.images;
}

/** Returns the primary thumbnail URL for a colour variant (dedicated cover -> imageIndex -> product cover). */
export function getColorThumbnail(product: ColorImageSource, colorName?: string): string {
  const color = colorName ? product.colors?.find((c) => c.name === colorName) : undefined;
  const ownFirst = (color?.images ?? []).find(Boolean);
  if (ownFirst) return ownFirst;
  if (color && typeof color.imageIndex === 'number' && product.images?.[color.imageIndex]) {
    return product.images[color.imageIndex];
  }
  return product.images?.[0] || '';
}

/** True when a #RRGGBB swatch is light enough that a dark checkmark/border is needed for contrast. */
export function isLightColor(hex: string | undefined): boolean {
  if (!hex) return false;
  const clean = hex.trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return false;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.65;
}

const MULTI_WORD_SHOE_LABELS = [
  'RED TAPE',
  'SOULED STORE',
  'NEW BALANCE',
  'UNDER ARMOUR',
  'HUSH PUPPIES',
  'LEE COOPER',
  'LOUIS PHILIPPE',
  'VAN HEUSEN',
  'US POLO',
  'U.S. POLO',
];

/** Extracts the brand/label prefix from a product name (e.g. "RED TAPE", "ADIDAS", "Neeman", "Bugatti"). */
export function extractShoeLabel(rawName: string): string | null {
  const cleaned = rawName.trim().replace(/^the\s+/i, '');
  if (!cleaned) return null;
  const upper = cleaned.toUpperCase();
  const multi = MULTI_WORD_SHOE_LABELS.find(
    (prefix) => upper === prefix || upper.startsWith(`${prefix} `) || upper.startsWith(`${prefix}:`)
  );
  if (multi) {
    return cleaned.slice(0, multi.length).trim();
  }
  const firstWord = cleaned.split(/\s+/)[0]?.replace(/[:\-–—,.]+$/g, '');
  return firstWord && firstWord.length >= 2 ? firstWord : null;
}

/** Returns the top N most common shoe label prefixes from active products, sorted by count then alphabetically. */
export function getTopShoeLabels(
  products: { name: string }[],
  limit = 5
): { label: string; count: number }[] {
  const buckets = new Map<string, { label: string; count: number }>();
  for (const p of products) {
    const label = extractShoeLabel(p.name);
    if (!label) continue;
    const key = label.toUpperCase();
    const existing = buckets.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      buckets.set(key, { label, count: 1 });
    }
  }
  return [...buckets.values()]
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit);
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

/** Converts integer INR amount to words for Indian Tax Invoices (e.g. "Three Thousand Eight Hundred Ninety-Nine Rupees Only"). */
export function numberToIndianWords(amount: number): string {
  const n = Math.round(Math.abs(amount));
  if (n === 0) return 'Zero Rupees Only';

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen'
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const convertTwoDigits = (val: number): string => {
    if (val < 20) return ones[val];
    const rem = val % 10;
    return tens[Math.floor(val / 10)] + (rem > 0 ? '-' + ones[rem] : '');
  };

  const convertThreeDigits = (val: number): string => {
    const hundred = Math.floor(val / 100);
    const rest = val % 100;
    let res = '';
    if (hundred > 0) res += ones[hundred] + ' Hundred';
    if (rest > 0) res += (res ? ' ' : '') + convertTwoDigits(rest);
    return res;
  };

  let num = n;
  const crore = Math.floor(num / 10000000);
  num %= 10000000;
  const lakh = Math.floor(num / 100000);
  num %= 100000;
  const thousand = Math.floor(num / 1000);
  num %= 1000;
  const remainder = num;

  const parts: string[] = [];
  if (crore > 0) parts.push(convertThreeDigits(crore) + ' Crore');
  if (lakh > 0) parts.push(convertTwoDigits(lakh) + ' Lakh');
  if (thousand > 0) parts.push(convertTwoDigits(thousand) + ' Thousand');
  if (remainder > 0) parts.push(convertThreeDigits(remainder));

  return parts.join(' ') + ' Rupees Only';
}

const STATE_CODE_MAP: Record<string, string> = {
  'jammu and kashmir': '01',
  'himachal pradesh': '02',
  'punjab': '03',
  'chandigarh': '04',
  'uttarakhand': '05',
  'haryana': '06',
  'delhi': '07',
  'rajasthan': '08',
  'uttar pradesh': '09',
  'up': '09',
  'bihar': '10',
  'sikkim': '11',
  'arunachal pradesh': '12',
  'nagaland': '13',
  'manipur': '14',
  'mizoram': '15',
  'tripura': '16',
  'meghalaya': '17',
  'assam': '18',
  'west bengal': '19',
  'jharkhand': '20',
  'odisha': '21',
  'chhattisgarh': '22',
  'madhya pradesh': '23',
  'gujarat': '24',
  'maharashtra': '27',
  'andhra pradesh': '28',
  'karnataka': '29',
  'goa': '30',
  'lakshadweep': '31',
  'kerala': '32',
  'tamil nadu': '33',
  'puducherry': '34',
  'pondicherry': '34',
  'andaman and nicobar islands': '35',
  'andaman & nicobar islands': '35',
  'telangana': '36',
  'dadra and nagar haveli and daman and diu': '26',
  'dadra & nagar haveli and daman & diu': '26',
  'daman and diu': '26',
  'dadra and nagar haveli': '26',
  'ladakh': '38',
};

export function getIndianStateCode(stateName?: string): string {
  if (!stateName) return '';
  const clean = stateName.trim().toLowerCase();
  return STATE_CODE_MAP[clean] || '';
}

/** Thrown when the API could not be reached at all (as opposed to answering with an error). */
export class ApiUnreachableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ApiUnreachableError';
  }
}

/**
 * True only when the backend did not answer: a network failure from fetch, or an
 * empty 5xx from the dev proxy. A real error response from the API returns false.
 */
export function isBackendUnreachable(err: unknown): boolean {
  return err instanceof ApiUnreachableError || err instanceof TypeError;
}

/**
 * Safely parse a fetch Response as JSON, turning empty proxy 500/502 bodies
 * into an actionable message instead of "Unexpected end of JSON input".
 */
export async function parseApiJson<T = any>(
  res: Response,
  fallbackError: string,
  preferMessage = false
): Promise<T> {
  let body: any = null;
  try {
    body = await res.json();
  } catch {
    if (res.status >= 500) {
      throw new ApiUnreachableError(
        import.meta.env.DEV
          ? 'Footzi backend server is unreachable on port 5001. Run `cd server && npm run dev` or use 1-Click Demo Login.'
          : 'We are temporarily unable to reach the Footzi server. Please try again in a moment.'
      );
    }
    throw new Error(fallbackError);
  }

  if (!res.ok) {
    const detail =
      Array.isArray(body?.details) && body.details[0]?.message ? body.details[0].message : null;
    const primary = preferMessage
      ? body?.message || body?.error
      : body?.error || body?.message;
    throw new Error(detail || primary || fallbackError);
  }

  return body as T;
}
