import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Shield, Truck, RefreshCw, Award } from 'lucide-react';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/store/useSettingsStore';
import { useAuthStore } from '@/store/useAuthStore';
import { toast } from '@/store/useToastStore';
import { SUPPORT_EMAIL, INSTAGRAM_HANDLE, INSTAGRAM_URL } from '@/lib/utils';
import { inquiryService } from '@/services/inquiryService';
import { BrandMark } from '@/components/common/BrandMark';
import { isAdminRole } from '@/utils/rbac';

export const Footer: React.FC = () => {
  const { returnWindowDays, announcement, storefrontTheme, billing } = useSettingsStore((s) => s.settings);
  const legal = billing ?? DEFAULT_SETTINGS.billing!;
  const isV62 = storefrontTheme !== 'classic';
  const { user } = useAuthStore();
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [subscribeError, setSubscribeError] = useState<string | null>(null);
  const [privilegeCode, setPrivilegeCode] = useState<string | null>(null);

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setSubscribeError(null);
    try {
      const res = await inquiryService.subscribeNewsletter(trimmed);
      setPrivilegeCode(res.privilegeCode);
      setSubscribed(true);
      setEmail('');
      toast.success(res.alreadySubscribed ? 'You are already subscribed to Footzi Privé.' : 'Welcome to Footzi Privé.');
    } catch (err: any) {
      setSubscribeError(err.message || 'Could not subscribe right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={isV62 ? 'bg-[#ECEEEB] pt-4' : ''}>
    <footer
      className={
        isV62
          ? 'bg-[#141714] text-ivory-100 rounded-t-[34px] overflow-hidden'
          : 'bg-charcoal-950 text-ivory-100 border-t border-charcoal-800'
      }
    >
      {/* Trust Pillars Bar */}
      <div className={`border-b py-10 ${isV62 ? 'border-[#252A25] bg-[#191D19]' : 'border-charcoal-800 bg-charcoal-900/60'}`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
            <div className="flex items-start gap-3.5">
              <Award className={`w-6 h-6 shrink-0 mt-0.5 ${isV62 ? 'text-[#98C19F]' : 'text-sand-400'}`} />
              <div>
                <p className={`${isV62 ? 'font-semibold' : 'font-serif font-medium'} text-base text-ivory-50`}>Agra Artisanal Heritage</p>
                <p className="text-xs text-charcoal-400 mt-1 leading-relaxed">
                  Generational shoemakers crafting each pair with architectural balance.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <Shield className={`w-6 h-6 shrink-0 mt-0.5 ${isV62 ? 'text-[#98C19F]' : 'text-sand-400'}`} />
              <div>
                <p className={`${isV62 ? 'font-semibold' : 'font-serif font-medium'} text-base text-ivory-50`}>100% Genuine Leathers</p>
                <p className="text-xs text-charcoal-400 mt-1 leading-relaxed">
                  Certified full-grain, vegetable-tanned hides and butter-soft Italian nappa.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <Truck className={`w-6 h-6 shrink-0 mt-0.5 ${isV62 ? 'text-[#98C19F]' : 'text-sand-400'}`} />
              <div>
                <p className={`${isV62 ? 'font-semibold' : 'font-serif font-medium'} text-base text-ivory-50`}>Pan-India Express</p>
                <p className="text-xs text-charcoal-400 mt-1 leading-relaxed">
                  Dispatched within 24 hours with live Delhivery Express courier tracking.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <RefreshCw className={`w-6 h-6 shrink-0 mt-0.5 ${isV62 ? 'text-[#98C19F]' : 'text-sand-400'}`} />
              <div>
                <p className={`${isV62 ? 'font-semibold' : 'font-serif font-medium'} text-base text-ivory-50`}>Hassle-Free Exchanges</p>
                <p className="text-xs text-charcoal-400 mt-1 leading-relaxed">
                  Complimentary {returnWindowDays}-day doorstep size replacement across all pincodes.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Footer Links & Newsletter */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-12">
          {/* Brand Philosophy */}
          <div className="lg:col-span-2 space-y-4">
            <Link to="/" className="inline-flex items-center gap-3 group">
              {isV62 && <BrandMark className="w-8 h-8 text-white group-hover:text-[#98C19F] transition-colors shrink-0" />}
              <span>
                <span
                  className={`${
                    isV62 ? 'font-sans font-bold tracking-[0.22em]' : 'font-serif font-semibold tracking-widest'
                  } text-3xl text-ivory-50 uppercase block`}
                >
                  FOOTZI
                </span>
                <span
                  className={`block text-[10px] tracking-ultra uppercase mt-0.5 ${
                    isV62 ? 'text-[#98C19F]' : 'text-sand-400'
                  }`}
                >
                  Agra Atelier • Est. 2024
                </span>
              </span>
            </Link>
            <p className="text-xs text-charcoal-400 leading-relaxed max-w-sm">
              Footzi bridges the timeless stone symmetry and 500-year leathercraft tradition of Agra with contemporary Indian minimalist footwear design. Every silhouette is calibrated for comfort and distinction.
            </p>
            <div className="pt-2 text-xs text-charcoal-400 space-y-1.5">
              <p><strong className="text-ivory-200">Atelier:</strong> Taj Nagari Phase II, Agra, Uttar Pradesh 282001</p>
              <p><strong className="text-ivory-200">Customer Care:</strong> <a href={`mailto:${SUPPORT_EMAIL}`} className="hover:text-ivory-100 transition-colors underline decoration-charcoal-700">{SUPPORT_EMAIL}</a> | <span className="whitespace-nowrap">+91 562 284 9000</span></p>
              <div className="pt-1.5">
                <a
                  href={INSTAGRAM_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Follow Footzi on Instagram"
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                    isV62
                      ? 'border-[#2C332C] bg-[#1B1F1B] text-[#E4E7E3] hover:border-[#98C19F] hover:text-[#98C19F]'
                      : 'border-charcoal-700 bg-charcoal-900 text-ivory-200 hover:border-sand-400 hover:text-sand-300'
                  }`}
                >
                  <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                    <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
                  </svg>
                  <span>{INSTAGRAM_HANDLE}</span>
                </a>
              </div>
            </div>
          </div>

          {/* Footwear Categories */}
          <div>
            <h2 className={`text-xs font-semibold uppercase tracking-widest mb-4 ${isV62 ? 'text-[#98C19F]' : 'text-sand-400'}`}>
              Collections
            </h2>
            <ul className="space-y-2.5 text-xs text-charcoal-400">
              <li>
                <Link to="/shop?category=Sports" className="hover:text-ivory-100 transition-colors">
                  Performance Sports
                </Link>
              </li>
              <li>
                <Link to="/shop?category=Sneakers" className="hover:text-ivory-100 transition-colors">
                  Minimalist Court Sneakers
                </Link>
              </li>
              <li>
                <Link to="/shop?category=Oxfords" className="hover:text-ivory-100 transition-colors">
                  Double Monk & Oxfords
                </Link>
              </li>
              <li>
                <Link to="/shop?category=Boots" className="hover:text-ivory-100 transition-colors">
                  Sandstone Chelsea Boots
                </Link>
              </li>
              <li>
                <Link to="/shop?category=Slip-ons" className="hover:text-ivory-100 transition-colors">
                  Artisanal Slip-ons &amp; Loafers
                </Link>
              </li>
              <li>
                <Link to="/shop?badge=Artisan+Heritage" className="hover:text-ivory-100 transition-colors">
                  The Agra Heritage Edit
                </Link>
              </li>
            </ul>
          </div>

          {/* Customer Concierge */}
          <div>
            <h2 className={`text-xs font-semibold uppercase tracking-widest mb-4 ${isV62 ? 'text-[#98C19F]' : 'text-sand-400'}`}>
              Concierge & Care
            </h2>
            <ul className="space-y-2.5 text-xs text-charcoal-400">
              <li>
                <Link to="/account/orders" className="hover:text-ivory-100 transition-colors">
                  Track Your Shipment
                </Link>
              </li>
              <li>
                <Link to="/track-order" className="hover:text-ivory-100 transition-colors">
                  Delhivery Tracking (No account)
                </Link>
              </li>
              <li>
                <Link to="/refund-policy" className="hover:text-ivory-100 transition-colors">
                  Size Exchange & Refunds
                </Link>
              </li>
              <li>
                <Link to="/shipping-policy" className="hover:text-ivory-100 transition-colors">
                  Delhivery Express Shipping
                </Link>
              </li>
              <li>
                <Link to="/size-guide" className="hover:text-ivory-100 transition-colors">
                  Indian Shoe Size Guide
                </Link>
              </li>
              <li>
                <Link to="/leather-care" className="hover:text-ivory-100 transition-colors">
                  Leather Care Rituals
                </Link>
              </li>
              <li>
                <Link to="/contact" className="hover:text-ivory-100 transition-colors">
                  Contact & Grievance Desk
                </Link>
              </li>
              {isAdminRole(user?.role) && (
                <li>
                  <Link
                    to="/admin"
                    className={`transition-colors ${isV62 ? 'text-[#98C19F] hover:text-[#B2D5B8]' : 'text-sand-400 hover:text-sand-300'}`}
                  >
                    Admin Control Deck
                  </Link>
                </li>
              )}
            </ul>
          </div>

          {/* Newsletter Signup */}
          <div>
            <h2 className={`text-xs font-semibold uppercase tracking-widest mb-4 ${isV62 ? 'text-[#98C19F]' : 'text-sand-400'}`}>
              The Footzi Journal
            </h2>
            <p className="text-xs text-charcoal-400 leading-relaxed mb-4">
              Receive private invitations to limited artisan batch releases and footwear care chronicles.
            </p>

            {subscribed ? (
              <div
                className={`flex items-start gap-2.5 text-xs text-emerald-300 border p-3 leading-relaxed ${
                  isV62
                    ? 'bg-[#1A2920] border-[#2C4736] rounded-2xl'
                    : 'bg-emerald-950/50 border-emerald-800/80 rounded-xs'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                <span>
                  Welcome to Footzi Privé. Enjoy 15% off your first order with privilege code{' '}
                  <strong className="text-white tracking-wider">{privilegeCode || announcement?.code || 'AGRAFIRST'}</strong>.
                </span>
              </div>
            ) : (
              <form onSubmit={handleSubscribe} className="space-y-2">
                <div className="relative">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter your email address"
                    disabled={submitting}
                    className={
                      isV62
                        ? 'w-full bg-[#1E231E] border border-[#2F352F] px-4 py-2.5 text-xs text-ivory-100 placeholder:text-charcoal-500 rounded-full focus:outline-none focus:border-[#98C19F] disabled:opacity-60'
                        : 'w-full bg-charcoal-900 border border-charcoal-700 px-3 py-2 text-xs text-ivory-100 placeholder:text-charcoal-500 rounded-xs focus:outline-none focus:border-sand-400 disabled:opacity-60'
                    }
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className={
                      isV62
                        ? 'absolute right-1 top-1 bottom-1 px-3.5 bg-[#98C19F] text-[#0E1A12] hover:bg-white rounded-full flex items-center justify-center transition-colors disabled:opacity-60'
                        : 'absolute right-1 top-1 bottom-1 px-3 bg-sand-400 text-charcoal-950 hover:bg-sand-500 rounded-xs flex items-center justify-center transition-colors disabled:opacity-60'
                    }
                    aria-label="Subscribe"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                {subscribeError && (
                  <p role="alert" className="text-[11px] text-red-400">
                    {subscribeError}
                  </p>
                )}
                <p className="text-[10px] text-charcoal-500">
                  By subscribing, you agree to our Privacy Policy. Never spammed.
                </p>
              </form>
            )}
          </div>
        </div>

        {/* Bottom Bar: Legal Links & Copyright */}
        <div className={`mt-16 pt-8 border-t space-y-6 ${isV62 ? 'border-[#252A25]' : 'border-charcoal-800'}`}>
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-x-6 gap-y-2 text-[11px] text-charcoal-400">
            <Link to="/privacy-policy" className={`${isV62 ? 'hover:text-[#98C19F]' : 'hover:text-sand-400'} transition-colors`}>
              Privacy Policy
            </Link>
            <span className="text-charcoal-700">•</span>
            <Link to="/terms" className={`${isV62 ? 'hover:text-[#98C19F]' : 'hover:text-sand-400'} transition-colors`}>
              Terms of Service
            </Link>
            <span className="text-charcoal-700">•</span>
            <Link to="/shipping-policy" className={`${isV62 ? 'hover:text-[#98C19F]' : 'hover:text-sand-400'} transition-colors`}>
              Shipping & Delivery
            </Link>
            <span className="text-charcoal-700">•</span>
            <Link to="/refund-policy" className={`${isV62 ? 'hover:text-[#98C19F]' : 'hover:text-sand-400'} transition-colors`}>
              Return & Refund Policy
            </Link>
            <span className="text-charcoal-700">•</span>
            <Link to="/contact" className={`${isV62 ? 'hover:text-[#98C19F]' : 'hover:text-sand-400'} transition-colors`}>
              Grievance Officer
            </Link>
          </div>

          <div className="flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-charcoal-500">
            <div>
              <p>© {new Date().getFullYear()} {legal.companyName}. All rights reserved.</p>
              <p className="text-[11px] text-charcoal-400/80 mt-0.5">
                {legal.gstin ? `GSTIN: ${legal.gstin} • ` : ''}HSN {legal.hsnCode} • Architecturally Conceived in {legal.city}, {legal.state}.
              </p>
            </div>

            {/* Payment & Security Badges */}
            <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-3 text-center">
              <span className="text-[10px] tracking-wider uppercase text-charcoal-400 whitespace-nowrap">
                Secured with Razorpay
              </span>
              <div
                className={
                  isV62
                    ? 'flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[10px] bg-[#1E231E] px-3 py-1 rounded-full border border-[#2F352F] text-[#D8DDD6]'
                    : 'flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[10px] bg-charcoal-900 px-2.5 py-1 rounded-xs border border-charcoal-800 text-charcoal-300'
                }
              >
                <span>UPI</span>
                <span>•</span>
                <span>RuPay</span>
                <span>•</span>
                <span>Visa</span>
                <span>•</span>
                <span>Mastercard</span>
                <span>•</span>
                <span>NetBanking</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </footer>
    </div>
  );
};
