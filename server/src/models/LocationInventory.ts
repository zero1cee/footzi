import mongoose, { Schema, Document, Model } from 'mongoose';
import { ShoeSize } from './Product.js';

export interface ILocationInventory extends Document {
  location: mongoose.Types.ObjectId;
  locationCode: string;
  variantSku: string;
  product: mongoose.Types.ObjectId;
  size: ShoeSize;
  color: string;
  onHand: number;
  reserved: number;
  available: number;
  reorderThreshold: number;
  lastMovementAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const LocationInventorySchema = new Schema<ILocationInventory>(
  {
    location: { type: Schema.Types.ObjectId, ref: 'Location', required: true },
    locationCode: { type: String, required: true, uppercase: true, trim: true },
    variantSku: { type: String, required: true, uppercase: true, trim: true },
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    size: {
      type: String,
      required: true,
      enum: ['UK 6', 'UK 7', 'UK 8', 'UK 9', 'UK 10', 'UK 11'],
    },
    color: { type: String, required: true, trim: true },
    onHand: { type: Number, required: true, min: 0, default: 0 },
    reserved: { type: Number, required: true, min: 0, default: 0 },
    available: { type: Number, required: true, min: 0, default: 0 },
    reorderThreshold: { type: Number, required: true, min: 0, default: 5 },
    lastMovementAt: { type: Date },
  },
  {
    timestamps: true,
  }
);

LocationInventorySchema.index({ location: 1, variantSku: 1 }, { unique: true });
LocationInventorySchema.index({ variantSku: 1, available: 1 });
LocationInventorySchema.index({ product: 1, location: 1 });
LocationInventorySchema.index({ location: 1, available: 1 });

export const LocationInventory: Model<ILocationInventory> = mongoose.model<ILocationInventory>(
  'LocationInventory',
  LocationInventorySchema
);
