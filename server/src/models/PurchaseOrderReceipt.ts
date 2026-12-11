import mongoose, { Schema, Document, Model } from 'mongoose';
import { ShoeSize } from './Product.js';

export interface IPurchaseOrderReceiptLine {
  sku: string;
  productName: string;
  size: ShoeSize;
  color: string;
  receivedQty: number;
  damagedQty: number;
  note?: string;
}

export interface IPurchaseOrderReceipt extends Document {
  receiptNumber: string;
  purchaseOrder: mongoose.Types.ObjectId;
  poNumber: string;
  location: mongoose.Types.ObjectId;
  locationCode: string;
  idempotencyKey?: string;
  notes: string;
  receivedBy?: string;
  receivedAt: Date;
  lines: IPurchaseOrderReceiptLine[];
}

const ReceiptLineSchema = new Schema<IPurchaseOrderReceiptLine>(
  {
    sku: { type: String, required: true, uppercase: true, trim: true },
    productName: { type: String, required: true },
    size: { type: String, required: true },
    color: { type: String, required: true },
    receivedQty: { type: Number, required: true, min: 0 },
    damagedQty: { type: Number, required: true, min: 0, default: 0 },
    note: { type: String, maxlength: 300 },
  },
  { _id: false }
);

const PurchaseOrderReceiptSchema = new Schema<IPurchaseOrderReceipt>(
  {
    receiptNumber: { type: String, required: true, unique: true, uppercase: true, trim: true },
    purchaseOrder: { type: Schema.Types.ObjectId, ref: 'PurchaseOrder', required: true, index: true },
    poNumber: { type: String, required: true, uppercase: true },
    location: { type: Schema.Types.ObjectId, ref: 'Location', required: true },
    locationCode: { type: String, required: true, uppercase: true },
    idempotencyKey: { type: String, trim: true },
    notes: { type: String, default: '', maxlength: 500 },
    receivedBy: { type: String },
    receivedAt: { type: Date, default: Date.now },
    lines: [ReceiptLineSchema],
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

PurchaseOrderReceiptSchema.index(
  { purchaseOrder: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

export const PurchaseOrderReceipt: Model<IPurchaseOrderReceipt> = mongoose.model<IPurchaseOrderReceipt>(
  'PurchaseOrderReceipt',
  PurchaseOrderReceiptSchema
);
