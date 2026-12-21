import { getCorsOrigins } from '../config/env.js';
import { orderAccessToken } from './orderAccess.js';
import { withRetry } from '../utils/retry.js';

/**
 * Transactional email through an HTTP API (Brevo or Resend). Render's free tier blocks
 * SMTP ports, so an HTTP provider is the one that works there. With no API key the
 * message is only logged, so local development and demos never need email.
 * Sending never throws: a mail problem must not fail an order or a password reset.
 */

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

const isTest = (): boolean => process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);

/** Messages "sent" during tests, so a test can read the reset link a user would have been emailed. */
export const testOutbox: OutgoingEmail[] = [];

const esc = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/**
 * Where a customer opens their order. A signed-in customer's order lives in their account; a guest's opens by
 * a link whose secret sits after the # so it is never sent to the server or written to its logs.
 */
export const orderUrl = (order: any): string =>
  order.isGuest
    ? `${appUrlSafe()}/order/${order._id}#t=${orderAccessToken(order._id)}`
    : `${appUrlSafe()}/account/orders/${order._id}`;

const inr = (n: number): string => `₹${Math.round(n).toLocaleString('en-IN')}`;

/** Public base URL used in email links. */
function appUrlSafe(): string {
  return appUrl();
}
export const appUrl = (): string =>
  (process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || getCorsOrigins()[0] || 'http://localhost:5173').replace(/\/$/, '');

export const supportEmail = (): string => process.env.SUPPORT_EMAIL || 'customer@support.footzi.in';

