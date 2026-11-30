import { NextFunction, Request, Response } from 'express';
import { User } from '../models';
import { verifyAccessToken } from '../services/tokenService';

// Extracts the bearer token from the Authorization header
export function getBearerToken(req: Request): string | null {
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith('Bearer ')) return null;
  return authorization.slice('Bearer '.length).trim() || null;
}

// Requires a valid access token and loads the user onto the request
export async function requireUser(req: Request, res: Response, next: NextFunction) {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ status: 401, code: 'missing_token', error: 'A bearer token is required' });
  }

  let userId: number;
  try {
    userId = await verifyAccessToken(token);
  } catch (_error) {
    return res.status(401).json({ status: 401, code: 'invalid_token', error: 'The access token is invalid or expired' });
  }

  try {
    const user = await User.findOne({ userId });
    if (!user) {
      return res.status(401).json({ status: 401, code: 'invalid_token', error: 'This account no longer exists' });
    }
    req.songlibUser = user;
    next();
  } catch (error) {
    next(error);
  }
}
