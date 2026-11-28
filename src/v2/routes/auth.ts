import { Router, Request, Response, NextFunction } from 'express';
import { User, Acounter } from '../models';
import { writeLimiter } from '../middleware/rateLimit';
import { getBearerToken } from '../middleware/keycloakAuth';
import { verifyKeycloakAccessToken } from '../services/keycloakTokenService';
import type { KeycloakClaims } from '../services/keycloakTokenService';

const router = Router();

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function makeUsername(claims: KeycloakClaims): string {
  const source = claims.preferred_username || claims.email?.split('@')[0] || claims.name || 'song_user';
  const base = source.toLowerCase().replace(/[^a-z0-9._-]/g, '_').replace(/^_+|_+$/g, '').slice(0, 78) || 'song_user';
  const suffix = claims.sub.replace(/[^a-z0-9]/gi, '').slice(-12) || 'account';
  return `${base}_${suffix}`.slice(0, 100);
}

async function findExistingUser(claims: KeycloakClaims) {
  const bySubject = await User.findOne({ keycloakSubject: claims.sub });
  if (bySubject) return bySubject;
  if (!claims.email || claims.email_verified !== true) return null;
  return User.findOne({ email: new RegExp(`^${escapeRegex(claims.email.trim())}$`, 'i') });
}

async function createUser(claims: KeycloakClaims) {
  const counter = await Acounter.findOneAndUpdate(
    { _id: 'users' },
    { $inc: { seq: 1 } },
    { new: true, upsert: true },
  );
  const userData: Record<string, unknown> = {
    userId: counter!.seq,
    username: makeUsername(claims),
    keycloakSubject: claims.sub,
    role: 'user',
    name: claims.name || claims.preferred_username || '',
    photoUrl: claims.picture || '',
    lastseen: new Date(),
  };
  if (claims.email && claims.email_verified === true) {
    userData.email = claims.email.trim().toLowerCase();
  }
  return User.create(userData);
}

async function resolveUser(claims: KeycloakClaims) {
  let user = await findExistingUser(claims);
  if (!user) {
    try {
      return await createUser(claims);
    } catch (error: any) {
      if (error.code === 11000) {
        user = await User.findOne({ keycloakSubject: claims.sub });
        if (user) return user;
      }
      throw error;
    }
  }

  if (user.keycloakSubject && user.keycloakSubject !== claims.sub) {
    throw new Error('This verified email is already linked to a different Keycloak account');
  }
  user.keycloakSubject = claims.sub;
  user.lastseen = new Date();
  if (!user.name && claims.name) user.name = claims.name;
  if (!user.photoUrl && claims.picture) user.photoUrl = claims.picture;
  return user.save();
}

router.post('/session', writeLimiter, async (req: Request, res: Response, next: NextFunction) => {
  const token = getBearerToken(req);
  if (!token) return res.status(401).json({ status: 401, error: 'A Keycloak bearer token is required' });

  let claims: KeycloakClaims;
  try {
    claims = await verifyKeycloakAccessToken(token);
  } catch (_error) {
    return res.status(401).json({ status: 401, error: 'The Keycloak access token is invalid or expired' });
  }

  try {
    const user = await resolveUser(claims);
    const response = user.toObject() as Record<string, unknown>;
    delete response._id;
    delete response.keycloakSubject;
    delete response.googleId;
    res.status(200).json(response);
  } catch (error: any) {
    if (error.message?.includes('already linked')) {
      return res.status(409).json({ status: 409, error: error.message });
    }
    next(error);
  }
});

export default router;
