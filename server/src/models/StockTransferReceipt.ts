import mongoose, { Schema, Document, Model } from 'mongoose';
import { ShoeSize } from './Product.js';

export interface IStockTransferReceiptLine {
  sku: string;
  productName: string;
  size: ShoeSize;
  color: string;
  receivedQty: number;
  damagedQty: number;
  missingQty: number;
  note?: string;
}

export interface IStockTransferReceipt extends Document {
  receiptNumber: string;
  stockTransfer: mongoose.Types.ObjectId;
  transferNumber: string;
  location: mongoose.Types.ObjectId;
  locationCode: string;
  idempotencyKey?: string;
  notes: string;
  receivedBy?: string;
  receivedAt: Date;
  lines: IStockTransferReceiptLine[];
}

const TransferReceiptLineSchema = new Schema<IStockTransferReceiptLine>(
  {
    sku: { type: String, required: true, uppercase: true, trim: true },
    productName: { type: String, required: true },
    size: { type: String, required: true },
    color: { type: String, required: true },
    receivedQty: { type: Number, required: true, min: 0 },
    damagedQty: { type: Number, required: true, min: 0, default: 0 },
    missingQty: { type: Number, required: true, min: 0, default: 0 },
    note: { type: String, maxlength: 300 },
  },
  { _id: false }
);

const StockTransferReceiptSchema = new Schema<IStockTransferReceipt>(
  {
    receiptNumber: { type: String, required: true, unique: true, uppercase: true, trim: true },
    stockTransfer: { type: Schema.Types.ObjectId, ref: 'StockTransfer', required: true, index: true },
    transferNumber: { type: String, required: true, uppercase: true },
    location: { type: Schema.Types.ObjectId, ref: 'Location', required: true },
    locationCode: { type: String, required: true, uppercase: true },
    idempotencyKey: { type: String, trim: true },
    notes: { type: String, default: '', maxlength: 500 },
    receivedBy: { type: String },
    receivedAt: { type: Date, default: Date.now },
    lines: [TransferReceiptLineSchema],
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

StockTransferReceiptSchema.index(
  { stockTransfer: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

export const StockTransferReceipt: Model<IStockTransferReceipt> = mongoose.model<IStockTransferReceipt>(
  'StockTransferReceipt',
  StockTransferReceiptSchema
);
