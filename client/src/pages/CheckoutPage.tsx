import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { rememberGuestOrder } from '@/lib/guestOrders';
import { Lock, CheckCircle2, ArrowRight, Truck, CreditCard, Banknote, Sparkles, AlertCircle, ShieldCheck } from 'lucide-react';
import { useCartStore } from '@/store/useCartStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { couponService } from '@/services/couponService';
import { orderService, OrderAuth } from '@/services/orderService';
import { formatINR, isBackendUnreachable } from '@/lib/utils';
import {
  INDIAN_STATES,
  getCitiesForState,
  getStateFromCity,
  getCityAndStateFromPincode,
  getCityAndStateFromPincodeAsync,
  normalizeIndianState,
} from '@/lib/indiaGeo';
import { Button } from '@/components/ui/Button';
import { TurnstileWidget, useTurnstileSiteKey } from '@/components/common/TurnstileWidget';
import { useDocumentMeta } from '@/hooks/useDocumentMeta';
import { useDialogA11y } from '@/hooks/useDialogA11y';
import { trackInitiateCheckout, trackPurchase } from '@/lib/analytics';

interface PendingPayment {
  createdOrder: any;
  gatewayOrder: any;
  /** An account's sign-in token, or the order secret for a guest order. */
  auth: OrderAuth;
}

const RAZORPAY_SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js';

const loadRazorpayScript = (): Promise<void> =>
  new Promise((resolve, reject) => {
    if ((window as any).Razorpay) return resolve();
    const script = document.createElement('script');
    script.src = RAZORPAY_SCRIPT;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Could not load the payment gateway. Check your connection and try again.'));
    document.body.appendChild(script);
  });

