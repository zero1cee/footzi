import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IAnnouncement {
  enabled: boolean;
  /** Small label before the message, e.g. "Festive Privilege:". */
  label: string;
  /** The message. "{code}" is replaced by the highlighted coupon code below. */
  message: string;
  code: string;
}

export type StorefrontTheme = 'bento' | 'dark_drop' | 'classic';

export interface IBillingEntity {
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
  gstRate: number;
}

export interface IShopSettings {
  /** Orders at or above this subtotal (rupees) ship free. 0 means everything ships free. */
  freeShippingThreshold: number;
  /** Rupees charged on smaller orders. */
  shippingFee: number;
  /** An unpaid order releases its stock after this many minutes. */
  orderExpiryMinutes: number;
  /** Days after delivery during which a return or exchange can be requested. */
  returnWindowDays: number;
  /** Whether Cash on Delivery is available at checkout. */
  codEnabled: boolean;
  /** Live visual appearance of the customer storefront. */
  storefrontTheme: StorefrontTheme;
  /** Optional ordered list of product IDs featured in the homepage Curated Collection (especially mobile/tablet). */
  featuredProductIds: string[];
  announcement: IAnnouncement;
  /** Legal / tax registration fields displayed on printable GST invoices and footer notices. */
  billing: IBillingEntity;
}

export interface ISetting extends Document, IShopSettings {
  key: string;
  updatedAt: Date;
  updatedBy?: string;
}

const SettingSchema = new Schema<ISetting>(
  {
    // There is exactly one document, with this key
    key: { type: String, required: true, unique: true, default: 'shop' },
    freeShippingThreshold: { type: Number, min: 0 },
    shippingFee: { type: Number, min: 0 },
    orderExpiryMinutes: { type: Number, min: 5, max: 1440 },
    returnWindowDays: { type: Number, min: 1, max: 60 },
    codEnabled: { type: Boolean },
    storefrontTheme: { type: String, enum: ['bento', 'dark_drop', 'classic'] },
    featuredProductIds: { type: [String], default: undefined },
    announcement: {
      enabled: { type: Boolean },
      label: { type: String, maxlength: 40 },
      message: { type: String, maxlength: 160 },
      code: { type: String, maxlength: 24 },
    },
    billing: {
      companyName: { type: String, maxlength: 120 },
      tradeName: { type: String, maxlength: 80 },
      addressLine1: { type: String, maxlength: 180 },
      city: { type: String, maxlength: 60 },
      state: { type: String, maxlength: 60 },
      pincode: { type: String, maxlength: 12 },
      gstin: { type: String, maxlength: 20 },
      stateCode: { type: String, maxlength: 4 },
      pan: { type: String, maxlength: 16 },
      cin: { type: String, maxlength: 30 },
      phone: { type: String, maxlength: 30 },
      hsnCode: { type: String, maxlength: 12 },
      gstRate: { type: Number, min: 0, max: 28 },
    },
    updatedBy: { type: String },
  },
  { timestamps: { createdAt: false, updatedAt: true } }
);

export const Setting: Model<ISetting> = mongoose.model<ISetting>('Setting', SettingSchema);
