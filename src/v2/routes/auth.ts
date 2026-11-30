import { Router, Request, Response, NextFunction } from 'express';
import { authLimiter } from '../middleware/rateLimit';
import { requireUser } from '../middleware/userAuth';
import { issueCode, verifyCode } from '../services/codeService';
import { issueTokenPair, rotateRefreshToken, revokeRefreshFamily } from '../services/tokenService';
import { deleteUserAccount, findOrCreateUserByEmail, toPublicUser } from '../services/userService';
import { AuthError } from '../utils/authError';

const router = Router();

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_EMAIL_LENGTH = 254;
const CODE_PATTERN = /^\d{6}$/;
const RESEND_COOLDOWN_SECONDS = 60;

// Validates and normalises an email from a request body
function parseEmail(value: unknown): string {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!email || email.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(email)) {
    throw new AuthError('invalid_email', 400, 'A valid email address is required');
  }
  return email;
}

// Turns an AuthError into a JSON response, passing anything else on
function handleError(error: unknown, res: Response, next: NextFunction) {
  if (error instanceof AuthError) {
    return res.status(error.status).json({ status: error.status, code: error.code, error: error.message });
  }
  next(error);
}

router.post('/request-code', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    await issueCode(parseEmail(req.body?.email));
    res.status(200).json({ status: 200, retryAfterSeconds: RESEND_COOLDOWN_SECONDS });
  } catch (error) {
    handleError(error, res, next);
  }
});

router.post('/verify-code', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const email = parseEmail(req.body?.email);
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!CODE_PATTERN.test(code)) throw new AuthError('invalid_code', 401, 'The code is invalid or has expired');

    await verifyCode(email, code);
    const user = await findOrCreateUserByEmail(email);
    const tokens = await issueTokenPair(user.userId);
    res.status(200).json({ ...tokens, user: toPublicUser(user) });
  } catch (error) {
    handleError(error, res, next);
  }
});

router.post('/refresh', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const refreshToken = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : '';
    res.status(200).json(await rotateRefreshToken(refreshToken));
  } catch (error) {
    handleError(error, res, next);
  }
});

router.post('/logout', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (typeof req.body?.refreshToken === 'string') await revokeRefreshFamily(req.body.refreshToken);
    res.status(200).json({ status: 200 });
  } catch (error) {
    next(error);
  }
});

router.get('/me', requireUser, authLimiter, (req: Request, res: Response) => {
  res.status(200).json(toPublicUser(req.songlibUser!));
});

router.delete('/account', requireUser, authLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    await deleteUserAccount(req.songlibUser!);
    res.status(200).json({ status: 200, message: 'Account deleted' });
  } catch (error) {
    next(error);
  }
});

export default router;