const layout = (title: string, bodyHtml: string): string => {
  const origin = appUrlSafe();
  return `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px 12px;background:#ECEEEB;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111311;-webkit-font-smoothing:antialiased">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#ECEEEB">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:580px;background:#FFFFFF;border:1px solid #DFE3DC;border-radius:24px;overflow:hidden">
          <tr>
            <td style="padding:26px 28px 18px;border-bottom:1px solid #E5E8E3;background:#F7F9F6">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td valign="middle">
                    <a href="${esc(origin)}" style="text-decoration:none;color:#111311;display:inline-flex;align-items:center">
                      <img src="${esc(origin)}/logo.png" alt="Footzi" width="28" height="28" style="display:inline-block;vertical-align:middle;border-radius:8px;margin-right:10px;border:0" />
                      <span style="font-size:15px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:#111311;vertical-align:middle">Footzi</span>
                    </a>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;background:#EAF2EC;color:#2F6242;border:1px solid #C8DEC9;border-radius:9999px;padding:4px 11px;font-size:10px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase">Agra Atelier</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 28px 24px;font-size:15px;line-height:1.65;color:#2C302C">
              <h1 style="font-size:24px;line-height:1.25;font-weight:700;letter-spacing:-0.02em;color:#111311;margin:0 0 16px">${esc(title)}</h1>
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px 24px;border-top:1px solid #E5E8E3;background:#F7F9F6;font-size:12px;line-height:1.5;color:#5B605B">
              <div style="margin-bottom:4px"><strong style="color:#111311">Footzi Atelier, Agra</strong> · Handcrafted Modern Footwear</div>
              <div>Need help? Write to <a href="mailto:${esc(supportEmail())}" style="color:#3B664A;font-weight:600;text-decoration:none">${esc(supportEmail())}</a>. If you didn't expect this email you can safely ignore it.</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
};

const button = (href: string, label: string): string =>
  `<p style="margin:24px 0"><a href="${esc(href)}" style="display:inline-block;background:#111311;color:#FFFFFF;text-decoration:none;padding:13px 26px;border-radius:9999px;font-size:12px;font-weight:600;letter-spacing:1.5px;text-transform:uppercase">${esc(label)}</a></p>`;

/** Splits "Footzi <orders@example.com>" into its name and address; a bare address has no name. */
export const parseSender = (from: string): { name?: string; email: string } => {
  const match = from.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  return match ? { name: match[1].trim() || undefined, email: match[2].trim() } : { email: from.trim() };
};

type Provider = 'brevo' | 'resend' | 'none';

const FREE_WEBMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.co.in',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
  'proton.me',
  'protonmail.com',
]);

export interface EmailDeliveryError {
  at: string;
  provider: Provider;
  status?: number;
  message: string;
}

export interface EmailDeliveryStatus {
  provider: Provider;
  configured: boolean;
  ready: boolean;
  sandboxOnly: boolean;
  senderEmail: string | null;
  senderDomain: string | null;
  issues: string[];
  lastError: EmailDeliveryError | null;
}

export interface DeliverResult {
  ok: boolean;
  provider: Provider;
  status?: number;
  error?: string;
}

let lastDeliveryError: EmailDeliveryError | null = null;

export const clearLastEmailError = (): void => {
  lastDeliveryError = null;
};

/** Brevo wins when both keys are set; with neither, emails are only logged. */
export const activeProvider = (): Provider =>
  process.env.BREVO_API_KEY?.trim() ? 'brevo' : process.env.RESEND_API_KEY?.trim() ? 'resend' : 'none';

/** Inspects active email credentials and sender domain readiness without making network calls. */
export const getEmailDeliveryStatus = (): EmailDeliveryStatus => {
  const provider = activeProvider();
  const rawFrom = process.env.EMAIL_FROM?.trim();
  const parsedFrom = rawFrom ? parseSender(rawFrom) : null;
  const senderEmail = parsedFrom?.email || (provider === 'resend' ? 'onboarding@resend.dev' : null);
  const senderDomain = senderEmail && senderEmail.includes('@') ? senderEmail.split('@')[1].toLowerCase() : null;
  const issues: string[] = [];
  let sandboxOnly = false;

  if (provider === 'none') {
    issues.push('Neither BREVO_API_KEY nor RESEND_API_KEY is configured; outbound customer emails will not be sent.');
  } else if (provider === 'brevo') {
    if (!rawFrom) {
      issues.push('EMAIL_FROM is not set. Brevo requires a sender address verified in your Brevo account.');
    }
  } else if (provider === 'resend') {
    if (!rawFrom || senderDomain === 'resend.dev') {
      sandboxOnly = true;
      issues.push(
        'Resend is using the onboarding@resend.dev sandbox sender, which can only deliver to your own Resend account email until EMAIL_FROM uses a verified custom domain.'
      );
    } else if (senderDomain && FREE_WEBMAIL_DOMAINS.has(senderDomain)) {
      issues.push(
        `EMAIL_FROM (${senderEmail}) uses a free webmail domain. Verify a custom domain in Resend so DKIM/SPF checks pass.`
      );
    }
  }

  return {
    provider,
    configured: provider !== 'none',
    ready: provider !== 'none' && issues.length === 0,
    sandboxOnly,
    senderEmail,
    senderDomain,
    issues,
    lastError: lastDeliveryError,
  };
};

/** Hands one message to the configured provider with exponential backoff retries. Never throws. */
export const deliverWithDiagnostics = async (message: OutgoingEmail): Promise<DeliverResult> => {
  const provider = activeProvider();
  const rawFrom = process.env.EMAIL_FROM?.trim();

  if (provider === 'none') {
    if (process.env.NODE_ENV === 'production') {
      // Never write reset links, guest order tokens, or recipient addresses to production logs
      console.warn(`[Footzi Email] Delivery skipped (no BREVO_API_KEY or RESEND_API_KEY configured) for "${message.subject}"`);
    } else {
      console.log(`[Footzi Email] (no BREVO_API_KEY or RESEND_API_KEY, not sent) To: ${message.to} | ${message.subject}\n${message.text}`);
    }
    return {
      ok: false,
      provider,
      error: 'No email provider key (BREVO_API_KEY or RESEND_API_KEY) is configured.',
    };
  }

  if (provider === 'brevo' && !rawFrom) {
    const errMsg = '[Footzi Email] EMAIL_FROM is not set. With Brevo it must be a sender you verified there, e.g. Footzi <customer@support.footzi.in>.';
    console.error(errMsg);
    lastDeliveryError = { at: new Date().toISOString(), provider, message: errMsg };
    return { ok: false, provider, error: errMsg };
  }

  try {
    let rejectedStatus: number | undefined;
    let rejectedText: string | undefined;

    const ok = await withRetry(
      async () => {
        let res: Response;
        if (provider === 'brevo') {
          res = await fetch('https://api.brevo.com/v3/smtp/email', {
            method: 'POST',
            headers: { 'api-key': process.env.BREVO_API_KEY!.trim(), 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({
              sender: parseSender(rawFrom!),
              replyTo: { email: supportEmail() },
              to: [{ email: message.to }],
              subject: message.subject,
              htmlContent: message.html,
              textContent: message.text,
            }),
          });
        } else {
          res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              from: rawFrom || 'Footzi <onboarding@resend.dev>',
              reply_to: supportEmail(),
              to: [message.to],
              subject: message.subject,
              html: message.html,
              text: message.text,
            }),
          });
        }

        if (!res.ok) {
          const text = await res.text();
          rejectedStatus = res.status;
          rejectedText = text;
          if (res.status === 429 || res.status >= 500) {
            const err: any = new Error(`${provider} rejected "${message.subject}" (${res.status}): ${text}`);
            err.status = res.status;
            throw err;
          }
          console.error(`[Footzi Email] ${provider} rejected "${message.subject}" (${res.status}): ${text}`);
          lastDeliveryError = { at: new Date().toISOString(), provider, status: res.status, message: text || `HTTP ${res.status}` };
          return false;
        }
        lastDeliveryError = null;
        return true;
      },
      {
        maxAttempts: 3,
        baseDelayMs: isTest() ? 5 : 250,
      }
    );

    if (!ok) {
      return { ok: false, provider, status: rejectedStatus, error: rejectedText || `${provider} rejected message` };
    }
    return { ok: true, provider };
  } catch (error: any) {
    console.error(`[Footzi Email] Could not send "${message.subject}":`, error.message);
    lastDeliveryError = { at: new Date().toISOString(), provider, status: error.status, message: error.message };
    return { ok: false, provider, status: error.status, error: error.message };
  }
};

/** Hands one message to the configured provider with exponential backoff retries. Never throws. */
export const deliver = async (message: OutgoingEmail): Promise<boolean> => {
  const result = await deliverWithDiagnostics(message);
  return result.ok;
};

export const emailService = {
  async send(message: OutgoingEmail): Promise<boolean> {
    if (isTest()) {
      testOutbox.push(message);
      return true;
    }
    return deliver(message);
  },

  welcome(user: { name: string; email: string }) {
    const first = user.name.split(' ')[0];
    return this.send({
      to: user.email,
      subject: 'Welcome to Footzi',
      html: layout(
        `Welcome, ${first}`,
        `<p>Your Footzi account is ready. Browse the collection, save your favourites and track every order in one place.</p>${button(`${appUrl()}/shop`, 'Explore the collection')}`
      ),
      text: `Welcome to Footzi, ${first}. Your account is ready: ${appUrl()}/shop`,
    });
  },

  passwordReset(user: { name: string; email: string }, token: string, minutes: number) {
    const link = `${appUrl()}/reset-password?token=${token}`;
    return this.send({
      to: user.email,
      subject: 'Reset your Footzi password',
      html: layout(
        'Reset your password',
        `<p>We received a request to reset the password for this account. The link below works for ${minutes} minutes and can be used once.</p>${button(link, 'Choose a new password')}<p style="font-size:12px;color:#5B605B">If you didn't ask for this, no action is needed and your password stays the same.</p>`
      ),
      text: `Reset your Footzi password (valid ${minutes} minutes, single use):\n${link}\n\nIf you didn't ask for this, ignore this email.`,
    });
  },

  passwordChanged(user: { name: string; email: string }) {
    return this.send({
      to: user.email,
      subject: 'Your Footzi password was changed',
      html: layout('Password changed', `<p>The password for ${esc(user.email)} was just changed. If this wasn't you, reset it straight away from the sign-in page.</p>`),
      text: `The password for ${user.email} was just changed. If this wasn't you, reset it from the sign-in page.`,
    });
  },

  orderConfirmed(order: any) {
    const isCod = order.paymentDetails?.method === 'cod';
    const lines = order.items
      .map((i: any) => `<tr><td style="padding:8px 0;border-bottom:1px solid #E5E8E3">${esc(i.name)} <span style="color:#5B605B">${esc(i.size)} · ${esc(i.color)} × ${i.quantity}</span></td><td style="text-align:right;padding:8px 0;border-bottom:1px solid #E5E8E3">${inr(i.lineTotal)}</td></tr>`)
      .join('');
    return this.send({
      to: order.customerEmail,
      subject: `Order ${order.orderNumber} confirmed`,
      html: layout(
        'Thank you, your order is confirmed',
        `<p>Order <strong>${esc(order.orderNumber)}</strong> ${isCod ? `is confirmed for Cash on Delivery (${inr(order.total)} payable at delivery)` : 'is paid'} and our Agra workshop has it queued.</p>
         <div style="background:#F5F7F4;border:1px solid #DFE3DC;border-radius:14px;padding:12px 16px;margin:16px 0">
           <table style="width:100%;border-collapse:collapse;font-size:14px">${lines}
             <tr><td style="padding:10px 0 2px"><strong>${isCod ? 'Amount Due on Delivery' : 'Total'}</strong></td><td style="text-align:right;padding:10px 0 2px"><strong>${inr(order.total)}</strong></td></tr>
           </table>
         </div>
         <p style="font-size:13px;color:#5B605B;margin-top:14px">Shipping to ${esc(order.shippingAddress.name)}, ${esc(order.shippingAddress.addressLine)}, ${esc(order.shippingAddress.city)} ${esc(order.shippingAddress.pincode)}</p>
         ${button(`${orderUrl(order)}`, 'View your order')}`
      ),
      text: `Order ${order.orderNumber} is confirmed${isCod ? ' (Cash on Delivery)' : ''}. Total ${inr(order.total)}. Track it: ${orderUrl(order)}`,
    });
  },

  orderLink(order: any) {
    return this.send({
      to: order.customerEmail,
      subject: `Your Footzi order ${order.orderNumber}`,
      html: layout(
        'Here is your order',
        `<p>You asked for a link to order <strong>${esc(order.orderNumber)}</strong>. Keep this email: the link works for as long as the order exists.</p>${button(orderUrl(order), 'View your order')}`
      ),
      text: `Your Footzi order ${order.orderNumber}: ${orderUrl(order)}`,
    });
  },

  backInStock(item: { to: string; productName: string; size: string; color: string }, link: string) {
    return this.send({
      to: item.to,
      subject: `Back in stock: ${item.productName} in ${item.size}`,
      html: layout(
        'Your size is back',
        `<p>You asked us to tell you when <strong>${esc(item.productName)}</strong> (${esc(item.size)}, ${esc(item.color)}) returned. It's available again. Pairs are limited and sell out, so don't wait too long.</p>${button(link, 'View the style')}<p style="font-size:12px;color:#5B605B">This is a one-time message because you asked for it. You won't hear from us about it again.</p>`
      ),
      text: `Back in stock: ${item.productName} (${item.size}, ${item.color}). View it: ${link}\n\nThis is a one-time message because you asked for it.`,
    });
  },

  orderShipped(order: any) {
    return this.send({
      to: order.customerEmail,
      subject: `Order ${order.orderNumber} has shipped`,
      html: layout(
        'Your order is on its way',
        `<p>Order <strong>${esc(order.orderNumber)}</strong> was dispatched${order.carrier ? ` with ${esc(order.carrier)}` : ''}.</p>${order.trackingNumber ? `<p>Tracking number: <strong>${esc(order.trackingNumber)}</strong></p>` : ''}${button(`${orderUrl(order)}`, 'Track your order')}`
      ),
      text: `Order ${order.orderNumber} has shipped. Tracking: ${order.trackingNumber ?? 'pending'}. ${orderUrl(order)}`,
    });
  },

  orderDelivered(order: any) {
    return this.send({
      to: order.customerEmail,
      subject: `Order ${order.orderNumber} delivered`,
      html: layout(
        'Delivered',
        `<p>Order <strong>${esc(order.orderNumber)}</strong> has been delivered. If the fit isn't right you have 7 days to request an exchange or return.${order.isGuest ? ' To start one, sign in (or create an account) and use "Add this order to my account" on the order page first.' : ''}</p>${button(`${orderUrl(order)}`, 'View your order')}`
      ),
      text: `Order ${order.orderNumber} was delivered. You have 7 days to request an exchange or return: ${orderUrl(order)}`,
    });
  },

  orderCancelled(order: any, refundAmount: number) {
    return this.send({
      to: order.customerEmail,
      subject: `Order ${order.orderNumber} cancelled`,
      html: layout(
        'Order cancelled',
        `<p>Order <strong>${esc(order.orderNumber)}</strong> was cancelled.${refundAmount > 0 ? ` A refund of <strong>${inr(refundAmount)}</strong> has been issued to your original payment method and usually appears within 5–7 working days.` : ''}</p>`
      ),
      text: `Order ${order.orderNumber} was cancelled.${refundAmount > 0 ? ` Refund of ${inr(refundAmount)} issued; allow 5-7 working days.` : ''}`,
    });
  },

  refundIssued(order: any, amount: number, reason: string) {
    return this.send({
      to: order.customerEmail,
      subject: `Refund of ${inr(amount)} for order ${order.orderNumber}`,
      html: layout(
        'Your refund is on its way',
        `<p>We've refunded <strong>${inr(amount)}</strong> for order <strong>${esc(order.orderNumber)}</strong> (${esc(reason)}). It usually reaches your original payment method within 5–7 working days.</p>`
      ),
      text: `Refund of ${inr(amount)} issued for order ${order.orderNumber} (${reason}). Allow 5-7 working days.`,
    });
  },

  returnUpdate(to: string, returnRequest: any, headline: string, detail: string) {
    return this.send({
      to,
      subject: `${returnRequest.type === 'exchange' ? 'Exchange' : 'Return'} ${returnRequest.returnNumber}: ${headline}`,
      html: layout(headline, `<p>${esc(detail)}</p><p style="font-size:13px;color:#5B605B">Reference: ${esc(returnRequest.returnNumber)}</p>${button(`${appUrl()}/account/returns`, 'View your returns')}`),
      text: `${headline}. ${detail} Reference: ${returnRequest.returnNumber}`,
    });
  },

  newsletterWelcome(to: string, privilegeCode: string) {
    return this.send({
      to,
      subject: 'Welcome to Footzi Privé — Your Atelier Privilege Code',
      html: layout(
        'Welcome to Footzi Privé',
        `<p>Thank you for joining The Footzi Journal. You will receive early access to limited Agra batch drops and craftsmanship notes.</p><p>Enjoy 15% off your first order with privilege code <strong style="letter-spacing:2px">${esc(privilegeCode)}</strong> at checkout.</p>${button(`${appUrl()}/shop`, 'Explore Footwear')}`
      ),
      text: `Welcome to Footzi Privé. Use privilege code ${privilegeCode} on your first order at ${appUrl()}/shop`,
    });
  },

  contactInquiryConfirmation(inquiry: { to: string; name: string; reference: string; subject: string }) {
    return this.send({
      to: inquiry.to,
      subject: `Inquiry received (${inquiry.reference}) — Footzi Atelier`,
      html: layout(
        'We received your inquiry',
        `<p>Dear ${esc(inquiry.name)},</p><p>Our footwear specialists at the Agra atelier have received your message regarding <strong>${esc(inquiry.subject)}</strong>.</p><p>Reference number: <strong>${esc(inquiry.reference)}</strong>. We respond within 4 business hours (Monday – Saturday, 10:00 AM – 7:00 PM IST).</p>${button(`${appUrl()}/shop`, 'Continue Browsing')}`
      ),
      text: `Dear ${inquiry.name}, we received your Footzi inquiry (${inquiry.reference}) regarding ${inquiry.subject}. Our concierge team will respond within 4 business hours.`,
    });
  },

  contactInquiryAlert(inquiry: { reference: string; name: string; email: string; phone?: string; subject: string; message: string }) {
    return this.send({
      to: supportEmail(),
      subject: `[Concierge ${inquiry.reference}] ${inquiry.subject}`,
      html: layout(
        `New Inquiry: ${inquiry.reference}`,
        `<p><strong>From:</strong> ${esc(inquiry.name)} (${esc(inquiry.email)})${inquiry.phone ? ` · ${esc(inquiry.phone)}` : ''}</p><p><strong>Subject:</strong> ${esc(inquiry.subject)}</p><p style="white-space:pre-line;background:#F5F7F4;padding:14px;border:1px solid #DFE3DC;border-radius:14px">${esc(inquiry.message)}</p>`
      ),
      text: `Inquiry ${inquiry.reference} from ${inquiry.name} <${inquiry.email}>${inquiry.phone ? ` (${inquiry.phone})` : ''}\nSubject: ${inquiry.subject}\n\n${inquiry.message}`,
    });
  },
};
