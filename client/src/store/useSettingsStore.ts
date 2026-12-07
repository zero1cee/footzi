import { create } from 'zustand';

export type StorefrontTheme = 'bento' | 'dark_drop' | 'classic';

export interface BillingEntity {
  companyName: string;
  tradeName: string;
  addressLine1: string;
  city: string;
  state: string;
  pincode: string;
  gstin: string;
  stateCode: string;
  pan: string;
  cin: string;
  phone: string;
  hsnCode: string;
  gstRate: number;
}

export interface ShopSettings {
  freeShippingThreshold: number;
  shippingFee: number;
  orderExpiryMinutes: number;
  returnWindowDays: number;
  codEnabled: boolean;
  storefrontTheme: StorefrontTheme;
  announcement: { enabled: boolean; label: string; message: string; code: string };
  billing?: BillingEntity;
  turnstileSiteKey?: string | null;
  socialLinks?: string[];
}

/** What the shop does until the server says otherwise; identical to the server's own starting values. */
export const DEFAULT_SETTINGS: ShopSettings = {
  freeShippingThreshold: 1999,
  shippingFee: 149,
  orderExpiryMinutes: 30,
  returnWindowDays: 7,
  codEnabled: true,
  storefrontTheme: 'bento',
  announcement: { enabled: true, label: 'Festive Privilege:', message: 'Use code {code} for 15% off first order', code: 'AGRAFIRST' },
  billing: {
    companyName: 'FOOTZI LUXURY FOOTWEAR PRIVATE LIMITED',
    tradeName: 'Footzi Atelier',
    addressLine1: 'Plot 14, Taj Crafts Enclave, Fatehabad Road',
    city: 'Agra',
    state: 'Uttar Pradesh',
    pincode: '282001',
    gstin: '09PRIPS9174K1ZF',
    stateCode: '09',
    pan: 'PRIPS9174K',
    cin: 'U19201UP2026PTC184920',
    phone: '+91 562 284 1122',
    hsnCode: '6403',
    gstRate: 18,
  },
  turnstileSiteKey: null,
};

interface SettingsState {
  settings: ShopSettings;
  /** Fetches the shop's current rules. If the server cannot be reached, the starting values stay in force. */
  load: () => Promise<void>;
}

const valid = (s: any): s is ShopSettings =>
  s &&
  typeof s.freeShippingThreshold === 'number' &&
  typeof s.shippingFee === 'number' &&
  typeof s.returnWindowDays === 'number' &&
  typeof s.orderExpiryMinutes === 'number' &&
  typeof s.codEnabled === 'boolean' &&
  (s.storefrontTheme === undefined || ['bento', 'dark_drop', 'classic'].includes(s.storefrontTheme)) &&
  s.announcement &&
  typeof s.announcement.message === 'string';

export const THEME_STORAGE_KEY = 'footzi_storefront_theme';

const isStorefrontTheme = (val: unknown): val is StorefrontTheme =>
  val === 'bento' || val === 'dark_drop' || val === 'classic';

const readCachedTheme = (): StorefrontTheme | undefined => {
  try {
    const cached = typeof window !== 'undefined' ? window.localStorage.getItem(THEME_STORAGE_KEY) : null;
    return isStorefrontTheme(cached) ? cached : undefined;
  } catch {
    return undefined;
  }
};

export const writeCachedTheme = (theme: StorefrontTheme): void => {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage errors (private mode / blocked storage)
  }
};

export const useSettingsStore = create<SettingsState>()((set) => ({
  settings: {
    ...DEFAULT_SETTINGS,
    storefrontTheme: readCachedTheme() ?? DEFAULT_SETTINGS.storefrontTheme,
  },
  load: async () => {
    try {
      const res = await fetch('/api/settings');
      if (!res.ok) return;
      const body = await res.json();
      if (valid(body)) {
        const storefrontTheme = body.storefrontTheme || DEFAULT_SETTINGS.storefrontTheme;
        writeCachedTheme(storefrontTheme);
        set({
          settings: {
            ...DEFAULT_SETTINGS,
            ...body,
            storefrontTheme,
            billing: { ...DEFAULT_SETTINGS.billing!, ...(body.billing || {}) },
          },
        });
      }
    } catch {
      // Offline or the server is down: keep what we have
    }
  },
}));

/** The settings in force, for code that is not a component (such as the bag's totals). */
export const currentSettings = (): ShopSettings => useSettingsStore.getState().settings;