export const CheckoutPage: React.FC = () => {
  useDocumentMeta({ title: 'Checkout — Footzi', noindex: true });
  const { items, getSubtotal, getDiscountAmount, getShippingFee, getTotal, clearCart, couponCode, removeCoupon } = useCartStore();
  const { user, token } = useAuthStore();
  const codEnabled = useSettingsStore((s) => s.settings.codEnabled);
  const returnWindowDays = useSettingsStore((s) => s.settings.returnWindowDays);

  const [formData, setFormData] = useState({
    // A guest starts with an empty form; a signed-in customer's details are filled from their account below
    firstName: user?.name ? user.name.split(' ')[0] : '',
    lastName: user?.name && user.name.split(' ').length > 1 ? user.name.split(' ').slice(1).join(' ') : '',
    email: user?.email || '',
    phone: user?.phone || '',
    address: '',
    city: '',
    state: '',
    pincode: '',
    paymentMethod: 'razorpay',
  });
  const pincodeLookupVersion = useRef(0);
  const addressEditVersion = useRef(0);

  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const turnstileSiteKey = useTurnstileSiteKey();
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetSignal, setTurnstileResetSignal] = useState(0);
  const [completedOrderData, setCompletedOrderData] = useState<{
    orderNumber: string;
    trackingNumber: string;
    total: number;
    paymentMethod: 'razorpay' | 'cod';
    /** Where this customer reopens the order: their account, or for a guest the private link. */
    orderLink: string | null;
    isGuest: boolean;
    email: string;
  } | null>(null);

  // Interactive Payment Sheet Modal State
  const [pendingPayment, setPendingPayment] = useState<PendingPayment | null>(null);
  const [isVerifyingPayment, setIsVerifyingPayment] = useState(false);
  const [verificationFailure, setVerificationFailure] = useState<{
    pending: PendingPayment;
    razorpayPaymentId: string;
    razorpaySignature: string;
    message: string;
    orderLink: string | null;
  } | null>(null);

  useEffect(() => {
    if (user) {
      const defaultAddr =
        user.addresses?.find((a) => a.isDefault) || user.addresses?.[0];
      setFormData((prev) => ({
        ...prev,
        firstName: (defaultAddr?.name || user.name).split(' ')[0],
        lastName: (defaultAddr?.name || user.name).split(' ').slice(1).join(' ') || prev.lastName,
        email: user.email,
        phone: defaultAddr?.phone || user.phone || prev.phone,
        address: defaultAddr?.addressLine || prev.address,
        city: defaultAddr?.city || prev.city,
        state: defaultAddr?.state ? normalizeIndianState(defaultAddr.state) : prev.state,
        pincode: defaultAddr?.pincode || prev.pincode,
      }));
    } else {
      const savedPin = localStorage.getItem('footzi_shipping_pincode');
      if (savedPin) {
        const cleanPin = savedPin.replace(/\D/g, '').slice(0, 6);
        const geo = getCityAndStateFromPincode(cleanPin);
        setFormData((prev) => ({
          ...prev,
          pincode: prev.pincode || cleanPin,
          city: prev.city || geo?.city || '',
          state: prev.state || geo?.state || '',
        }));
        if (cleanPin.length === 6) {
          const lookupVersion = ++pincodeLookupVersion.current;
          const editVersion = addressEditVersion.current;
          void getCityAndStateFromPincodeAsync(cleanPin).then((location) => {
            if (
              !location ||
              lookupVersion !== pincodeLookupVersion.current ||
              editVersion !== addressEditVersion.current
            ) return;
            setFormData((prev) =>
              prev.pincode === cleanPin
                ? { ...prev, city: location.city || prev.city, state: location.state || prev.state }
                : prev
            );
          });
        }
      }
    }
  }, [user]);

  useEffect(() => {
    void useSettingsStore.getState().load();
    if (items.length > 0) {
      trackInitiateCheckout({
        items: items.map((i) => ({ id: i.id, name: i.productName, price: i.price, quantity: i.quantity })),
        totalValue: getTotal(),
      });
    }
  }, []);

  useEffect(() => {
    if (!codEnabled && formData.paymentMethod === 'cod') {
      setFormData((prev) => ({ ...prev, paymentMethod: 'razorpay' }));
    }
  }, [codEnabled, formData.paymentMethod]);

  const subtotal = getSubtotal();
  const discount = getDiscountAmount();
  const shipping = getShippingFee();
  const total = getTotal();

  const orderCustomerName = () => `${formData.firstName} ${formData.lastName}`.trim();

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;

    if (name === 'phone') {
      const cleanPhone = value.replace(/\D/g, '').slice(0, 10);
      setFormData((prev) => ({ ...prev, phone: cleanPhone }));
      return;
    }

    if (name === 'pincode') {
      const cleanPin = value.replace(/\D/g, '').slice(0, 6);
      const geo = getCityAndStateFromPincode(cleanPin);
      const lookupVersion = ++pincodeLookupVersion.current;
      const editVersion = addressEditVersion.current;
      if (cleanPin.length === 6) localStorage.setItem('footzi_shipping_pincode', cleanPin);
      setFormData((prev) => ({
        ...prev,
        pincode: cleanPin,
        city: geo?.city || prev.city,
        state: geo?.state || prev.state,
      }));
      if (cleanPin.length === 6) {
        void getCityAndStateFromPincodeAsync(cleanPin).then((location) => {
          if (
            !location ||
            lookupVersion !== pincodeLookupVersion.current ||
            editVersion !== addressEditVersion.current
          ) return;
          setFormData((prev) =>
            prev.pincode === cleanPin
              ? { ...prev, city: location.city || prev.city, state: location.state || prev.state }
              : prev
          );
        });
      }
      return;
    }

    if (name === 'city') {
      addressEditVersion.current += 1;
      const detectedState = getStateFromCity(value);
      setFormData((prev) => ({
        ...prev,
        city: value,
        state: detectedState || prev.state,
      }));
      return;
    }

    if (name === 'state') addressEditVersion.current += 1;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanPhone = formData.phone.replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setErrorMessage('Please enter a valid 10-digit Indian mobile number (e.g. 9876543210) to receive Delhivery delivery OTP and tracking updates.');
      return;
    }

    const cleanPin = formData.pincode.replace(/\D/g, '');
    if (cleanPin.length !== 6) {
      setErrorMessage('Please enter a valid 6-digit Indian postal PIN code.');
      return;
    }

    if (!token && turnstileSiteKey && !turnstileToken) {
      setErrorMessage('Please complete the security verification check before placing your order.');
      return;
    }

    setIsProcessing(true);

    try {
      // Signed in: the order goes on the account. Otherwise it is a guest order, and the server hands back a
      // secret (below) that proves it is theirs for paying, viewing and cancelling.
      let auth: OrderAuth = token;

      const selectedMethod: 'razorpay' | 'cod' = codEnabled && formData.paymentMethod === 'cod' ? 'cod' : 'razorpay';

      // 1. Create order on backend with server-computed prices and stock reservation
      const orderPayload = {
        customerName: `${formData.firstName} ${formData.lastName}`.trim(),
        customerEmail: formData.email,
        customerPhone: formData.phone,
        items: items.map((item) => ({
          productId: item.productId,
          variantSku: item.sku,
          size: item.size,
          color: item.color,
          quantity: item.quantity,
        })),
        shippingAddress: {
          name: `${formData.firstName} ${formData.lastName}`.trim(),
          phone: formData.phone,
          addressLine: formData.address,
          city: formData.city,
          state: formData.state,
          pincode: formData.pincode,
        },
        couponCode: couponCode || undefined,
        paymentMethod: selectedMethod,
        ...(!token && turnstileToken ? { turnstileToken } : {}),
      };

      let createdOrder: any = null;
      try {
        // A coupon can stop applying between the bag and checkout (used up, expired, first-order only)
        if (couponCode) {
          try {
            await couponService.validate(couponCode, getSubtotal(), token, formData.email.trim());
          } catch (couponErr: any) {
            if (isBackendUnreachable(couponErr)) throw couponErr;
            removeCoupon();
            throw new Error(`${couponErr.message} The coupon was removed from your bag; review the total and place the order again.`);
          }
        }
        createdOrder = await orderService.createOrder(orderPayload, auth);
        if (createdOrder.accessToken) {
          auth = { orderToken: createdOrder.accessToken };
          rememberGuestOrder(createdOrder._id, createdOrder.accessToken);
        }
      } catch (err: any) {
        // Offline simulation exists strictly for local development
        const allowSimulated = import.meta.env.DEV;
        if (!isBackendUnreachable(err) || !allowSimulated) throw err;

        console.warn('[Checkout] Backend offline, simulating order:', err.message);
        createdOrder = {
          _id: `ord_${Date.now()}`,
          orderNumber: `FTZ-AGR-${Math.floor(100000 + Math.random() * 900000)}`,
          total,
          simulated: true,
        };
      }

      if (selectedMethod === 'cod') {
        const assignedTracking =
          createdOrder.trackingNumber ||
          `DLV-AGR-${Math.floor(10000000 + Math.random() * 90000000)}IN`;

        setCompletedOrderData({
          orderNumber: createdOrder.orderNumber,
          trackingNumber: assignedTracking,
          total: createdOrder.total || total,
          paymentMethod: 'cod',
          isGuest: !!(auth && typeof auth === 'object' && auth.orderToken),
          orderLink: createdOrder.simulated
            ? null
            : auth && typeof auth === 'object' && auth.orderToken
              ? `/order/${createdOrder._id}#t=${auth.orderToken}`
              : `/account/orders/${createdOrder._id}`,
          email: formData.email.trim(),
        });

        trackPurchase({
          orderNumber: createdOrder.orderNumber,
          total: createdOrder.total || total,
          items: (createdOrder.items || items).map((i: any) => ({
            id: i.id || i.product || i.sku,
            sku: i.sku,
            name: i.name || i.productName,
            unitPrice: i.unitPrice || i.price,
            quantity: i.quantity,
          })),
        });

        clearCart();
        return;
      }

      // 2. Initiate Razorpay Gateway Order
      let gatewayOrder: any = null;
      if (createdOrder.simulated) {
        gatewayOrder = {
          gatewayOrderId: `order_${Date.now()}`,
          keyId: 'rzp_test_placeholder_key_id',
        };
      } else {
        try {
          gatewayOrder = await orderService.createPaymentOrder(createdOrder._id, auth);
        } catch (err) {
          // The order exists and holds stock; release it before reporting the failure
          await orderService
            .cancelOrder(createdOrder._id, 'Payment could not be initiated', auth)
            .catch(() => {});
          throw err;
        }
      }

      const pending = { createdOrder, gatewayOrder, auth };

      if (!createdOrder.simulated && gatewayOrder.demoMode === false) {
        // Live Razorpay credentials: hand over to the real hosted checkout
        await openRazorpayCheckout(pending);
      } else {
        // Demo mode: open the sandbox sheet for patron confirmation
        setPendingPayment(pending);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Payment initiation failed. Please check your bag and try again.');
      if (!token && turnstileSiteKey) {
        setTurnstileResetSignal((c) => c + 1);
      }
    } finally {
      setIsProcessing(false);
    }
  };

  // Real Razorpay hosted checkout (used only when the server runs on live/test keys)
  const openRazorpayCheckout = async (pending: PendingPayment) => {
    const { createdOrder, gatewayOrder, auth } = pending;

    const releaseOrder = (reason: string) =>
      orderService.cancelOrder(createdOrder._id, reason, auth).catch(() => {});

    try {
      await loadRazorpayScript();
    } catch (err) {
      await releaseOrder('Payment gateway failed to load');
      throw err;
    }

    // Guards against releasing the order if the window closes after a successful payment
    let paymentCompleted = false;

    const checkout = new (window as any).Razorpay({
      key: gatewayOrder.keyId,
      amount: gatewayOrder.amountInPaise,
      currency: gatewayOrder.currency || 'INR',
      name: 'Footzi',
      description: `Order ${createdOrder.orderNumber}`,
      order_id: gatewayOrder.gatewayOrderId,
      prefill: {
        name: orderCustomerName(),
        email: formData.email,
        contact: formData.phone,
      },
      theme: { color: '#121212' },
      handler: (response: { razorpay_payment_id: string; razorpay_signature: string }) => {
        paymentCompleted = true;
        finalizePayment(pending, response.razorpay_payment_id, response.razorpay_signature);
      },
      modal: {
        ondismiss: () => {
          if (paymentCompleted) return;
          releaseOrder('Customer closed the payment window');
          setErrorMessage('Payment was cancelled. Reserved inventory has been released.');
        },
      },
    });
    checkout.open();
  };

  // Confirm Payment in Test Modal
  const handleConfirmTestPayment = async () => {
    if (!pendingPayment) return;
    await finalizePayment(pendingPayment, `pay_test_${Date.now()}`, 'mock_valid_signature_test_mode');
  };

  // Ask the server to verify the payment; only its answer confirms the order
  const finalizePayment = async (
    pending: PendingPayment,
    razorpayPaymentId: string,
    razorpaySignature: string
  ) => {
    setIsVerifyingPayment(true);
    setErrorMessage(null);

    const { createdOrder, gatewayOrder, auth } = pending;

    try {
      // Only an order that was simulated offline skips server verification.
      // A real order is confirmed solely by the server's answer.
      const verifyResult: any = createdOrder.simulated
        ? { verified: true }
        : await orderService.verifyPayment(
            {
              orderId: createdOrder._id,
              razorpayOrderId: gatewayOrder.gatewayOrderId,
              razorpayPaymentId,
              razorpaySignature,
            },
            auth
          );

      const assignedTracking =
        verifyResult?.supplierOrder?.trackingNumber ||
        `DLV-AGR-${Math.floor(10000000 + Math.random() * 90000000)}IN`;

      setCompletedOrderData({
        orderNumber: createdOrder.orderNumber,
        trackingNumber: assignedTracking,
        total: createdOrder.total || total,
        paymentMethod: 'razorpay',
        isGuest: !!(auth && typeof auth === 'object' && auth.orderToken),
        orderLink: createdOrder.simulated
          ? null
          : auth && typeof auth === 'object' && auth.orderToken
            ? `/order/${createdOrder._id}#t=${auth.orderToken}`
            : `/account/orders/${createdOrder._id}`,
        email: formData.email.trim(),
      });

      trackPurchase({
        orderNumber: createdOrder.orderNumber,
        total: createdOrder.total || total,
        items: (createdOrder.items || items).map((i: any) => ({
          id: i.id || i.product || i.sku,
          sku: i.sku,
          name: i.name || i.productName,
          unitPrice: i.unitPrice || i.price,
          quantity: i.quantity,
        })),
      });

      setVerificationFailure(null);
      setPendingPayment(null);
      clearCart();
    } catch (err: any) {
      // Close the payment modal, keep the order & payment references so a debited buyer can retry verification safely
      const orderLink = createdOrder.simulated
        ? null
        : auth && typeof auth === 'object' && auth.orderToken
          ? `/order/${createdOrder._id}#t=${auth.orderToken}`
          : `/account/orders/${createdOrder._id}`;
      setPendingPayment(null);
      setVerificationFailure({
        pending,
        razorpayPaymentId,
        razorpaySignature,
        message: err.message || 'We could not verify your payment right now.',
        orderLink,
      });
      setErrorMessage(
        `${err.message || 'Payment verification failed.'} If your account was debited, do NOT pay again—use Retry Verification below.`
      );
    } finally {
      setIsVerifyingPayment(false);
    }
  };

  // Cancel Payment & Release Reserved Stock
  const handleCancelPayment = async () => {
    if (!pendingPayment) return;
    const { createdOrder, auth } = pendingPayment;

    try {
      if (!createdOrder.simulated) {
        await orderService.cancelOrder(createdOrder._id, 'Customer aborted payment sheet', auth);
      }
    } catch {
      // Ignored
    } finally {
      setPendingPayment(null);
      setErrorMessage('Payment was cancelled. Reserved inventory has been released.');
    }
  };

  const paymentDialogRef = useDialogA11y<HTMLDivElement>(Boolean(pendingPayment), () => {
    if (!isVerifyingPayment) void handleCancelPayment();
  });

  if (completedOrderData) {
    return (
      <div className="py-16 md:py-24 bg-ivory-100 min-h-[80vh] flex items-center justify-center">
        <div className="max-w-xl w-full mx-auto text-center px-4 space-y-6 bg-white p-8 sm:p-12 rounded-xs border border-ivory-200 shadow-elevated">
          
          <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto shadow-sm">
            <CheckCircle2 className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <span className="text-[10px] uppercase tracking-ultra text-sand-600 font-semibold block">
              {completedOrderData.paymentMethod === 'cod'
                ? 'Cash on Delivery • Atelier Crafting Initiated'
                : 'Payment Confirmed • Atelier Crafting Initiated'}
            </span>
            <h1 className="font-serif text-3xl sm:text-4xl font-medium text-charcoal-950">
              Your Footzi Silhouette is Confirmed
            </h1>
            <p className="text-xs text-charcoal-500">
              Order Reference:{' '}
              <strong className="text-charcoal-900 font-mono text-sm">
                {completedOrderData.orderNumber}
              </strong>
            </p>
            {completedOrderData.paymentMethod === 'cod' && (
              <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xs px-3 py-2 inline-block mt-1">
                Pay <strong>{formatINR(completedOrderData.total)}</strong> via cash or UPI QR when Delhivery delivers your pair.
              </p>
            )}
          </div>

          {/* Atelier Direct Fulfillment Card */}
          <div className="bg-ivory-50 p-6 rounded-xs border border-ivory-300 text-left space-y-3">
            <div className="flex items-center justify-between border-b border-ivory-200 pb-2">
              <span className="text-[10px] uppercase tracking-wider font-bold text-sand-700 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-sand-500" /> Agra Atelier Direct Dispatch
              </span>
              <span className="text-[11px] font-mono font-semibold text-charcoal-800">
                {completedOrderData.trackingNumber}
              </span>
            </div>

            <div className="space-y-2 text-xs text-charcoal-600">
              <div className="flex items-start gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-600 mt-1.5 shrink-0" />
                <p>
                  <strong>Agra Artisan Guild:</strong> Build order accepted. Master shoemakers allocated certified full-grain leather hides.
                </p>
              </div>
              <div className="flex items-start gap-2">
                <span className="w-2 h-2 rounded-full bg-sand-500 mt-1.5 shrink-0" />
                <p>
                  <strong>Logistics Gateway:</strong> Dispatched via <strong>Delhivery Express</strong> from Taj Crafts Enclave, Agra.
                </p>
              </div>
              <div className="flex items-start gap-2">
                <span className="w-2 h-2 rounded-full bg-charcoal-300 mt-1.5 shrink-0" />
                <p className="text-charcoal-400">
                  <strong>Doorstep Delivery:</strong> Estimated within 2–4 business days to {formData.city}.
                </p>
              </div>
            </div>
          </div>

          {completedOrderData.isGuest && (
            <p className="text-xs text-charcoal-600 leading-relaxed bg-ivory-50 border border-ivory-300 rounded-xs p-4 text-left">
              We've emailed your confirmation to <strong>{completedOrderData.email}</strong>, with a private link to track this
              order. Keep that email: it is how you come back to your order. To request an exchange or return later,{' '}
              <Link to="/register" className="font-semibold text-charcoal-900 underline">create an account</Link> and add this
              order to it.
            </p>
          )}

          <div className="pt-2 flex flex-col sm:flex-row gap-3">
            <Link to={completedOrderData.orderLink || '/account'} className="flex-1">
              <Button variant="primary" size="md" className="w-full">
                Track your order
              </Button>
            </Link>
            <Link to="/shop" className="flex-1">
              <Button variant="outline" size="md" className="w-full">
                Continue Shopping
              </Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="py-20 text-center bg-ivory-100 min-h-[70vh] flex items-center justify-center">
        <div>
          <h2 className="font-serif text-2xl font-medium text-charcoal-900">Your bag is empty</h2>
          <p className="text-xs text-charcoal-500 mt-1 mb-4">Add a handcrafted silhouette before checking out.</p>
          <Link to="/shop">
            <Button variant="primary" size="md">Browse Footwear</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="py-10 md:py-16 bg-ivory-100 min-h-[85vh]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Title */}
        <div className="mb-8 text-center sm:text-left">
          <span className="text-[11px] uppercase tracking-widest text-sand-600 font-semibold block mb-1">
            Secure Payment Gateway
          </span>
          <h1 className="font-serif text-3xl sm:text-4xl font-medium text-charcoal-950">
            Express Checkout
          </h1>
          <p className="text-xs text-charcoal-500 mt-1">
            Complimentary express shipping on qualifying orders • Easy doorstep exchanges across India.
          </p>
        </div>

        {/* Guests can check out without an account */}
        {!user && (
          <div className="mb-8 p-4 bg-sand-50/90 border border-sand-300 rounded-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
            <div>
              <p className="text-xs font-semibold text-charcoal-900">You're checking out as a guest</p>
              <p className="text-[11px] text-charcoal-600">
                No account needed. We'll email your confirmation and a private link to track the order.
              </p>
            </div>
            <Link
              to="/login"
              state={{ from: { pathname: '/checkout' } }}
              className="text-xs font-semibold text-charcoal-900 underline whitespace-nowrap self-start sm:self-center py-2"
            >
              Have an account? Sign in
            </Link>
          </div>
        )}

        {verificationFailure && (
          <div
            role="alert"
            className="mb-6 p-4 sm:p-5 bg-amber-50 border border-amber-300 text-amber-950 text-xs rounded-xs space-y-2.5"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">Payment confirmation needs another check</p>
                <p className="leading-relaxed">
                  {verificationFailure.message} If money was deducted from your bank/UPI/card,{' '}
                  <strong>please do not pay again</strong>.
                </p>
                <p className="font-mono text-[11px] text-amber-900">
                  Order: {verificationFailure.pending.createdOrder.orderNumber} · Payment ID:{' '}
                  {verificationFailure.razorpayPaymentId}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 pl-6">
              <Button
                type="button"
                variant="primary"
                size="sm"
                isLoading={isVerifyingPayment}
                onClick={() =>
                  finalizePayment(
                    verificationFailure.pending,
                    verificationFailure.razorpayPaymentId,
                    verificationFailure.razorpaySignature
                  )
                }
              >
                Retry Verification
              </Button>
              {verificationFailure.orderLink && (
                <Link
                  to={verificationFailure.orderLink}
                  className="text-xs font-semibold underline text-amber-900 hover:text-charcoal-950"
                >
                  Open order status
                </Link>
              )}
            </div>
          </div>
        )}

        {errorMessage && !verificationFailure && (
          <div role="alert" className="mb-6 p-4 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handlePlaceOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          
          {/* Left Form: Delivery & Contact */}
          <div className="lg:col-span-7 space-y-8">
            {/* Customer Details */}
            <div className="bg-white p-6 sm:p-8 rounded-xs border border-ivory-200 shadow-sm space-y-4">
              <h2 className="font-serif text-base font-semibold uppercase tracking-wider text-charcoal-900 border-b border-ivory-200 pb-3 flex items-center gap-2">
                <Truck className="w-4 h-4 text-sand-600" />
                1. Delivery Destination (India)
              </h2>

              {user?.addresses && user.addresses.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-charcoal-500 block">
                    Saved Patron Addresses
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {user.addresses.map((addr, idx) => {
                      const isSelected =
                        formData.address === addr.addressLine && formData.pincode === addr.pincode;
                      return (
                        <button
                          key={addr._id || idx}
                          type="button"
                          onClick={() => {
                            pincodeLookupVersion.current += 1;
                            addressEditVersion.current += 1;
                            setFormData((prev) => ({
                              ...prev,
                              firstName: addr.name.split(' ')[0],
                              lastName: addr.name.split(' ').slice(1).join(' ') || prev.lastName,
                              phone: addr.phone,
                              address: addr.addressLine,
                              city: addr.city,
                              state: normalizeIndianState(addr.state),
                              pincode: addr.pincode,
                            }))
                          }}
                          className={`px-3 py-1.5 text-[11px] border rounded-xs text-left transition-all ${
                            isSelected
                              ? 'border-charcoal-900 bg-sand-50 text-charcoal-950 font-semibold'
                              : 'border-ivory-300 bg-ivory-50 text-charcoal-700 hover:border-charcoal-500'
                          }`}
                        >
                          {addr.city} ({addr.pincode}) {addr.isDefault ? '• Default' : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="checkout-firstName" className="block text-[11px] uppercase tracking-wider font-semibold text-charcoal-700 mb-1">
                    First Name
                  </label>
                  <input id="checkout-firstName"
                    type="text"
                    required
                    name="firstName"
                    value={formData.firstName}
                    onChange={handleChange}
                    className="w-full bg-ivory-50 border border-ivory-300 px-3 py-2 text-xs text-charcoal-900 rounded-xs focus:outline-none focus:border-charcoal-900"
                  />
                </div>
                <div>
                  <label htmlFor="checkout-lastName" className="block text-[11px] uppercase tracking-wider font-semibold text-charcoal-700 mb-1">
                    Last Name
                  </label>
                  <input id="checkout-lastName"
                    type="text"
                    required
                    name="lastName"
                    value={formData.lastName}
                    onChange={handleChange}
                    className="w-full bg-ivory-50 border border-ivory-300 px-3 py-2 text-xs text-charcoal-900 rounded-xs focus:outline-none focus:border-charcoal-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="checkout-email" className="block text-[11px] uppercase tracking-wider font-semibold text-charcoal-700 mb-1">
                    Email Address
                  </label>
                  <input id="checkout-email"
                    type="email"
                    required
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    className="w-full bg-ivory-50 border border-ivory-300 px-3 py-2 text-xs text-charcoal-900 rounded-xs focus:outline-none focus:border-charcoal-900"
                  />
                </div>
                <div>
                  <label htmlFor="checkout-phone" className="block text-[11px] uppercase tracking-wider font-semibold text-charcoal-700 mb-1">
                    Mobile Number (for SMS & WhatsApp Dispatch Alerts)
                  </label>
                  <div className="relative flex items-center">
                    <span className="absolute left-3 text-xs font-semibold text-charcoal-500 border-r border-ivory-300 pr-2 select-none">
                      +91
                    </span>
                    <input id="checkout-phone"
                      type="tel"
                      required
                      name="phone"
                      placeholder="9876543210"
                      maxLength={10}
                      value={formData.phone}
                      onChange={handleChange}
                      className="w-full bg-ivory-50 border border-ivory-300 py-2 pl-14 pr-3 text-xs text-charcoal-900 rounded-xs focus:outline-none focus:border-charcoal-900 font-mono tracking-wider"
                    />
                  </div>
                  {formData.phone && formData.phone.length > 0 && formData.phone.length < 10 && (
                    <span className="text-[10px] text-amber-700 mt-1 block">
                      Enter 10-digit Indian mobile number ({formData.phone.length}/10 digits)
                    </span>
                  )}
                  {formData.phone && formData.phone.length === 10 && !/^[6-9]/.test(formData.phone) && (
                    <span className="text-[10px] text-red-600 mt-1 block">
                      Indian numbers must begin with 6, 7, 8, or 9
                    </span>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="checkout-address" className="block text-[11px] uppercase tracking-wider font-semibold text-charcoal-700 mb-1">
                  Street Address & Apartment
                </label>
                <input id="checkout-address"
                  type="text"
                  required
                  name="address"
                  value={formData.address}
                  onChange={handleChange}
                  className="w-full bg-ivory-50 border border-ivory-300 px-3 py-2 text-xs text-charcoal-900 rounded-xs focus:outline-none focus:border-charcoal-900"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="checkout-city" className="block text-[11px] uppercase tracking-wider font-semibold text-charcoal-700 mb-1">
                    City / District
                  </label>
                  <input
                    id="checkout-city"
                    type="text"
                    required
                    name="city"
                    list="checkout-city-list"
                    placeholder="e.g. Agra"
                    value={formData.city}
                    onChange={handleChange}
                    className="w-full bg-ivory-50 border border-ivory-300 px-3 py-2 text-xs text-charcoal-900 rounded-xs focus:outline-none focus:border-charcoal-900"
                  />
                  <datalist id="checkout-city-list">
                    {getCitiesForState(formData.state).map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                  <span className="text-[9px] text-charcoal-400 block mt-0.5">Suggestions update when you select a state; you can type your locality</span>
                </div>
                <div>
                  <label htmlFor="checkout-state" className="block text-[11px] uppercase tracking-wider font-semibold text-charcoal-700 mb-1">
                    State
                  </label>
                  <select
                    id="checkout-state"
                    required
                    name="state"
                    value={formData.state}
                    onChange={handleChange}
                    className="w-full bg-ivory-50 border border-ivory-300 px-3 py-2 text-xs text-charcoal-900 rounded-xs focus:outline-none focus:border-charcoal-900"
                  >
                    <option value="">Select State / UT</option>
                    {INDIAN_STATES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                  <span className="text-[9px] text-charcoal-400 block mt-0.5">Select a state to see city and district suggestions</span>
                </div>
                <div>
                  <label htmlFor="checkout-pincode" className="block text-[11px] uppercase tracking-wider font-semibold text-charcoal-700 mb-1">
                    PIN Code
                  </label>
                  <input
                    id="checkout-pincode"
                    type="text"
                    required
                    maxLength={6}
                    name="pincode"
                    placeholder="e.g. 282001"
                    value={formData.pincode}
                    onChange={handleChange}
                    className="w-full bg-ivory-50 border border-ivory-300 px-3 py-2 text-xs text-charcoal-900 rounded-xs focus:outline-none focus:border-charcoal-900"
                  />
                  <span className="text-[9px] text-charcoal-400 block mt-0.5">Fills city / district and state from the PIN; review if needed</span>
                </div>
              </div>
            </div>

            {/* Payment Method Selector */}
            <div className="bg-white p-6 sm:p-8 rounded-xs border border-ivory-200 shadow-sm space-y-4">
              <h2 className="font-serif text-base font-semibold uppercase tracking-wider text-charcoal-900 border-b border-ivory-200 pb-3 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-sand-600" />
                  <span>2. Payment Method</span>
                </div>
                <span className="text-[10px] text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-xs font-sans font-medium flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-emerald-700" />
                  {codEnabled ? 'COD & 100% Encrypted Pay' : 'Prepaid Only • 100% Encrypted'}
                </span>
              </h2>

              <div className="space-y-3">
                <label
                  htmlFor="razorpay"
                  className={`p-4 rounded-xs border flex items-start gap-3 cursor-pointer transition-colors ${
                    formData.paymentMethod === 'razorpay'
                      ? 'bg-ivory-50 border-charcoal-900 shadow-xs'
                      : 'bg-white border-ivory-300 hover:border-charcoal-400'
                  }`}
                >
                  <input
                    type="radio"
                    id="razorpay"
                    name="paymentMethod"
                    value="razorpay"
                    checked={formData.paymentMethod === 'razorpay'}
                    onChange={handleChange}
                    className="mt-1 accent-charcoal-900"
                  />
                  <div className="flex-1">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-charcoal-900">
                        Razorpay Gateway (UPI, Google Pay, PhonePe, Cards, NetBanking, RuPay)
                      </span>
                      <span className="text-[10px] uppercase tracking-wider font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-xs">
                        Instant Confirmation
                      </span>
                    </div>
                    <p className="text-[11px] text-charcoal-500 mt-1 leading-relaxed">
                      Zero card details captured or stored on our servers. Processed through a PCI-DSS Level 1 certified TLS vault with RBI two-factor verification.
                    </p>
                  </div>
                </label>

                <label
                  htmlFor="cod"
                  aria-disabled={!codEnabled}
                  className={`p-4 rounded-xs border flex items-start gap-3 transition-colors ${
                    !codEnabled
                      ? 'bg-ivory-100/70 border-ivory-200 opacity-75 cursor-not-allowed'
                      : formData.paymentMethod === 'cod'
                        ? 'bg-ivory-50 border-charcoal-900 shadow-xs cursor-pointer'
                        : 'bg-white border-ivory-300 hover:border-charcoal-400 cursor-pointer'
                  }`}
                >
                  <input
                    type="radio"
                    id="cod"
                    name="paymentMethod"
                    value="cod"
                    disabled={!codEnabled}
                    checked={codEnabled && formData.paymentMethod === 'cod'}
                    onChange={handleChange}
                    className="mt-1 accent-charcoal-900 disabled:cursor-not-allowed"
                  />
                  <div className="flex-1">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-charcoal-900 flex items-center gap-1.5">
                        <Banknote className="w-3.5 h-3.5 text-sand-700" />
                        Cash on Delivery (COD)
                      </span>
                      {codEnabled ? (
                        <span className="text-[10px] uppercase tracking-wider font-semibold text-sand-800 bg-sand-50 border border-sand-200 px-1.5 py-0.5 rounded-xs">
                          Pay at Doorstep
                        </span>
                      ) : (
                        <span className="text-[10px] uppercase tracking-wider font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-xs">
                          Currently Unavailable
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-charcoal-500 mt-1 leading-relaxed">
                      {codEnabled
                        ? 'Pay in cash or via Delhivery UPI QR when your handcrafted pair arrives at your doorstep. No advance payment needed.'
                        : 'Cash on Delivery is paused due to high demand. Complete your order seamlessly via UPI, Cards, or NetBanking above.'}
                    </p>
                  </div>
                </label>
              </div>
            </div>
          </div>

          {/* Right Summary Column */}
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white p-6 sm:p-8 rounded-xs border border-ivory-200 shadow-sm space-y-5">
              <h2 className="font-serif text-base font-semibold uppercase tracking-wider text-charcoal-900 border-b border-ivory-200 pb-3">
                Order Items ({items.length})
              </h2>

              <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                {items.map((item) => (
                  <div key={item.id} className="flex gap-3 text-xs">
                    <img decoding="async" loading="lazy"
                      src={item.image}
                      alt={item.productName}
                      className="w-12 h-14 object-cover rounded-xs bg-ivory-200"
                    />
                    <div className="flex-1">
                      <p className="font-medium text-charcoal-900 line-clamp-1">{item.productName}</p>
                      <p className="text-charcoal-500 text-[11px]">
                        {item.size} • {item.color} • Qty {item.quantity}
                      </p>
                      <p className="font-semibold text-charcoal-900 text-xs mt-0.5">
                        {formatINR(item.price * item.quantity)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Price Breakdown */}
              <div className="pt-4 border-t border-ivory-200 space-y-2 text-xs text-charcoal-600">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span className="font-medium text-charcoal-900">{formatINR(subtotal)}</span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Privilege Coupon Discount</span>
                    <span>-{formatINR(discount)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Pan-India Delivery</span>
                  <span className="font-medium text-charcoal-900">
                    {shipping === 0 ? <span className="text-emerald-700 font-semibold">FREE</span> : formatINR(shipping)}
                  </span>
                </div>
                <div className="pt-3 border-t border-ivory-200 flex justify-between text-base font-bold text-charcoal-950">
                  <span>Total Payable</span>
                  <span className="text-xl text-charcoal-950">{formatINR(total)}</span>
                </div>
              </div>

              {/* Optional Guest Turnstile Verification */}
              {!token && (
                <TurnstileWidget
                  onTokenChange={setTurnstileToken}
                  resetSignal={turnstileResetSignal}
                  className="pt-1 flex justify-center"
                />
              )}

              {/* Submit Button */}
              <Button
                type="submit"
                variant="primary"
                size="lg"
                isLoading={isProcessing}
                className="w-full flex items-center justify-center gap-2 tracking-widest text-xs"
              >
                {codEnabled && formData.paymentMethod === 'cod'
                  ? `Place COD Order · ${formatINR(total)}`
                  : `Pay ${formatINR(total)} via Razorpay`}{' '}
                <ArrowRight className="w-4 h-4" />
              </Button>

              <div className="flex items-center justify-center gap-1.5 text-[10px] text-charcoal-500 pt-1">
                <Lock className="w-3.5 h-3.5 text-sand-500" />
                <span>
                  {codEnabled && formData.paymentMethod === 'cod'
                    ? `Pay at doorstep via Cash or UPI • ${returnWindowDays}-day size exchange`
                    : '256-Bit SSL Encrypted • Secured by Razorpay'}
                </span>
              </div>
            </div>
          </div>

        </form>

        {/* Interactive Razorpay Payment Modal */}
        {pendingPayment && (
          <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4 bg-charcoal-950/70 backdrop-blur-sm animate-fade-in">
            <div
              ref={paymentDialogRef}
              tabIndex={-1}
              role="dialog"
              aria-modal="true"
              aria-label="Razorpay Demo Checkout"
              className="relative bg-white max-w-md w-full rounded-xs shadow-2xl border border-ivory-300 overflow-hidden z-10 p-6 sm:p-8 space-y-6"
            >
              <div className="flex items-center justify-between border-b border-ivory-200 pb-3">
                <div className="flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-sand-600" />
                  <h3 className="font-serif text-lg font-semibold text-charcoal-950">
                    Razorpay Checkout
                  </h3>
                </div>
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 bg-sand-100 text-sand-800 rounded-xs border border-sand-300">
                  Demo Gateway
                </span>
              </div>

              <div className="space-y-3 bg-ivory-100/70 p-4 rounded-xs border border-ivory-200 text-xs">
                <div className="flex justify-between text-charcoal-600">
                  <span>Gateway Order:</span>
                  <span className="font-mono font-medium text-charcoal-900">{pendingPayment.gatewayOrder.gatewayOrderId}</span>
                </div>
                <div className="flex justify-between text-charcoal-600">
                  <span>Footzi Order Ref:</span>
                  <span className="font-mono font-semibold text-charcoal-900">{pendingPayment.createdOrder.orderNumber}</span>
                </div>
                <div className="flex justify-between text-charcoal-600">
                  <span>Recipient:</span>
                  <span className="text-charcoal-900">{formData.firstName} {formData.lastName} ({formData.city})</span>
                </div>
                <div className="pt-2 border-t border-ivory-300 flex justify-between text-sm font-bold text-charcoal-950">
                  <span>Total Amount:</span>
                  <span className="text-lg text-charcoal-950">{formatINR(pendingPayment.createdOrder.total || total)}</span>
                </div>
              </div>

              <div className="text-[11px] text-charcoal-500 space-y-1.5">
                <div className="flex items-center gap-1.5 text-charcoal-700 font-medium">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>256-Bit TLS Encrypted Transaction</span>
                </div>
                <p className="leading-relaxed">
                  Confirming authorizes your order, reserves your selected pair from Agra workshop stock, and generates your Delhivery Express AWB tracking number.
                </p>
              </div>

              <div className="space-y-2.5 pt-2">
                <Button
                  variant="primary"
                  size="md"
                  isLoading={isVerifyingPayment}
                  onClick={handleConfirmTestPayment}
                  className="w-full text-xs tracking-wider uppercase font-semibold"
                >
                  Confirm & Authorize Payment
                </Button>
                <Button
                  variant="outline"
                  size="md"
                  disabled={isVerifyingPayment}
                  onClick={handleCancelPayment}
                  className="w-full text-xs text-charcoal-600 hover:text-red-700"
                >
                  Cancel Transaction & Release Stock
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
