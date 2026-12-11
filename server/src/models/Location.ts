import mongoose, { Schema, Document, Model } from 'mongoose';

export type LocationType = 'warehouse' | 'outlet';

export interface ILocation extends Document {
  code: string;
  name: string;
  type: LocationType;
  address: string;
  city: string;
  state: string;
  pincode: string;
  fulfillsOnlineOrders: boolean;
  isDefault: boolean;
  isActive: boolean;
  isDemo: boolean;
  notes: string;
  createdAt: Date;
  updatedAt: Date;
}

const LocationSchema = new Schema<ILocation>(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    type: {
      type: String,
      required: true,
      enum: ['warehouse', 'outlet'],
      default: 'warehouse',
    },
    address: {
      type: String,
      required: true,
      trim: true,
      maxlength: 240,
    },
    city: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    state: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    pincode: {
      type: String,
      required: true,
      trim: true,
      maxlength: 12,
    },
    fulfillsOnlineOrders: {
      type: Boolean,
      default: true,
    },
    isDefault: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    isDemo: {
      type: Boolean,
      default: false,
    },
    notes: {
      type: String,
      default: '',
      maxlength: 500,
    },
  },
  {
    timestamps: true,
  }
);

LocationSchema.index({ isActive: 1, type: 1 });
LocationSchema.index({ isDefault: 1 });

export const Location: Model<ILocation> = mongoose.model<ILocation>('Location', LocationSchema);
