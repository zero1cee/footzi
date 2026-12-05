import { create } from 'zustand';

export type StorefrontTheme = 'bento' | 'dark_drop' | 'classic';

export interface ShopSettings {
  freeShippingThreshold: number;
  shippingFee: number;
  orderExpiryMinutes: number;
  returnWindowDays: number;
  codEnabled: boolean;
  storefrontTheme: StorefrontTheme;
  announcement: { enabled: boolean; label: string; message: string; code: string };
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
        set({ settings: { ...DEFAULT_SETTINGS, ...body, storefrontTheme } });
      }
    } catch {
      // Offline or the server is down: keep what we have
    }
  },
}));

/** The settings in force, for code that is not a component (such as the bag's totals). */
export const currentSettings = (): ShopSettings => useSettingsStore.getState().settings;
