import { createHash, randomBytes, randomUUID } from 'crypto';
import { SignJWT, jwtVerify } from 'jose';
import { RefreshToken, User } from '../models';
import { AuthError } from '../utils/authError';
import { getAuthSecret } from '../config/authConfig';

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const REFRESH_TOKEN_TTL_MS = 60 * 24 * 60 * 60 * 1000;
const REFRESH_REUSE_GRACE_MS = 30 * 1000;
const TOKEN_ISSUER = 'songlib-api';
const TOKEN_AUDIENCE = 'songlib-app';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

// Hashes a refresh token for storage
function hashToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

// Encodes the signing secret for jose
function signingKey(): Uint8Array {
  return new TextEncoder().encode(getAuthSecret());
}

// Signs a short-lived access token for the user
async function signAccessToken(userId: number): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(userId))
    .setIssuer(TOKEN_ISSUER)
    .setAudience(TOKEN_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(signingKey());
}

// Verifies an access token and returns the user id it was issued to
export async function verifyAccessToken(token: string): Promise<number> {
  const { payload } = await jwtVerify(token, signingKey(), {
    issuer: TOKEN_ISSUER,
    audience: TOKEN_AUDIENCE,
    algorithms: ['HS256'],
  });
  const userId = Number(payload.sub);
  if (!Number.isInteger(userId)) throw new Error('Token subject is invalid');
  return userId;
}

// Issues an access token and a new refresh token in the given family
export async function issueTokenPair(userId: number, familyId: string = randomUUID()): Promise<TokenPair> {
  const refreshToken = randomBytes(48).toString('base64url');
  await RefreshToken.create({
    tokenHash: hashToken(refreshToken),
    userId,
    familyId,
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
  });
  return { accessToken: await signAccessToken(userId), refreshToken, expiresIn: ACCESS_TOKEN_TTL_SECONDS };
}

// Builds the error returned for any unusable refresh token
function invalidRefreshToken(): AuthError {
  return new AuthError('invalid_refresh_token', 401, 'The refresh token is invalid or has expired');
}

// Swaps a refresh token for a new pair, revoking the family if an old token is replayed
export async function rotateRefreshToken(rawToken: string): Promise<TokenPair> {
  const stored = await RefreshToken.findOne({ tokenHash: hashToken(rawToken) });
  const now = Date.now();
  if (!stored || stored.revokedAt || stored.expiresAt.getTime() <= now) throw invalidRefreshToken();

  if (stored.rotatedAt) {
    const withinGrace = now - stored.rotatedAt.getTime() < REFRESH_REUSE_GRACE_MS;
    if (!withinGrace) {
      await RefreshToken.updateMany({ familyId: stored.familyId }, { revokedAt: new Date() });
      throw invalidRefreshToken();
    }
  } else {
    await RefreshToken.updateOne({ _id: stored._id }, { rotatedAt: new Date() });
  }

  if (!(await User.exists({ userId: stored.userId }))) throw invalidRefreshToken();
  return issueTokenPair(stored.userId, stored.familyId);
}

// Revokes every token in the same sign-in family as the given refresh token
export async function revokeRefreshFamily(rawToken: string): Promise<void> {
  const stored = await RefreshToken.findOne({ tokenHash: hashToken(rawToken) });
  if (stored) await RefreshToken.updateMany({ familyId: stored.familyId }, { revokedAt: new Date() });
}
