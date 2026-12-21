import crypto from 'crypto';
import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { NewsletterSubscriber } from '../models/NewsletterSubscriber.js';
import { ContactInquiry } from '../models/ContactInquiry.js';
import { emailService } from '../services/emailService.js';
import { settingsService } from '../services/settingsService.js';
import { safeServerError } from '../middleware/errorHandler.js';

const newsletterSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please enter a valid email address'),
  source: z.string().trim().max(40).optional(),
});

const contactSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your name').max(120),
  email: z.string().trim().toLowerCase().email('Please enter a valid email address'),
  phone: z.string().trim().max(30).optional(),
  subject: z.string().trim().min(2, 'Please select or enter a subject').max(140),
  message: z.string().trim().min(5, 'Please write a short message').max(2000),
});

export const subscribeNewsletter = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, source } = newsletterSchema.parse(req.body);
    const settings = await settingsService.get();
    const privilegeCode = settings.announcement?.code || 'AGRAFIRST';

    const existing = await NewsletterSubscriber.findOne({ email }).lean();
    if (!existing) {
      await NewsletterSubscriber.create({ email, source: source || 'footer' });
      void emailService.newsletterWelcome(email, privilegeCode);
    }

    res.status(existing ? 200 : 201).json({
      message: existing
        ? `You are already subscribed to Footzi Privé. Privilege code: ${privilegeCode}.`
        : `Welcome to Footzi Privé. Enjoy 15% off your first order with code ${privilegeCode}.`,
      privilegeCode,
      alreadySubscribed: Boolean(existing),
    });
  } catch (error: any) {
    if (error.name === 'ZodError') {
      res.status(400).json({ error: error.issues[0]?.message || 'Please enter a valid email address.' });
      return;
    }
    res.status(500).json({ error: 'Could not save your subscription right now.' });
  }
};

export const submitContactInquiry = async (req: Request, res: Response): Promise<void> => {
  try {
    const data = contactSchema.parse(req.body);
    const reference = `INQ-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const inquiry = await ContactInquiry.create({
      reference,
      customerName: data.name,
      email: data.email,
      phone: data.phone || undefined,
      subject: data.subject,
      message: data.message,
      status: 'open',
    });

    void emailService.contactInquiryConfirmation({
      to: data.email,
      name: data.name,
      reference,
      subject: data.subject,
    });
    void emailService.contactInquiryAlert({
      reference,
      name: data.name,
      email: data.email,
      phone: data.phone,
      subject: data.subject,
      message: data.message,
    });

    res.status(201).json({
      message: `Thank you, ${data.name}. Your inquiry (${reference}) has been logged with our Agra concierge.`,
      reference: inquiry.reference,
    });
  } catch (error: any) {
    if (error.name === 'ZodError') {
      res.status(400).json({ error: error.issues[0]?.message || 'Please check the inquiry fields and try again.' });
      return;
    }
    res.status(500).json({ error: 'Could not submit your inquiry right now. Please try again.' });
  }
};

export const listNewsletterAdmin = async (_req: Request, res: Response): Promise<void> => {
  try {
    const subscribers = await NewsletterSubscriber.find()
      .sort({ subscribedAt: -1 })
      .limit(200)
      .lean();
    res.status(200).json({ subscribers, total: await NewsletterSubscriber.countDocuments() });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to retrieve newsletter subscribers', message: safeServerError(error, 'Failed to retrieve newsletter subscribers') });
  }
};

export const listInquiriesAdmin = async (_req: Request, res: Response): Promise<void> => {
  try {
    const inquiries = await ContactInquiry.find().sort({ createdAt: -1 }).limit(100).lean();
    res.status(200).json({ inquiries });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to retrieve contact inquiries', message: safeServerError(error, 'Failed to retrieve contact inquiries') });
  }
};

export const resolveInquiryAdmin = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    if (!mongoose.isValidObjectId(id)) {
      res.status(404).json({ error: 'Inquiry not found' });
      return;
    }
    const inquiry = await ContactInquiry.findByIdAndUpdate(
      id,
      { $set: { status: 'resolved' } },
      { returnDocument: 'after' }
    ).lean();
    if (!inquiry) {
      res.status(404).json({ error: 'Inquiry not found' });
      return;
    }
    res.status(200).json({ inquiry });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to update inquiry status', message: safeServerError(error, 'Failed to update inquiry status') });
  }
};
