import mongoose, { Schema, Document, Model } from 'mongoose';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { getJwtSecret } from '../config/env.js';
import type { UserRole } from '../config/rbac.js';
export type { UserRole };

export interface IUserAddress {
  _id?: mongoose.Types.ObjectId;
  name: string;
  phone: string;
  addressLine: string;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
}

export interface IUser extends Document {
  /** The string form of _id (Mongoose provides it at runtime). */
  id: string;
  name: string;
  email: string;
  passwordHash?: string;
  googleId?: string;
  authProvider?: 'local' | 'google';
  role: UserRole;
  phone?: string;
  addresses: IUserAddress[];
  wishlist: mongoose.Types.ObjectId[];
  passwordChangedAt?: Date;
  resetTokenHash?: string;
  resetTokenExpires?: Date;
  createdAt: Date;
  updatedAt: Date;
  comparePassword(candidatePassword: string): Promise<boolean>;
  generateAuthToken(): string;
}

const AddressSchema = new Schema<IUserAddress>(
  {
    name: { type: String, required: true },
    phone: { type: String, required: true },
    addressLine: { type: String, required: true },
    city: { type: String, required: true },
    state: { type: String, required: true },
    pincode: { type: String, required: true },
    isDefault: { type: Boolean, default: false },
  },
  { _id: true }
);

const UserSchema = new Schema<IUser>(
  {
    name: {
      type: String,
      required: [true, 'Please provide your full name'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters long'],
      maxlength: [60, 'Name cannot exceed 60 characters'],
    },
    email: {
      type: String,
      required: [true, 'Please provide an email address'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email address'],
    },
    passwordHash: {
      type: String,
      required: [
        function (this: IUser) {
          return !this.googleId;
        },
        'Password is required',
      ],
      select: false, // Do not return password by default in queries
    },
    googleId: {
      type: String,
      unique: true,
      sparse: true,
      select: false,
    },
    authProvider: {
      type: String,
      enum: ['local', 'google'],
      default: 'local',
    },
    role: {
      type: String,
      enum: [
        'customer',
        'admin',
        'demo_admin',
        'inventory_operator',
        'procurement_manager',
        'fulfillment_operator',
        'reports_viewer',
      ],
      default: 'customer',
      index: true,
    },
    phone: {
      type: String,
      trim: true,
    },
    addresses: [AddressSchema],
    // Product ids the customer has hearted; kept on the account so they follow the customer between devices
    wishlist: [{ type: Schema.Types.ObjectId, ref: 'Product' }],
    // Tokens issued before this moment are rejected, so a password change signs out other devices
    passwordChangedAt: { type: Date },
    // Only a SHA-256 hash of the emailed reset token is stored
    resetTokenHash: { type: String, select: false },
    resetTokenExpires: { type: Date, select: false },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, any>) {
        delete ret.passwordHash;
        delete ret.googleId;
        delete ret.resetTokenHash;
        delete ret.resetTokenExpires;
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Password comparison method
UserSchema.methods.comparePassword = async function (candidatePassword: string): Promise<boolean> {
  if (!this.passwordHash) return false;
  return bcrypt.compare(candidatePassword, this.passwordHash);
};

// Generate JWT authentication token
UserSchema.methods.generateAuthToken = function (): string {
  const secret = getJwtSecret();
  const expiresIn = process.env.JWT_EXPIRES_IN || '7d';

  return jwt.sign(
    {
      id: this._id,
      email: this.email,
      role: this.role,
    },
    secret,
    { expiresIn: expiresIn as any, jwtid: crypto.randomUUID() }
  );
};

export const User: Model<IUser> = mongoose.model<IUser>('User', UserSchema);
