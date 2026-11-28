import { NextFunction, Request, Response } from 'express';
import { User } from '../models';
import { verifyKeycloakAccessToken } from '../services/keycloakTokenService';
import type { KeycloakClaims } from '../services/keycloakTokenService';

export function getBearerToken(req: Request): string | null {
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith('Bearer ')) return null;
  return authorization.slice('Bearer '.length).trim() || null;
}

export async function requireKeycloakUser(req: Request, res: Response, next: NextFunction) {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ status: 401, error: 'A Keycloak bearer token is required' });
  }

  let claims: KeycloakClaims;
  try {
    claims = await verifyKeycloakAccessToken(token);
  } catch (_error) {
    return res.status(401).json({ status: 401, error: 'The Keycloak access token is invalid or expired' });
  }

  try {
    const user = await User.findOne({ keycloakSubject: claims.sub });
    if (!user) {
      return res.status(401).json({ status: 401, error: 'Complete sign-in before using this account' });
    }
    req.keycloakClaims = claims;
    req.songlibUser = user;
    next();
  } catch (error) {
    next(error);
  }
}
