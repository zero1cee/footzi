import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Plus, Search, X } from 'lucide-react';
import { adminService } from '@/services/adminService';
import { normalizeProduct, storefrontView } from '@/services/productService';
import { DEFAULT_SETTINGS, ShopSettings, StorefrontTheme, useSettingsStore, writeCachedFeaturedIds } from '@/store/useSettingsStore';
import { formatINR, optimizeImageUrl } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import type { Product } from '@/types';

const inputClass = 'w-full bg-white border border-[#DFE3DC] px-3.5 py-2.5 rounded-xl text-xs focus:outline-none focus:border-[#111311] disabled:opacity-60';

interface Form {
  freeShippingThreshold: string;
  shippingFee: string;
  orderExpiryMinutes: string;
  returnWindowDays: string;
  codEnabled: boolean;
  storefrontTheme: StorefrontTheme;
  featuredProductIds: string[];
  enabled: boolean;
  label: string;
  message: string;
  code: string;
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
  gstRate: string;
}

const THEME_OPTIONS: {
  id: StorefrontTheme;
  name: string;
  badge: string;
  description: string;
  shellBg: string;
  heroBg: string;
  heroInk: string;
  accent: string;
  swatches: string[];
}[] = [
  {
    id: 'bento',
    name: 'Design 1 · Bento Atelier',
    badge: 'v62 Balanced',
    description: 'Sage-stone outer frame, white rounded cards, forest-green drop accents & pastel category tiles.',
    shellBg: '#ECEEEB',
    heroBg: '#FFFFFF',
    heroInk: '#181A18',
    accent: '#3B664A',
    swatches: ['#ECEEEB', '#FFFFFF', '#3B664A', '#EAF2EC'],
  },
  {
    id: 'dark_drop',
    name: 'Design 3 · Dark Hero Drop',
    badge: 'v62 Contrast',
    description: 'Matte obsidian hero spotlight framed in a warm #ECEEEB shell with sage mint CTAs & pastel rows.',
    shellBg: '#ECEEEB',
    heroBg: '#141714',
    heroInk: '#FFFFFF',
    accent: '#98C19F',
    swatches: ['#141714', '#ECEEEB', '#98C19F', '#F5EFE0'],
  },
  {
    id: 'classic',
    name: 'Classic Ivory Atelier',
    badge: 'Heritage Serif',
    description: 'Original warm sandstone ivory backdrop with serif headings and architectural borders.',
    shellBg: '#FAF8F5',
    heroBg: '#FFFFFF',
    heroInk: '#141414',
    accent: '#C8A27C',
    swatches: ['#FAF8F5', '#FFFFFF', '#141414', '#C8A27C'],
  },
];

const toForm = (s: ShopSettings): Form => {
  const b = { ...DEFAULT_SETTINGS.billing!, ...(s.billing || {}) };
  return {
    freeShippingThreshold: String(s.freeShippingThreshold),
    shippingFee: String(s.shippingFee),
    orderExpiryMinutes: String(s.orderExpiryMinutes),
    returnWindowDays: String(s.returnWindowDays),
    codEnabled: s.codEnabled ?? true,
    storefrontTheme: s.storefrontTheme ?? 'bento',
    featuredProductIds: Array.isArray(s.featuredProductIds) ? s.featuredProductIds : [],
    enabled: s.announcement.enabled,
    label: s.announcement.label,
    message: s.announcement.message,
    code: s.announcement.code,
    companyName: b.companyName,
    tradeName: b.tradeName,
    addressLine1: b.addressLine1,
    city: b.city,
    state: b.state,
    pincode: b.pincode,
    gstin: b.gstin,
    stateCode: b.stateCode,
    pan: b.pan,
    cin: b.cin,
    phone: b.phone,
    hsnCode: b.hsnCode,
    gstRate: String(b.gstRate),
  };
};

interface EmailStatus {
  provider: 'brevo' | 'resend' | 'none';
  configured: boolean;
  ready: boolean;
  sandboxOnly: boolean;
  senderEmail: string | null;
  senderDomain: string | null;
  issues: string[];
  lastError: { at: string; provider: string; status?: number; message: string } | null;
}

