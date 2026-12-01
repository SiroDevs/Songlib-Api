import { Request, Response, NextFunction } from 'express';

function authorizeApiKey(req: Request, res: Response, next: NextFunction) {
  const apiKey = process.env.SONGLIB_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      status: 500,
      error: 'Server misconfigured: SONGLIB_API_KEY environment variable is not set',
    });
  }

  const providedKey = req.headers['x-api-key'];
  if (!providedKey || providedKey !== apiKey) {
    return res.status(401).json({ status: 401, error: 'Unauthorized: missing or invalid API key' });
  }
  next();
}

export function requireApiKey(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  return authorizeApiKey(req, res, next);
}

export function requireApiKeyAlways(req: Request, res: Response, next: NextFunction) {
  return authorizeApiKey(req, res, next);
}
