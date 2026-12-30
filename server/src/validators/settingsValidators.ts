import { z } from 'zod';

const rupees = (label: string) =>
  z.number({ error: `${label} must be a number` }).min(0, `${label} cannot be negative`).max(1_000_000, `${label} is too large`);

export const updateSettingsSchema = z
  .object({
    freeShippingThreshold: rupees('The free shipping threshold'),
    shippingFee: rupees('The shipping fee'),
    orderExpiryMinutes: z.number({ error: 'Order expiry must be a number' }).int('Use whole minutes').min(5, 'Hold stock for at least 5 minutes').max(1440, 'Hold stock for at most 24 hours'),
    returnWindowDays: z.number({ error: 'The return window must be a number' }).int('Use whole days').min(1, 'The return window must be at least 1 day').max(60, 'The return window can be at most 60 days'),
    codEnabled: z.boolean({ error: 'Cash on Delivery setting must be true or false' }),
    storefrontTheme: z.enum(['bento', 'dark_drop', 'classic'], { error: 'Choose a valid storefront appearance' }),
    featuredProductIds: z
      .array(z.string().trim().min(1).max(64))
      .transform((ids) => [...new Set(ids)])
      .pipe(z.array(z.string()).max(8, 'Choose at most 8 homepage shoes')),
    announcement: z
      .object({
        enabled: z.boolean(),
        label: z.string().trim().max(40, 'Keep the label under 40 characters'),
        message: z.string().trim().min(1, 'The announcement needs a message').max(160, 'Keep the message under 160 characters'),
        code: z.string().trim().toUpperCase().max(24, 'Keep the code under 24 characters').regex(/^[A-Z0-9_-]*$/, 'Use letters, numbers, dashes or underscores'),
      })
      .partial(),
    billing: z
      .object({
        companyName: z.string().trim().min(2, 'Enter a legal entity name').max(120),
        tradeName: z.string().trim().min(2, 'Enter a trade name').max(80),
        addressLine1: z.string().trim().min(3, 'Enter the registered street address').max(180),
        city: z.string().trim().min(2, 'Enter the registered city').max(60),
        state: z.string().trim().min(2, 'Enter the registered state').max(60),
        pincode: z.string().trim().regex(/^[0-9]{6}$/, 'Enter a 6-digit PIN code'),
        gstin: z
          .string()
          .trim()
          .toUpperCase()
          .max(20)
          .refine((v) => v === '' || /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v), {
            message: 'Enter a valid 15-character GSTIN or leave it blank',
          }),
        stateCode: z.string().trim().regex(/^[0-9]{2}$/, 'Use a 2-digit GST state code (e.g. 09)'),
        pan: z
          .string()
          .trim()
          .toUpperCase()
          .max(16)
          .refine((v) => v === '' || /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(v), {
            message: 'Enter a valid 10-character PAN or leave it blank',
          }),
        cin: z.string().trim().toUpperCase().max(30),
        phone: z.string().trim().max(30),
        hsnCode: z.string().trim().min(2, 'Enter an HSN code').max(12).regex(/^[0-9]+$/, 'HSN code must contain digits only'),
        gstRate: z.number({ error: 'GST rate must be a number' }).min(0, 'GST rate cannot be negative').max(28, 'GST rate cannot exceed 28%'),
      })
      .partial(),
  })
  .partial()
  .refine((d) => Object.keys(d).length > 0, { message: 'Nothing to update' })
  // A message that points at a code needs one
  .refine((d) => !(d.announcement?.message?.includes('{code}') && d.announcement.code === ''), { message: 'The message uses {code}, so enter a coupon code', path: ['announcement', 'code'] });
