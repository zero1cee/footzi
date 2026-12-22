import mongoose, { Schema, Document, Model } from 'mongoose';
import { ShoeSize } from './Product.js';

export type PurchaseOrderStatus =
  | 'draft'
  | 'submitted'
  | 'partially_received'
  | 'received'
  | 'cancelled';

export interface IPurchaseOrderLine {
  product: mongoose.Types.ObjectId;
  productName: string;
  sku: string;
  size: ShoeSize;
  color: string;
  orderedQty: number;
  receivedQty: number;
  damagedQty: number;
  unitCost: number;
  lineTotal: number;
}

export interface IPurchaseOrder extends Document {
  poNumber: string;
  supplier: mongoose.Types.ObjectId;
  supplierSnapshot: {
    name: string;
    code: string;
    contactPerson: string;
    email: string;
    phone: string;
    address: string;
    city: string;
    state: string;
  };
  destinationLocation: mongoose.Types.ObjectId;
  locationSnapshot: {
    code: string;
    name: string;
    type: 'warehouse' | 'outlet';
  };
  status: PurchaseOrderStatus;
  expectedDate?: Date;
  lines: IPurchaseOrderLine[];
  totalOrderedQty: number;
  totalReceivedQty: number;
  totalDamagedQty: number;
  subtotalCost: number;
  notes: string;
  submissionMode: 'internal_record';
  createdBy?: string;
  submittedAt?: Date;
  submittedBy?: string;
  receivedAt?: Date;
  cancelledAt?: Date;
  cancelledBy?: string;
  cancelReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const PurchaseOrderLineSchema = new Schema<IPurchaseOrderLine>(
  {
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true, trim: true },
    sku: { type: String, required: true, uppercase: true, trim: true },
    size: {
      type: String,
      required: true,
      enum: ['UK 6', 'UK 7', 'UK 8', 'UK 9', 'UK 10', 'UK 11'],
    },
    color: { type: String, required: true, trim: true },
    orderedQty: { type: Number, required: true, min: 1 },
    receivedQty: { type: Number, required: true, min: 0, default: 0 },
    damagedQty: { type: Number, required: true, min: 0, default: 0 },
    unitCost: { type: Number, required: true, min: 0 },
    lineTotal: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const PurchaseOrderSchema = new Schema<IPurchaseOrder>(
  {
    poNumber: { type: String, required: true, unique: true, uppercase: true, trim: true },
    supplier: { type: Schema.Types.ObjectId, ref: 'Supplier', required: true, index: true },
    supplierSnapshot: {
      name: { type: String, required: true },
      code: { type: String, required: true },
      contactPerson: { type: String, required: true },
      email: { type: String, required: true },
      phone: { type: String, required: true },
      address: { type: String, required: true },
      city: { type: String, required: true },
      state: { type: String, required: true },
    },
    destinationLocation: { type: Schema.Types.ObjectId, ref: 'Location', required: true },
    locationSnapshot: {
      code: { type: String, required: true },
      name: { type: String, required: true },
      type: { type: String, enum: ['warehouse', 'outlet'], required: true },
    },
    status: {
      type: String,
      enum: ['draft', 'submitted', 'partially_received', 'received', 'cancelled'],
      default: 'draft',
      index: true,
    },
    expectedDate: { type: Date },
    lines: {
      type: [PurchaseOrderLineSchema],
      validate: [(v: IPurchaseOrderLine[]) => v.length > 0, 'At least one SKU line is required'],
    },
    totalOrderedQty: { type: Number, required: true, min: 1 },
    totalReceivedQty: { type: Number, required: true, min: 0, default: 0 },
    totalDamagedQty: { type: Number, required: true, min: 0, default: 0 },
    subtotalCost: { type: Number, required: true, min: 0 },
    notes: { type: String, default: '', maxlength: 1000 },
    submissionMode: { type: String, enum: ['internal_record'], default: 'internal_record' },
    createdBy: { type: String },
    submittedAt: { type: Date },
    submittedBy: { type: String },
    receivedAt: { type: Date },
    cancelledAt: { type: Date },
    cancelledBy: { type: String },
    cancelReason: { type: String, maxlength: 500 },
  },
  {
    timestamps: true,
  }
);

PurchaseOrderSchema.index({ status: 1, createdAt: -1 });
PurchaseOrderSchema.index({ supplier: 1, createdAt: -1 });
PurchaseOrderSchema.index({ destinationLocation: 1, status: 1 });
PurchaseOrderSchema.index({ 'lines.sku': 1 });

export const PurchaseOrder: Model<IPurchaseOrder> = mongoose.model<IPurchaseOrder>(
  'PurchaseOrder',
  PurchaseOrderSchema
);
