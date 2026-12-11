import { z } from 'zod';

const objectIdOrCode = z.string().trim().min(1).max(60);

export const createLocationSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{3,24}$/, 'Code must be 3-24 uppercase letters, numbers, dashes or underscores'),
  name: z.string().trim().min(2, 'Location name is required').max(120),
  type: z.enum(['warehouse', 'outlet']),
  address: z.string().trim().min(3, 'Address is required').max(240),
  city: z.string().trim().min(2, 'City is required').max(80),
  state: z.string().trim().min(2, 'State is required').max(80),
  pincode: z.string().trim().regex(/^[0-9]{6}$/, 'Enter a 6-digit PIN code'),
  fulfillsOnlineOrders: z.boolean().optional(),
  isDemo: z.boolean().optional(),
  notes: z.string().trim().max(500).optional(),
});

export const updateLocationSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    address: z.string().trim().min(3).max(240),
    city: z.string().trim().min(2).max(80),
    state: z.string().trim().min(2).max(80),
    pincode: z.string().trim().regex(/^[0-9]{6}$/, 'Enter a 6-digit PIN code'),
    fulfillsOnlineOrders: z.boolean(),
    isActive: z.boolean(),
    notes: z.string().trim().max(500),
  })
  .partial()
  .refine((d) => Object.keys(d).length > 0, { message: 'Nothing to update' });

export const adjustInventorySchema = z.object({
  locationId: objectIdOrCode.optional(),
  mode: z.enum(['delta', 'set']).default('delta'),
  quantity: z.number({ error: 'Quantity must be an integer' }).int('Quantity must be a whole number').min(-100_000).max(100_000),
  reason: z.string().trim().min(3, 'Enter an adjustment reason (at least 3 characters)').max(300),
  reorderThreshold: z.number().int().min(0).max(10_000).optional(),
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
});

export const createSupplierSchema = z.object({
  name: z.string().trim().min(2, 'Supplier name is required').max(140),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{3,24}$/, 'Code must be 3-24 uppercase letters, numbers, dashes or underscores'),
  contactPerson: z.string().trim().min(2, 'Contact person is required').max(120),
  email: z.string().trim().toLowerCase().email('Enter a valid supplier email'),
  phone: z.string().trim().min(7, 'Enter a valid phone number').max(30),
  address: z.string().trim().min(3, 'Address is required').max(240),
  city: z.string().trim().min(2).max(80).default('Agra'),
  state: z.string().trim().min(2).max(80).default('Uttar Pradesh'),
  leadTimeDays: z.number().int().min(1).max(365).default(7),
  gstin: z.string().trim().toUpperCase().max(20).optional(),
  paymentTerms: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(500).optional(),
  categories: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
  isActive: z.boolean().optional(),
});

export const updateSupplierSchema = createSupplierSchema
  .omit({ code: true })
  .partial()
  .refine((d) => Object.keys(d).length > 0, { message: 'Nothing to update' });

const poLineSchema = z.object({
  sku: z.string().trim().min(3).max(40).transform((v) => v.toUpperCase()),
  orderedQty: z.number({ error: 'Quantity must be a whole number' }).int('Quantity must be a whole number').min(1, 'Ordered quantity must be at least 1').max(50_000),
  unitCost: z.number({ error: 'Unit cost must be a whole INR number' }).int('Unit cost must be a whole INR rupee amount').min(0, 'Unit cost cannot be negative').max(1_000_000),
});

export const createPurchaseOrderSchema = z.object({
  supplierId: z.string().trim().min(1, 'Select a supplier'),
  destinationLocationId: objectIdOrCode.optional(),
  expectedDate: z.string().trim().optional().nullable(),
  notes: z.string().trim().max(1000).optional(),
  lines: z.array(poLineSchema).min(1, 'Add at least one SKU line').max(100),
});

export const updatePurchaseOrderSchema = z
  .object({
    supplierId: z.string().trim().min(1),
    destinationLocationId: objectIdOrCode,
    expectedDate: z.string().trim().optional().nullable(),
    notes: z.string().trim().max(1000),
    lines: z.array(poLineSchema).min(1).max(100),
  })
  .partial()
  .refine((d) => Object.keys(d).length > 0, { message: 'Nothing to update' });

export const receivePurchaseOrderSchema = z.object({
  locationId: objectIdOrCode.optional(),
  notes: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
  lines: z
    .array(
      z.object({
        sku: z.string().trim().min(3).max(40).transform((v) => v.toUpperCase()),
        receivedQty: z.number().int('Received quantity must be a whole number').min(0).max(50_000),
        damagedQty: z.number().int('Damaged quantity must be a whole number').min(0).max(50_000).default(0),
        note: z.string().trim().max(300).optional(),
      })
    )
    .min(1, 'Provide at least one received line')
    .max(100),
});

export const createStockTransferSchema = z.object({
  fromLocationId: objectIdOrCode,
  toLocationId: objectIdOrCode,
  reason: z.string().trim().min(3, 'Enter a transfer reason (at least 3 characters)').max(300),
  notes: z.string().trim().max(1000).optional(),
  lines: z
    .array(
      z.object({
        sku: z.string().trim().min(3).max(40).transform((v) => v.toUpperCase()),
        requestedQty: z.number().int('Transfer quantity must be a whole number').min(1).max(50_000),
      })
    )
    .min(1, 'Add at least one SKU to transfer')
    .max(100),
});

export const receiveStockTransferSchema = z.object({
  notes: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
  lines: z
    .array(
      z.object({
        sku: z.string().trim().min(3).max(40).transform((v) => v.toUpperCase()),
        receivedQty: z.number().int().min(0).max(50_000),
        damagedQty: z.number().int().min(0).max(50_000).default(0),
        missingQty: z.number().int().min(0).max(50_000).default(0),
        discrepancyNote: z.string().trim().max(300).optional(),
      })
    )
    .min(1, 'Provide at least one line receipt')
    .max(100),
});

export const cancelReasonSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});
