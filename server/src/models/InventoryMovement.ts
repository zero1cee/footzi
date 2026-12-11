import mongoose, { Schema, Document, Model } from 'mongoose';
import { ShoeSize } from './Product.js';

export type MovementType =
  | 'opening_backfill'
  | 'manual_adjustment'
  | 'po_receipt'
  | 'transfer_reserve'
  | 'transfer_release'
  | 'transfer_out'
  | 'transfer_in'
  | 'transfer_discrepancy'
  | 'order_reserve'
  | 'order_release'
  | 'order_fulfill'
  | 'return_restock';

export type MovementReferenceType =
  | 'inventory_adjustment'
  | 'purchase_order'
  | 'stock_transfer'
  | 'customer_order'
  | 'return_request'
  | 'migration';

export interface IInventoryMovement extends Document {
  variantSku: string;
  product: mongoose.Types.ObjectId;
  size: ShoeSize;
  color: string;
  location: mongoose.Types.ObjectId;
  locationCode: string;
  relatedLocation?: mongoose.Types.ObjectId;
  relatedLocationCode?: string;
  movementType: MovementType;
  quantityDelta: number;
  availableDelta: number;
  reservedDelta: number;
  onHandBefore: number;
  onHandAfter: number;
  availableBefore: number;
  availableAfter: number;
  reservedBefore: number;
  reservedAfter: number;
  reason: string;
  referenceType: MovementReferenceType;
  referenceId?: mongoose.Types.ObjectId;
  referenceNumber?: string;
  actorId?: mongoose.Types.ObjectId;
  actorEmail?: string;
  actorRole?: string;
  idempotencyKey?: string;
  createdAt: Date;
}

const InventoryMovementSchema = new Schema<IInventoryMovement>(
  {
    variantSku: { type: String, required: true, uppercase: true, trim: true },
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    size: {
      type: String,
      required: true,
      enum: ['UK 6', 'UK 7', 'UK 8', 'UK 9', 'UK 10', 'UK 11'],
    },
    color: { type: String, required: true, trim: true },
    location: { type: Schema.Types.ObjectId, ref: 'Location', required: true },
    locationCode: { type: String, required: true, uppercase: true, trim: true },
    relatedLocation: { type: Schema.Types.ObjectId, ref: 'Location' },
    relatedLocationCode: { type: String, uppercase: true, trim: true },
    movementType: {
      type: String,
      required: true,
      enum: [
        'opening_backfill',
        'manual_adjustment',
        'po_receipt',
        'transfer_reserve',
        'transfer_release',
        'transfer_out',
        'transfer_in',
        'transfer_discrepancy',
        'order_reserve',
        'order_release',
        'order_fulfill',
        'return_restock',
      ],
    },
    quantityDelta: { type: Number, required: true },
    availableDelta: { type: Number, required: true },
    reservedDelta: { type: Number, required: true },
    onHandBefore: { type: Number, required: true, min: 0 },
    onHandAfter: { type: Number, required: true, min: 0 },
    availableBefore: { type: Number, required: true, min: 0 },
    availableAfter: { type: Number, required: true, min: 0 },
    reservedBefore: { type: Number, required: true, min: 0 },
    reservedAfter: { type: Number, required: true, min: 0 },
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    referenceType: {
      type: String,
      required: true,
      enum: [
        'inventory_adjustment',
        'purchase_order',
        'stock_transfer',
        'customer_order',
        'return_request',
        'migration',
      ],
    },
    referenceId: { type: Schema.Types.ObjectId },
    referenceNumber: { type: String, trim: true },
    actorId: { type: Schema.Types.ObjectId, ref: 'User' },
    actorEmail: { type: String, trim: true, lowercase: true },
    actorRole: { type: String, trim: true },
    idempotencyKey: { type: String, trim: true },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

InventoryMovementSchema.index({ variantSku: 1, createdAt: -1 });
InventoryMovementSchema.index({ location: 1, createdAt: -1 });
InventoryMovementSchema.index({ referenceType: 1, referenceId: 1, createdAt: -1 });
InventoryMovementSchema.index({ createdAt: -1 });
InventoryMovementSchema.index(
  { idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

export const InventoryMovement: Model<IInventoryMovement> = mongoose.model<IInventoryMovement>(
  'InventoryMovement',
  InventoryMovementSchema
);
