import { parseApiJson } from '@/lib/utils';

export interface NewsletterResponse {
  message: string;
  privilegeCode: string;
  alreadySubscribed: boolean;
}

export interface ContactInquiryPayload {
  name: string;
  email: string;
  phone?: string;
  subject: string;
  message: string;
  turnstileToken?: string;
}

export interface ContactInquiryResponse {
  message: string;
  reference: string;
}

export const inquiryService = {
  async subscribeNewsletter(email: string): Promise<NewsletterResponse> {
    const res = await fetch('/api/newsletter/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, source: 'footer' }),
    });
    return parseApiJson<NewsletterResponse>(res, 'Could not subscribe right now');
  },

  async submitContactInquiry(payload: ContactInquiryPayload): Promise<ContactInquiryResponse> {
    const res = await fetch('/api/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return parseApiJson<ContactInquiryResponse>(res, 'Could not submit your inquiry right now');
  },
};
