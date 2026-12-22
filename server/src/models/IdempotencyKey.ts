import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IIdempotencyKey extends Document {
  scope: string;
  key: string;
  status: 'processing' | 'completed';
  response?: unknown;
  createdAt: Date;
}

const IdempotencyKeySchema = new Schema<IIdempotencyKey>(
  {
    scope: { type: String, required: true, trim: true },
    key: { type: String, required: true, trim: true },
    status: { type: String, enum: ['processing', 'completed'], default: 'processing' },
    response: { type: Schema.Types.Mixed },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

IdempotencyKeySchema.index({ scope: 1, key: 1 }, { unique: true });
IdempotencyKeySchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

export const IdempotencyKey: Model<IIdempotencyKey> = mongoose.model<IIdempotencyKey>(
  'IdempotencyKey',
  IdempotencyKeySchema
);

/**
 * Runs an operation at most once per (scope, key). If a concurrent or duplicate call arrives
 * with the same idempotency key, it either returns the recorded result or rejects with a
 * clean conflict error instead of executing the mutation twice.
 */
const PROCESSING_LEASE_MS = 60 * 1000;

export async function withIdempotency<T>(
  scope: string,
  key: string | undefined,
  work: () => Promise<T>
): Promise<{ result: T; replayed: boolean }> {
  const cleanKey = key?.trim();
  if (!cleanKey) {
    return { result: await work(), replayed: false };
  }

  try {
    await IdempotencyKey.create({ scope, key: cleanKey, status: 'processing' });
  } catch (err: any) {
    if (err?.code !== 11000) throw err;

    // Wait briefly if a concurrent sibling is mid-flight
    for (let attempt = 0; attempt < 8; attempt++) {
      const existing = await IdempotencyKey.findOne({ scope, key: cleanKey }).lean();
      if (!existing) break;
      if (existing.status === 'completed') {
        return { result: existing.response as T, replayed: true };
      }
      // If a previous worker crashed and left a 'processing' key past the lease window, reclaim it atomically
      const ageMs = Date.now() - new Date(existing.createdAt).getTime();
      if (ageMs > PROCESSING_LEASE_MS) {
        const reclaimed = await IdempotencyKey.findOneAndUpdate(
          { _id: existing._id, status: 'processing', createdAt: existing.createdAt },
          { $set: { createdAt: new Date() } },
          { returnDocument: 'after' }
        );
        if (reclaimed) {
          return runAndCompleteIdempotency(scope, cleanKey, work);
        }
      }
      await new Promise((r) => setTimeout(r, 40));
    }

    const latest = await IdempotencyKey.findOne({ scope, key: cleanKey }).lean();
    if (latest?.status === 'completed') {
      return { result: latest.response as T, replayed: true };
    }
    throw new Error('This request is already being processed. Please wait and refresh.');
  }

  return runAndCompleteIdempotency(scope, cleanKey, work);
}

async function runAndCompleteIdempotency<T>(
  scope: string,
  cleanKey: string,
  work: () => Promise<T>
): Promise<{ result: T; replayed: boolean }> {
  try {
    const result = await work();
    await IdempotencyKey.updateOne(
      { scope, key: cleanKey },
      { $set: { status: 'completed', response: JSON.parse(JSON.stringify(result)) } }
    );
    return { result, replayed: false };
  } catch (err) {
    // Release key if the work failed so the caller can correct inputs and retry
    await IdempotencyKey.deleteOne({ scope, key: cleanKey, status: 'processing' }).catch(() => {});
    throw err;
  }
}
