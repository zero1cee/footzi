import mongoose, { Schema, Document, Model } from 'mongoose';

export type AuditEntityType =
  | 'inventory'
  | 'location'
  | 'supplier'
  | 'purchase_order'
  | 'stock_transfer'
  | 'order'
  | 'return'
  | 'product'
  | 'settings'
  | 'coupon'
  | 'team';

export interface IAuditLog extends Document {
  action: string;
  entityType: AuditEntityType;
  entityId: string;
  entityNumber?: string;
  actorId?: mongoose.Types.ObjectId;
  actorEmail?: string;
  actorRole?: string;
  summary: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  createdAt: Date;
}

const AuditLogSchema = new Schema<IAuditLog>(
  {
    action: { type: String, required: true, trim: true, maxlength: 80 },
    entityType: {
      type: String,
      required: true,
      enum: [
        'inventory',
        'location',
        'supplier',
        'purchase_order',
        'stock_transfer',
        'order',
        'return',
        'product',
        'settings',
        'coupon',
        'team',
      ],
    },
    entityId: { type: String, required: true, trim: true },
    entityNumber: { type: String, trim: true },
    actorId: { type: Schema.Types.ObjectId, ref: 'User' },
    actorEmail: { type: String, trim: true, lowercase: true },
    actorRole: { type: String, trim: true },
    summary: { type: String, required: true, trim: true, maxlength: 400 },
    before: { type: Schema.Types.Mixed },
    after: { type: Schema.Types.Mixed },
    metadata: { type: Schema.Types.Mixed },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

AuditLogSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });
AuditLogSchema.index({ action: 1, createdAt: -1 });
AuditLogSchema.index({ createdAt: -1 });

export const AuditLog: Model<IAuditLog> = mongoose.model<IAuditLog>('AuditLog', AuditLogSchema);
