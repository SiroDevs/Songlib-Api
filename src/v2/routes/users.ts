import { Router, Request, Response, NextFunction } from 'express';
import { User, Acounter } from '../models';
import { ResponseUtils } from '../utils/responseUtils';
import { requireApiKey, requireApiKeyAlways } from '../middleware/auth';
import { requireKeycloakUser } from '../middleware/keycloakAuth';
import { readLimiter, writeLimiter } from '../middleware/rateLimit';

const router = Router();

function canAccessUser(req: Request, userId: number): boolean {
  return req.songlibUser?.role === 'admin' || req.songlibUser?.userId === userId;
}

router.get('/', requireApiKeyAlways, readLimiter, async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const users = await User.find({}).select('-_id -keycloakSubject -googleId');
    ResponseUtils.success(res, users);
  } catch (error) {
    next(error);
  }
});

router.get('/:userId', requireKeycloakUser, readLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = parseInt(req.params.userId as string);
    if (!Number.isFinite(userId)) return ResponseUtils.badRequest(res, 'Invalid userId');
    if (!canAccessUser(req, userId)) return ResponseUtils.unauthorized(res, 'Cannot access another user');

    const user = await User.findOne({ userId }).select('-_id -keycloakSubject -googleId');
    if (!user) return ResponseUtils.notFound(res, 'User not found');
    ResponseUtils.success(res, user);
  } catch (error) {
    next(error);
  }
});

router.post('/', requireApiKey, writeLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.body.username) return ResponseUtils.badRequest(res, 'username is required');

    const counter = await Acounter.findOneAndUpdate(
      { _id: 'users' },
      { $inc: { seq: 1 } },
      { new: true, upsert: true },
    );
    const { username, email, name, phone, photoUrl, bio, selectedBooks } = req.body;
    const user = await User.create({
      userId: counter!.seq,
      username,
      email,
      name,
      phone,
      photoUrl,
      bio,
      selectedBooks,
    });
    ResponseUtils.created(res, user);
  } catch (error: any) {
    if (error.code === 11000) return ResponseUtils.conflict(res, 'Duplicate user record');
    next(error);
  }
});

router.put('/:userId', requireKeycloakUser, writeLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = parseInt(req.params.userId as string);
    if (!Number.isFinite(userId)) return ResponseUtils.badRequest(res, 'Invalid userId');
    if (!canAccessUser(req, userId)) return ResponseUtils.unauthorized(res, 'Cannot update another user');

    const updated = await User.findOneAndUpdate(
      { userId },
      { selectedBooks: req.body.selectedBooks, updated: new Date() },
      { new: true, runValidators: true },
    ).select('-_id -keycloakSubject -googleId');
    if (!updated) return ResponseUtils.notFound(res, 'User not found');
    ResponseUtils.success(res, updated);
  } catch (error) {
    next(error);
  }
});

router.delete('/:userId', requireApiKeyAlways, writeLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const deleted = await User.findOneAndDelete({ userId: parseInt(req.params.userId as string) });
    if (!deleted) return ResponseUtils.notFound(res, 'User not found');
    ResponseUtils.success(res, { message: 'User deleted successfully' });
  } catch (error) {
    next(error);
  }
});

export default router;
