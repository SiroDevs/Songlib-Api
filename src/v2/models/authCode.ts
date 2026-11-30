import mongoose, { Schema, Document } from 'mongoose';

export interface IAuthCode extends Document {
  email: string;
  codeHash: string;
  codeExpiresAt: Date;
  attempts: number;
  sendsInWindow: number;
  windowStartedAt: Date;
  lastSentAt: Date;
  expiresAt: Date;
}

const authCodeSchema = new Schema<IAuthCode>({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  codeHash: { type: String, required: true },
  codeExpiresAt: { type: Date, required: true },
  attempts: { type: Number, default: 0 },
  sendsInWindow: { type: Number, default: 1 },
  windowStartedAt: { type: Date, default: Date.now },
  lastSentAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
});

export const AuthCode = mongoose.model<IAuthCode>('AuthCode', authCodeSchema);
