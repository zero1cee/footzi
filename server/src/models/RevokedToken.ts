import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IRevokedToken extends Document {
  jti: string;
  expiresAt: Date;
}

const RevokedTokenSchema = new Schema<IRevokedToken>(
  {
    jti: { type: String, required: true, unique: true, index: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false }
);

// MongoDB automatically purges revoked token records once the JWT itself has expired
RevokedTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RevokedToken: Model<IRevokedToken> = mongoose.model<IRevokedToken>(
  'RevokedToken',
  RevokedTokenSchema
);
