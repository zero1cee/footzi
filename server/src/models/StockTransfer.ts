import mongoose, { Schema, Document, Model } from 'mongoose';
import { ShoeSize } from './Product.js';

export type StockTransferStatus =
  | 'draft'
  | 'approved'
  | 'dispatched'
  | 'partially_received'
  | 'received'
  | 'cancelled';

export interface IStockTransferLine {
  product: mongoose.Types.ObjectId;
  productName: string;
  sku: string;
  size: ShoeSize;
  color: string;
  requestedQty: number;
  dispatchedQty: number;
  receivedQty: number;
  damagedQty: number;
  missingQty: number;
  discrepancyNote?: string;
}

export interface IStockTransfer extends Document {
  transferNumber: string;
  fromLocation: mongoose.Types.ObjectId;
  fromLocationSnapshot: {
    code: string;
    name: string;
    type: 'warehouse' | 'outlet';
  };
  toLocation: mongoose.Types.ObjectId;
  toLocationSnapshot: {
    code: string;
    name: string;
    type: 'warehouse' | 'outlet';
  };
  status: StockTransferStatus;
  reason: string;
  notes: string;
  lines: IStockTransferLine[];
  totalRequestedQty: number;
  totalDispatchedQty: number;
  totalReceivedQty: number;
  totalDamagedQty: number;
  totalMissingQty: number;
  createdBy?: string;
  approvedBy?: string;
  approvedAt?: Date;
  dispatchedBy?: string;
  dispatchedAt?: Date;
  receivedBy?: string;
  receivedAt?: Date;
  cancelledBy?: string;
  cancelledAt?: Date;
  cancelReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const StockTransferLineSchema = new Schema<IStockTransferLine>(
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
    requestedQty: { type: Number, required: true, min: 1 },
    dispatchedQty: { type: Number, required: true, min: 0, default: 0 },
    receivedQty: { type: Number, required: true, min: 0, default: 0 },
    damagedQty: { type: Number, required: true, min: 0, default: 0 },
    missingQty: { type: Number, required: true, min: 0, default: 0 },
    discrepancyNote: { type: String, maxlength: 300 },
  },
  { _id: false }
);

const StockTransferSchema = new Schema<IStockTransfer>(
  {
    transferNumber: { type: String, required: true, unique: true, uppercase: true, trim: true },
    fromLocation: { type: Schema.Types.ObjectId, ref: 'Location', required: true },
    fromLocationSnapshot: {
      code: { type: String, required: true },
      name: { type: String, required: true },
      type: { type: String, enum: ['warehouse', 'outlet'], required: true },
    },
    toLocation: { type: Schema.Types.ObjectId, ref: 'Location', required: true },
    toLocationSnapshot: {
      code: { type: String, required: true },
      name: { type: String, required: true },
      type: { type: String, enum: ['warehouse', 'outlet'], required: true },
    },
    status: {
      type: String,
      enum: ['draft', 'approved', 'dispatched', 'partially_received', 'received', 'cancelled'],
      default: 'draft',
      index: true,
    },
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    notes: { type: String, default: '', maxlength: 1000 },
    lines: {
      type: [StockTransferLineSchema],
      validate: [(v: IStockTransferLine[]) => v.length > 0, 'At least one SKU line is required'],
    },
    totalRequestedQty: { type: Number, required: true, min: 1 },
    totalDispatchedQty: { type: Number, required: true, min: 0, default: 0 },
    totalReceivedQty: { type: Number, required: true, min: 0, default: 0 },
    totalDamagedQty: { type: Number, required: true, min: 0, default: 0 },
    totalMissingQty: { type: Number, required: true, min: 0, default: 0 },
    createdBy: { type: String },
    approvedBy: { type: String },
    approvedAt: { type: Date },
    dispatchedBy: { type: String },
    dispatchedAt: { type: Date },
    receivedBy: { type: String },
    receivedAt: { type: Date },
    cancelledBy: { type: String },
    cancelledAt: { type: Date },
    cancelReason: { type: String, maxlength: 500 },
  },
  {
    timestamps: true,
  }
);

StockTransferSchema.index({ status: 1, createdAt: -1 });
StockTransferSchema.index({ fromLocation: 1, toLocation: 1, createdAt: -1 });
StockTransferSchema.index({ 'lines.sku': 1 });

export const StockTransfer: Model<IStockTransfer> = mongoose.model<IStockTransfer>(
  'StockTransfer',
  StockTransferSchema
);
