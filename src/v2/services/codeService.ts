import { createHmac, randomInt } from 'crypto';
import { AuthCode } from '../models';
import type { IAuthCode } from '../models/authCode';
import { AuthError } from '../utils/authError';
import { getAuthSecret } from '../config/authConfig';
import { sendSignInCode } from './emailService';

const CODE_LENGTH = 6;
const CODE_TTL_MINUTES = 10;
const MAX_VERIFY_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = 60 * 1000;
const SEND_WINDOW_MS = 60 * 60 * 1000;
const MAX_SENDS_PER_WINDOW = 5;

interface SendWindow {
  sendsInWindow: number;
  windowStartedAt: Date;
}

// Generates a zero-padded random numeric code
function generateCode(): string {
  return randomInt(0, 10 ** CODE_LENGTH).toString().padStart(CODE_LENGTH, '0');
}

// Hashes a code together with its email so stored values are useless on their own
function hashCode(email: string, code: string): string {
  return createHmac('sha256', getAuthSecret()).update(`otp:${email}:${code}`).digest('hex');
}

// True when this email is the store-review account with a fixed code
function isReviewAccount(email: string): boolean {
  const reviewEmail = process.env.REVIEW_EMAIL?.trim().toLowerCase();
  return Boolean(reviewEmail && process.env.REVIEW_CODE && reviewEmail === email);
}

// Applies the cooldown and hourly send limits, returning the updated window
function nextSendWindow(existing: IAuthCode | null, now: Date): SendWindow {
  const windowEnded = !existing || now.getTime() - existing.windowStartedAt.getTime() >= SEND_WINDOW_MS;
  if (windowEnded) return { sendsInWindow: 1, windowStartedAt: now };

  if (now.getTime() - existing.lastSentAt.getTime() < RESEND_COOLDOWN_MS) {
    throw new AuthError('rate_limited', 429, 'Please wait a minute before requesting another code');
  }
  if (existing.sendsInWindow >= MAX_SENDS_PER_WINDOW) {
    throw new AuthError('rate_limited', 429, 'Too many codes requested. Try again later');
  }
  return { sendsInWindow: existing.sendsInWindow + 1, windowStartedAt: existing.windowStartedAt };
}

// Creates a fresh code for the email and sends it
export async function issueCode(email: string): Promise<void> {
  const now = new Date();
  const sendWindow = nextSendWindow(await AuthCode.findOne({ email }), now);
  const isReview = isReviewAccount(email);
  const code = isReview ? (process.env.REVIEW_CODE as string) : generateCode();

  await AuthCode.findOneAndUpdate(
    { email },
    {
      codeHash: hashCode(email, code),
      codeExpiresAt: new Date(now.getTime() + CODE_TTL_MINUTES * 60 * 1000),
      attempts: 0,
      sendsInWindow: sendWindow.sendsInWindow,
      windowStartedAt: sendWindow.windowStartedAt,
      lastSentAt: now,
      expiresAt: new Date(sendWindow.windowStartedAt.getTime() + SEND_WINDOW_MS),
    },
    { upsert: true },
  );

  if (isReview) return;
  try {
    await sendSignInCode(email, code, CODE_TTL_MINUTES);
  } catch (error) {
    console.error('Failed to send sign-in email:', error);
    throw new AuthError('send_failed', 502, 'Could not send the sign-in email. Try again later');
  }
}

// Checks a code and burns it on success so it can only be used once
export async function verifyCode(email: string, code: string): Promise<void> {
  const now = new Date();
  const consumed = await AuthCode.findOneAndUpdate(
    {
      email,
      codeHash: hashCode(email, code),
      codeExpiresAt: { $gt: now },
      attempts: { $lt: MAX_VERIFY_ATTEMPTS },
    },
    { $set: { codeExpiresAt: new Date(0) } },
  );
  if (consumed) return;

  const live = await AuthCode.findOneAndUpdate(
    { email, codeExpiresAt: { $gt: now } },
    { $inc: { attempts: 1 } },
    { new: true },
  );
  if (live && live.attempts >= MAX_VERIFY_ATTEMPTS) {
    throw new AuthError('too_many_attempts', 429, 'Too many wrong attempts. Request a new code');
  }
  throw new AuthError('invalid_code', 401, 'The code is invalid or has expired');
}
