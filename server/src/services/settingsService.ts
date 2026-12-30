import { Setting, IShopSettings } from '../models/Setting.js';

/** What the shop does until an admin changes it. Every field has a value, so the site never depends on the database being filled in. */
export const defaultSettings = (): IShopSettings => ({
  freeShippingThreshold: 1999,
  shippingFee: 149,
  // The ORDER_EXPIRY_MINUTES environment variable still sets the starting value
  orderExpiryMinutes: Number(process.env.ORDER_EXPIRY_MINUTES) || 30,
  returnWindowDays: 7,
  codEnabled: true,
  storefrontTheme: 'bento',
  featuredProductIds: [],
  announcement: {
    enabled: true,
    label: 'Festive Privilege:',
    message: 'Use code {code} for 15% off first order',
    code: 'AGRAFIRST',
  },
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
});

const CACHE_MS = 30_000;

export class SettingsService {
  private cache: { value: IShopSettings; at: number } | null = null;

  /** The settings in force: stored values laid over the defaults. Cached briefly, because most requests need them. */
  async get(): Promise<IShopSettings> {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return this.cache.value;

    const defaults = defaultSettings();
    const stored = await Setting.findOne({ key: 'shop' }).lean();
    const value: IShopSettings = {
      freeShippingThreshold: stored?.freeShippingThreshold ?? defaults.freeShippingThreshold,
      shippingFee: stored?.shippingFee ?? defaults.shippingFee,
      orderExpiryMinutes: stored?.orderExpiryMinutes ?? defaults.orderExpiryMinutes,
      returnWindowDays: stored?.returnWindowDays ?? defaults.returnWindowDays,
      codEnabled: stored?.codEnabled ?? defaults.codEnabled,
      storefrontTheme: stored?.storefrontTheme ?? defaults.storefrontTheme,
      featuredProductIds: Array.isArray(stored?.featuredProductIds)
        ? [...new Set(stored.featuredProductIds)]
        : defaults.featuredProductIds,
      announcement: {
        enabled: stored?.announcement?.enabled ?? defaults.announcement.enabled,
        label: stored?.announcement?.label ?? defaults.announcement.label,
        message: stored?.announcement?.message ?? defaults.announcement.message,
        code: stored?.announcement?.code ?? defaults.announcement.code,
      },
      billing: {
        companyName: stored?.billing?.companyName ?? defaults.billing.companyName,
        tradeName: stored?.billing?.tradeName ?? defaults.billing.tradeName,
        addressLine1: stored?.billing?.addressLine1 ?? defaults.billing.addressLine1,
        city: stored?.billing?.city ?? defaults.billing.city,
        state: stored?.billing?.state ?? defaults.billing.state,
        pincode: stored?.billing?.pincode ?? defaults.billing.pincode,
        gstin: stored?.billing?.gstin ?? defaults.billing.gstin,
        stateCode: stored?.billing?.stateCode ?? defaults.billing.stateCode,
        pan: stored?.billing?.pan ?? defaults.billing.pan,
        cin: stored?.billing?.cin ?? defaults.billing.cin,
        phone: stored?.billing?.phone ?? defaults.billing.phone,
        hsnCode: stored?.billing?.hsnCode ?? defaults.billing.hsnCode,
        gstRate: stored?.billing?.gstRate ?? defaults.billing.gstRate,
      },
    };
    this.cache = { value, at: Date.now() };
    return value;
  }

  /** Saves only the fields given, so editing the banner or billing entity never resets the shipping rules. */
  async update(
    patch: Partial<Omit<IShopSettings, 'announcement' | 'billing'>> & {
      announcement?: Partial<IShopSettings['announcement']>;
      billing?: Partial<IShopSettings['billing']>;
    },
    updatedBy?: string
  ): Promise<IShopSettings> {
    const $set: Record<string, unknown> = { updatedBy };
    for (const key of ['freeShippingThreshold', 'shippingFee', 'orderExpiryMinutes', 'returnWindowDays', 'codEnabled', 'storefrontTheme', 'featuredProductIds'] as const) {
      if (patch[key] !== undefined) {
        $set[key] = key === 'featuredProductIds' && Array.isArray(patch[key]) ? [...new Set(patch[key])] : patch[key];
      }
    }
    for (const [key, value] of Object.entries(patch.announcement ?? {})) {
      if (value !== undefined) $set[`announcement.${key}`] = value;
    }
    for (const [key, value] of Object.entries(patch.billing ?? {})) {
      if (value !== undefined) $set[`billing.${key}`] = value;
    }
    await Setting.updateOne({ key: 'shop' }, { $set, $setOnInsert: { key: 'shop' } }, { upsert: true });
    this.cache = null;
    return this.get();
  }

  /** Forgets the cached copy (used by tests). */
  clearCache(): void {
    this.cache = null;
  }
}

export const settingsService = new SettingsService();

/** Shipping for a bag, from the settings in force. */
export const shippingFor = (subtotal: number, settings: Pick<IShopSettings, 'freeShippingThreshold' | 'shippingFee'>): number =>
  subtotal >= settings.freeShippingThreshold ? 0 : settings.shippingFee;