interface Props {
  token: string;
  isReadOnly: boolean;
  onMessage: (message: string) => void;
}

/** The rules the shop runs by. Saved changes apply to new orders straight away. */
export const SettingsPanel: React.FC<Props> = ({ token, isReadOnly, onMessage }) => {
  const [form, setForm] = useState<Form | null>(null);
  const [emailStatus, setEmailStatus] = useState<EmailStatus | null>(null);
  const [testRecipient, setTestRecipient] = useState('');
  const [testingEmail, setTestingEmail] = useState(false);
  const [testEmailResult, setTestEmailResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [initialFeaturedIds, setInitialFeaturedIds] = useState<string[]>([]);
  const [catalog, setCatalog] = useState<Product[] | null>(null);
  const [knownProducts, setKnownProducts] = useState<Record<string, Product>>({});
  const [hasServerSearch, setHasServerSearch] = useState(false);
  const [catalogTotal, setCatalogTotal] = useState<number>(0);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogError, setCatalogError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    adminService
      .getSettings(token)
      .then((s) => {
        if (!active) return;
        const parsed = toForm(s);
        setForm(parsed);
        setInitialFeaturedIds(parsed.featuredProductIds);
        if (s?.emailStatus) setEmailStatus(s.emailStatus);
      })
      .catch((err) => active && setError(err.message || 'Could not load the settings'));
    return () => {
      active = false;
    };
  }, [token]);

  if (!form) {
    return error ? (
      <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-2xl">{error}</div>
    ) : (
      <p role="status" className="text-xs text-charcoal-500 py-10 text-center">Loading the settings…</p>
    );
  }

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm({ ...form, [key]: value });

  const fetchCatalog = async (search = '') => {
    setLoadingCatalog(true);
    setCatalogError(null);
    const trimmed = search.trim();
    try {
      const qs = new URLSearchParams({ limit: '100' });
      if (trimmed) qs.set('search', trimmed);
      const res = await fetch(`/api/products?${qs.toString()}`);
      if (!res.ok) throw new Error('Could not load existing shoes from the server.');
      const data = await res.json();
      const loaded: Product[] = (data.products ?? []).map((p: any) => storefrontView(normalizeProduct(p)));
      setCatalog(loaded);
      setHasServerSearch(Boolean(trimmed));
      setKnownProducts((prev) => {
        const next = { ...prev };
        for (const p of loaded) {
          const id = p.id || (p as any)._id;
          if (id) next[id] = p;
        }
        return next;
      });
      setCatalogTotal(typeof data.total === 'number' ? data.total : loaded.length);
    } catch (err: any) {
      setCatalogError(err.message || 'Could not load existing shoes.');
    } finally {
      setLoadingCatalog(false);
    }
  };

  const openPicker = async () => {
    const next = !pickerOpen;
    setPickerOpen(next);
    if (next && catalog === null && !loadingCatalog) {
      await fetchCatalog();
    }
  };

  const toggleFeaturedShoe = (id: string) => {
    const current = Array.from(new Set(form.featuredProductIds));
    if (current.includes(id)) {
      set('featuredProductIds', current.filter((x) => x !== id));
    } else if (current.length < 8) {
      set('featuredProductIds', [...current, id]);
    }
  };

  const moveFeaturedShoe = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= form.featuredProductIds.length) return;
    const next = [...form.featuredProductIds];
    [next[index], next[target]] = [next[target], next[index]];
    set('featuredProductIds', next);
  };

  const catalogById = new Map<string, Product>(Object.entries(knownProducts));
  const unavailableIds =
    catalog !== null && !hasServerSearch && catalogTotal <= catalog.length && !catalogSearch.trim()
      ? form.featuredProductIds.filter((id) => !catalogById.has(id))
      : [];
  const featuredDirty =
    form.featuredProductIds.length !== initialFeaturedIds.length ||
    form.featuredProductIds.some((id, idx) => id !== initialFeaturedIds[idx]);
  const isOutOfStock = (p: Product) =>
    Array.isArray(p.variants) && p.variants.length > 0 && !p.variants.some((v) => v.stock > 0);
  const filteredCatalog = (catalog ?? []).filter((p) => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return true;
    return p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
  });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await adminService.updateSettings(
        {
          freeShippingThreshold: Number(form.freeShippingThreshold),
          shippingFee: Number(form.shippingFee),
          orderExpiryMinutes: Number(form.orderExpiryMinutes),
          returnWindowDays: Number(form.returnWindowDays),
          codEnabled: form.codEnabled,
          storefrontTheme: form.storefrontTheme,
          featuredProductIds: form.featuredProductIds,
          announcement: { enabled: form.enabled, label: form.label.trim(), message: form.message.trim(), code: form.code.trim() },
          billing: {
            companyName: form.companyName.trim(),
            tradeName: form.tradeName.trim(),
            addressLine1: form.addressLine1.trim(),
            city: form.city.trim(),
            state: form.state.trim(),
            pincode: form.pincode.trim(),
            gstin: form.gstin.trim().toUpperCase(),
            stateCode: form.stateCode.trim(),
            pan: form.pan.trim().toUpperCase(),
            cin: form.cin.trim().toUpperCase(),
            phone: form.phone.trim(),
            hsnCode: form.hsnCode.trim(),
            gstRate: Number(form.gstRate),
          },
        },
        token
      );
      const saved = toForm(res.settings);
      setForm(saved);
      setInitialFeaturedIds(saved.featuredProductIds);
      writeCachedFeaturedIds(saved.featuredProductIds);
      // The storefront in this browser picks up the change at once while keeping public runtime fields (e.g. turnstileSiteKey, socialLinks)
      useSettingsStore.setState((state) => ({
        settings: { ...state.settings, ...res.settings },
      }));
      onMessage(res.message);
    } catch (err: any) {
      setError(err.message || 'Could not save the settings');
    } finally {
      setSaving(false);
    }
  };

  const handleTestEmail = async () => {
    if (testingEmail || isReadOnly) return;
    setTestingEmail(true);
    setTestEmailResult(null);
    try {
      const res = await adminService.sendTestEmail(testRecipient.trim() || undefined, token);
      if (res.emailStatus) setEmailStatus(res.emailStatus);
      setTestEmailResult({ ok: true, text: res.message });
    } catch (err: any) {
      setTestEmailResult({ ok: false, text: err.message || 'Email delivery check failed.' });
    } finally {
      setTestingEmail(false);
    }
  };

  const [before, after] = form.message.split('{code}');
  const field = (id: string, label: string, key: keyof Form, hint: string, props: Record<string, unknown> = {}) => {
    const inputType = (props.type as string) || 'number';
    return (
      <div>
        <label htmlFor={id} className="block text-xs font-semibold text-charcoal-700 mb-1">{label}</label>
        <input
          id={id}
          type={inputType}
          {...(inputType === 'number' ? { min: 0 } : {})}
          className={inputClass}
          disabled={isReadOnly}
          value={form[key] as string}
          onChange={(e) => set(key, e.target.value as never)}
          {...props}
        />
        <p className="text-[11px] text-charcoal-500 mt-1">{hint}</p>
      </div>
    );
  };

  return (
    <form onSubmit={save} className="bg-white p-6 sm:p-8 rounded-[24px] border border-[#E5E8E3]/80 shadow-[0_4px_24px_rgba(0,0,0,0.03)] space-y-8">
      <div className="border-b border-[#ECEEEB] pb-4">
        <h3 className="text-lg font-semibold text-[#181A18]">Shop settings</h3>
        <p className="text-xs text-charcoal-500 mt-0.5">The rules the shop runs by. New orders use changes straight away and the storefront follows within a couple of minutes. Existing orders keep what they were charged.</p>
      </div>

      {error && <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-2xl">{error}</div>}
      {isReadOnly && <p className="text-[11px] text-charcoal-500">The read-only demo can look but not change settings.</p>}

      <section aria-labelledby="settings-shipping" className="space-y-4">
        <h4 id="settings-shipping" className="text-[11px] uppercase tracking-widest font-bold text-charcoal-700">Shipping</h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          {field('set-threshold', 'Free shipping from (₹)', 'freeShippingThreshold', 'Orders at or above this subtotal ship free. Enter 0 to ship everything free.', { required: true })}
          {field('set-fee', 'Shipping fee (₹)', 'shippingFee', 'Charged on smaller orders.', { required: true })}
        </div>
        <p className="text-[11px] text-charcoal-600">
          Customers will see: free shipping on orders of {formatINR(Number(form.freeShippingThreshold) || 0)} or more, otherwise {formatINR(Number(form.shippingFee) || 0)}.
        </p>
      </section>

      <section aria-labelledby="settings-orders" className="space-y-4">
        <h4 id="settings-orders" className="text-[11px] uppercase tracking-widest font-bold text-charcoal-700">Orders and returns</h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          {field('set-expiry', 'Hold unpaid orders for (minutes)', 'orderExpiryMinutes', 'Between 5 and 1440. After this the pairs go back on sale.', { required: true, min: 5, max: 1440 })}
          {field('set-window', 'Return window (days)', 'returnWindowDays', 'Days after delivery that a return or exchange can be requested (1 to 60).', { required: true, min: 1, max: 60 })}
        </div>
      </section>

      <section aria-labelledby="settings-payments" className="space-y-3">
        <h4 id="settings-payments" className="text-[11px] uppercase tracking-widest font-bold text-charcoal-700">Payments & Checkout</h4>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-[#F6F7F5] border border-[#DFE3DC] rounded-2xl">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <label htmlFor="set-cod" className="text-xs font-semibold text-charcoal-900 cursor-pointer">
                Cash on Delivery (COD)
              </label>
              <span
                className={`text-[10px] uppercase tracking-wider font-semibold px-2.5 py-0.5 rounded-full border ${
                  form.codEnabled
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {form.codEnabled ? 'On — Available to Customers' : 'Off — Prepaid Only'}
              </span>
            </div>
            <p className="text-[11px] text-charcoal-500 leading-relaxed">
              When turned on, customers can place Cash on Delivery orders and see COD availability on product pages. Turning this off restricts checkout to online payments (Razorpay).
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-charcoal-800 shrink-0 cursor-pointer">
            <input
              id="set-cod"
              type="checkbox"
              role="switch"
              aria-checked={form.codEnabled}
              checked={form.codEnabled}
              disabled={isReadOnly}
              onChange={(e) => set('codEnabled', e.target.checked)}
              className="h-4 w-4 accent-[#3B664A] cursor-pointer disabled:cursor-not-allowed"
            />
            <span>{form.codEnabled ? 'Enabled' : 'Disabled'}</span>
          </label>
        </div>
      </section>

      <section aria-labelledby="settings-appearance" className="space-y-3">
        <div>
          <h4 id="settings-appearance" className="text-[11px] uppercase tracking-widest font-bold text-charcoal-700">
            Storefront Appearance
          </h4>
          <p className="text-[11px] text-charcoal-500 mt-0.5">
            Switch the live homepage &amp; storefront theme immediately without redeploying.
          </p>
        </div>

        <div role="radiogroup" aria-label="Storefront appearance" className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {THEME_OPTIONS.map((theme) => {
            const selected = form.storefrontTheme === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={isReadOnly}
                onClick={() => set('storefrontTheme', theme.id)}
                className={`text-left p-4 rounded-2xl border-2 transition-all disabled:opacity-60 disabled:cursor-not-allowed ${
                  selected
                    ? 'border-[#111311] bg-[#F7F8F6] shadow-sm'
                    : 'border-[#E5E8E3] bg-white hover:border-[#BFC5BD]'
                }`}
              >
                {/* Mini Visual Wireframe Preview */}
                <div
                  className="rounded-xl p-2.5 mb-3 border border-black/5 space-y-1.5"
                  style={{ backgroundColor: theme.shellBg }}
                >
                  <div className="h-2 w-full rounded-full bg-white/90" />
                  <div
                    className="rounded-lg p-2 flex items-center justify-between gap-2"
                    style={{ backgroundColor: theme.heroBg, color: theme.heroInk }}
                  >
                    <div className="space-y-1 flex-1">
                      <div className="h-1.5 w-12 rounded-full opacity-80" style={{ backgroundColor: theme.accent }} />
                      <div className="h-2 w-20 rounded-full opacity-90" style={{ backgroundColor: theme.heroInk }} />
                    </div>
                    <div className="w-6 h-5 rounded-md opacity-85" style={{ backgroundColor: theme.accent }} />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-semibold text-[#181A18]">{theme.name}</span>
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-white border border-[#E0E4DE] text-[#4A4E49] shrink-0">
                    {theme.badge}
                  </span>
                </div>
                <p className="text-[11px] text-[#6E736D] leading-relaxed">{theme.description}</p>
                <div className="flex items-center gap-1.5 mt-2.5">
                  {theme.swatches.map((hex) => (
                    <span
                      key={hex}
                      className="w-3.5 h-3.5 rounded-full border border-black/10"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  {selected && (
                    <span className="ml-auto text-[10px] uppercase tracking-wider font-bold text-[#3B664A]">
                      Active
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="settings-home-shoes" className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 id="settings-home-shoes" className="text-[11px] uppercase tracking-widest font-bold text-charcoal-700">
              Homepage Shoes (Mobile &amp; Tablet)
            </h4>
            <p className="text-[11px] text-charcoal-500 mt-0.5">
              Choose up to 8 existing shoes and their exact order for the homepage Curated Collection grid (2 × 4 on mobile/tablet; shown first on desktop).
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {form.featuredProductIds.length > 0 && !isReadOnly && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => set('featuredProductIds', [])}
              >
                Reset to auto
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isReadOnly}
              onClick={() => void openPicker()}
            >
              {pickerOpen ? 'Hide picker' : 'Choose shoes'}
            </Button>
          </div>
        </div>

        <div className="p-3.5 bg-[#F6F7F5] border border-[#DFE3DC] rounded-2xl text-xs text-charcoal-700 flex flex-wrap items-center justify-between gap-2">
          <span>
            {form.featuredProductIds.length === 0 ? (
              'Currently showing automatic catalog order (first 8 active shoes on mobile/tablet).'
            ) : (
              <>
                <strong>{form.featuredProductIds.length}</strong> custom {form.featuredProductIds.length === 1 ? 'shoe' : 'shoes'} selected (max 8).
                {featuredDirty && <span className="ml-1 font-semibold text-[#3B664A]">Unsaved changes — save settings to publish live.</span>}
              </>
            )}
            {form.featuredProductIds.length === 0 && featuredDirty && (
              <span className="ml-1 font-semibold text-[#3B664A]">Unsaved changes — save settings to revert to automatic order.</span>
            )}
          </span>
          {unavailableIds.length > 0 && !isReadOnly && (
            <button
              type="button"
              onClick={() => set('featuredProductIds', form.featuredProductIds.filter((id) => !unavailableIds.includes(id)))}
              className="text-[11px] font-semibold text-red-700 underline hover:text-red-900 shrink-0"
            >
              Remove {unavailableIds.length} unavailable
            </button>
          )}
        </div>

        {pickerOpen && (
          <div className="p-4 bg-[#F6F7F5] border border-[#DFE3DC] rounded-2xl space-y-4">
            {catalogError && (
              <div role="alert" className="p-2.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">
                {catalogError}
              </div>
            )}

            {/* Selected ordered list */}
            {form.featuredProductIds.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-charcoal-700">
                  Selected display order ({form.featuredProductIds.length} / 8)
                </p>
                <div className="space-y-1.5">
                  {form.featuredProductIds.map((id, idx) => {
                    const p = catalogById.get(id);
                    const soldOut = p ? isOutOfStock(p) : false;
                    return (
                      <div
                        key={id}
                        className="flex items-center gap-2.5 bg-white border border-[#DFE3DC] rounded-xl px-2.5 py-2"
                      >
                        <span className="w-5 text-[11px] font-bold text-[#3B664A] shrink-0 text-center">
                          #{idx + 1}
                        </span>
                        {p?.images?.[0] ? (
                          <img
                            src={optimizeImageUrl(p.images[0], 120)}
                            alt=""
                            className="w-9 h-9 rounded-lg object-contain bg-[#F4F6F3] shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-lg bg-[#E3E7E1] shrink-0" />
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p className="text-xs font-semibold text-[#181A18] truncate">
                              {p ? p.name : `Unavailable shoe (${id.slice(-6)})`}
                            </p>
                            {soldOut && (
                              <span className="text-[9px] uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                                Out of stock
                              </span>
                            )}
                          </div>
                          {p && (
                            <p className="text-[10px] text-charcoal-500">
                              {p.category} · {formatINR(p.price)}{idx === 0 ? ' · Desktop Hero #1' : ''}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            aria-label={`Move ${p?.name || id} up`}
                            disabled={idx === 0}
                            onClick={() => moveFeaturedShoe(idx, -1)}
                            className="p-1.5 rounded-lg border border-[#E5E8E3] hover:bg-[#ECEEEB] disabled:opacity-30"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Move ${p?.name || id} down`}
                            disabled={idx === form.featuredProductIds.length - 1}
                            onClick={() => moveFeaturedShoe(idx, 1)}
                            className="p-1.5 rounded-lg border border-[#E5E8E3] hover:bg-[#ECEEEB] disabled:opacity-30"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove ${p?.name || id} from homepage`}
                            onClick={() => toggleFeaturedShoe(id)}
                            className="p-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Compact 2-column mobile/tablet grid preview */}
                <div className="pt-2 space-y-1.5">
                  <p className="text-[10px] uppercase tracking-wider font-semibold text-charcoal-600">
                    Mobile / tablet grid preview (2 per row)
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-w-md sm:max-w-lg">
                    {form.featuredProductIds.map((id, idx) => {
                      const p = catalogById.get(id);
                      return (
                        <div key={`prev-${id}`} className="bg-white border border-[#DFE3DC] rounded-xl p-1.5 text-center space-y-1">
                          <div className="aspect-square rounded-lg bg-[#F4F6F3] flex items-center justify-center overflow-hidden relative">
                            <span className="absolute top-1 left-1 text-[9px] font-bold bg-[#111311] text-white px-1.5 py-0.5 rounded-full">
                              {idx + 1}
                            </span>
                            {p?.images?.[0] && (
                              <img src={optimizeImageUrl(p.images[0], 160)} alt="" className="w-full h-full object-contain p-1" />
                            )}
                          </div>
                          <p className="text-[10px] font-medium text-[#181A18] truncate">{p ? p.name : 'Removed'}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Existing catalog selector */}
            <div className="space-y-2.5">
              <div className="flex gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-3.5 h-3.5 text-charcoal-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    aria-label="Search existing shoes for homepage"
                    placeholder="Search existing shoes by name or category…"
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    className={`${inputClass} pl-8`}
                  />
                </div>
                {catalogTotal > (catalog?.length ?? 0) && (
                  <Button type="button" variant="outline" size="sm" onClick={() => void fetchCatalog(catalogSearch)}>
                    Search server
                  </Button>
                )}
              </div>

              {loadingCatalog ? (
                <p className="text-xs text-charcoal-500 py-4 text-center">Loading catalog shoes…</p>
              ) : filteredCatalog.length === 0 ? (
                <p className="text-xs text-charcoal-500 py-4 text-center">No matching active shoes found.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1">
                  {filteredCatalog.map((p) => {
                    const id = p.id || (p as any)._id;
                    const isSelected = form.featuredProductIds.includes(id);
                    const isFull = form.featuredProductIds.length >= 8 && !isSelected;
                    const soldOut = isOutOfStock(p);
                    return (
                      <button
                        key={id}
                        type="button"
                        disabled={isFull}
                        onClick={() => toggleFeaturedShoe(id)}
                        className={`flex items-center gap-2.5 p-2 rounded-xl border text-left transition-all disabled:opacity-45 ${
                          isSelected
                            ? 'bg-[#EAF2EC] border-[#3B664A] text-[#181A18]'
                            : 'bg-white border-[#DFE3DC] hover:border-[#111311]'
                        }`}
                      >
                        {p.images?.[0] && (
                          <img
                            src={optimizeImageUrl(p.images[0], 120)}
                            alt=""
                            className="w-10 h-10 rounded-lg object-contain bg-[#F4F6F3] shrink-0"
                          />
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p className="text-xs font-semibold text-[#181A18] truncate">{p.name}</p>
                            {soldOut && (
                              <span className="text-[9px] uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                                Sold out
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-charcoal-500">
                            {p.category} · {formatINR(p.price)}
                          </p>
                        </div>
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                            isSelected ? 'bg-[#3B664A] text-white' : 'bg-[#ECEEEB] text-[#181A18]'
                          }`}
                          aria-hidden="true"
                        >
                          {isSelected ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      <section aria-labelledby="settings-banner" className="space-y-4">
        <h4 id="settings-banner" className="text-[11px] uppercase tracking-widest font-bold text-charcoal-700">Announcement bar</h4>
        <label className="flex items-center gap-2 text-xs text-charcoal-700 cursor-pointer">
          <input type="checkbox" checked={form.enabled} disabled={isReadOnly} onChange={(e) => set('enabled', e.target.checked)} />
          Show the bar at the top of every page
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          <div>
            <label htmlFor="set-label" className="block text-xs font-semibold text-charcoal-700 mb-1">Label</label>
            <input id="set-label" className={inputClass} maxLength={40} disabled={isReadOnly} value={form.label} onChange={(e) => set('label', e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="set-message" className="block text-xs font-semibold text-charcoal-700 mb-1">Message</label>
            <input id="set-message" className={inputClass} maxLength={160} disabled={isReadOnly} value={form.message} onChange={(e) => set('message', e.target.value)} />
            <p className="text-[11px] text-charcoal-500 mt-1">Write <code className="font-mono">{'{code}'}</code> where the coupon code should appear.</p>
          </div>
          <div>
            <label htmlFor="set-code" className="block text-xs font-semibold text-charcoal-700 mb-1">Coupon code</label>
            <input id="set-code" className={`${inputClass} uppercase`} maxLength={24} disabled={isReadOnly} value={form.code} onChange={(e) => set('code', e.target.value)} />
          </div>
        </div>
        <div className="bg-[#141714] text-ivory-100 text-xs py-2.5 px-4 rounded-2xl text-center" aria-label="Preview of the announcement bar">
          {form.enabled ? (
            <>
              {form.label && <span className="text-[#98C19F] font-medium mr-1.5">{form.label}</span>}
              {before}
              {after !== undefined && form.code && <span className="font-semibold text-white tracking-widest bg-[#24392C] px-2 py-0.5 rounded-full">{form.code.toUpperCase()}</span>}
              {after}
            </>
          ) : (
            <span className="text-charcoal-400">The bar is hidden.</span>
          )}
        </div>
      </section>

      <section aria-labelledby="settings-billing" className="space-y-4">
        <div>
          <h4 id="settings-billing" className="text-[11px] uppercase tracking-widest font-bold text-charcoal-700">
            Statutory Billing &amp; GST Invoice Entity
          </h4>
          <p className="text-[11px] text-charcoal-500 mt-0.5">
            Printed on customer GST Tax Invoices and footer statutory notices. Leave GSTIN, PAN, or CIN blank if not applicable.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {field('set-bill-company', 'Legal entity name', 'companyName', 'Registered company or proprietor name.', { type: 'text', required: true })}
          {field('set-bill-trade', 'Trade / brand name', 'tradeName', 'Shown on simplified customer receipts.', { type: 'text', required: true })}
          {field('set-bill-gstin', 'GSTIN (optional)', 'gstin', '15-character GSTIN, or leave blank.', { type: 'text', maxLength: 20 })}
          {field('set-bill-address', 'Registered address', 'addressLine1', 'Street or enclave address on invoices.', { type: 'text', required: true })}
          {field('set-bill-city', 'City', 'city', 'City of dispatch / atelier.', { type: 'text', required: true })}
          {field('set-bill-state', 'State', 'state', 'Used to determine intra-state vs inter-state GST.', { type: 'text', required: true })}
          {field('set-bill-pin', 'PIN code', 'pincode', '6-digit Indian postal PIN code.', { type: 'text', required: true, maxLength: 6 })}
          {field('set-bill-state-code', 'GST state code', 'stateCode', '2-digit state code (e.g. 09 for Uttar Pradesh).', { type: 'text', required: true, maxLength: 2 })}
          {field('set-bill-pan', 'PAN (optional)', 'pan', '10-character Permanent Account Number.', { type: 'text', maxLength: 10 })}
          {field('set-bill-cin', 'CIN (optional)', 'cin', 'Corporate Identification Number if registered.', { type: 'text', maxLength: 30 })}
          {field('set-bill-phone', 'Invoice support phone', 'phone', 'Displayed on invoice correspondence.', { type: 'text', maxLength: 30 })}
          {field('set-bill-hsn', 'Footwear HSN code', 'hsnCode', 'Default 6403 for leather footwear.', { type: 'text', required: true, maxLength: 12 })}
          {field('set-bill-gst-rate', 'GST rate (%)', 'gstRate', 'Tax rate included in product prices (e.g. 18).', { type: 'number', min: 0, max: 28, required: true })}
        </div>
      </section>

      {emailStatus && (
        <section aria-labelledby="settings-email-health" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 id="settings-email-health" className="text-[11px] uppercase tracking-widest font-bold text-charcoal-700">
                Transactional Email &amp; Domain Readiness
              </h4>
              <p className="text-[11px] text-charcoal-500 mt-0.5">
                Runtime check of `BREVO_API_KEY` / `RESEND_API_KEY` and sender domain verification.
              </p>
            </div>
            <span
              className={`text-[10px] uppercase tracking-wider font-bold px-2.5 py-1 rounded-full border ${
                emailStatus.ready
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : emailStatus.sandboxOnly
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-red-50 text-red-700 border-red-200'
              }`}
            >
              {emailStatus.ready
                ? `Verified · ${emailStatus.provider}`
                : emailStatus.sandboxOnly
                  ? `Sandbox Only · ${emailStatus.provider}`
                  : emailStatus.configured
                    ? `Attention · ${emailStatus.provider}`
                    : 'Not Configured'}
            </span>
          </div>

          <div className="p-4 rounded-2xl border border-[#E5E8E3] bg-[#F7F8F6] space-y-3 text-xs">
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-charcoal-700">
              <span>
                <strong>Provider:</strong> {emailStatus.provider === 'none' ? 'Disabled (dev console only)' : emailStatus.provider.toUpperCase()}
              </span>
              <span>
                <strong>Sender:</strong> {emailStatus.senderEmail || 'Unset'}
              </span>
            </div>

            {emailStatus.issues.length > 0 && (
              <ul className="list-disc pl-4 space-y-1 text-[11px] text-amber-800">
                {emailStatus.issues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            )}

            {emailStatus.lastError && (
              <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                <strong>Last provider rejection ({emailStatus.lastError.provider}):</strong> {emailStatus.lastError.message}
              </p>
            )}

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <div className="flex-1">
                <label htmlFor="set-test-email" className="sr-only">
                  Test email recipient
                </label>
                <input
                  id="set-test-email"
                  type="email"
                  disabled={isReadOnly || testingEmail}
                  value={testRecipient}
                  onChange={(e) => setTestRecipient(e.target.value)}
                  placeholder="Optional recipient (defaults to your admin email)"
                  className={inputClass}
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="!rounded-full shrink-0"
                isLoading={testingEmail}
                disabled={isReadOnly}
                onClick={handleTestEmail}
              >
                Send Test Email
              </Button>
            </div>

            {testEmailResult && (
              <p
                role={testEmailResult.ok ? 'status' : 'alert'}
                className={`text-[11px] px-3 py-2 rounded-xl border ${
                  testEmailResult.ok
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-red-50 text-red-700 border-red-200'
                }`}
              >
                {testEmailResult.text}
              </p>
            )}
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-4 border-t border-[#ECEEEB]">
        <a
          href="/"
          className="text-xs font-medium text-[#3B664A] hover:text-[#181A18] underline mr-auto py-2"
        >
          View Live Storefront →
        </a>
        <Button type="button" variant="outline" size="sm" className="!rounded-full" disabled={isReadOnly} onClick={() => setForm(toForm(DEFAULT_SETTINGS))}>Fill in the starting values</Button>
        <Button type="submit" variant="primary" size="sm" className="!rounded-full !bg-[#111311]" isLoading={saving} disabled={isReadOnly}>Save settings</Button>
      </div>
    </form>
  );
};
