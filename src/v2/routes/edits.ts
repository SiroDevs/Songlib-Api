import { Router, Request, Response, NextFunction } from 'express';
import { Edit, Acounter } from '../models';
import { ResponseUtils } from '../utils/responseUtils';
import { requireApiKeyAlways } from '../middleware/auth';
import { requireKeycloakUser } from '../middleware/keycloakAuth';
import { readLimiter, writeLimiter } from '../middleware/rateLimit';

const router = Router();

function canAccessEdit(req: Request, userId: number): boolean {
  return req.songlibUser?.role === 'admin' || req.songlibUser?.userId === userId;
}

router.get('/', requireApiKeyAlways, readLimiter, async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const edits = await Edit.find({}).select('-_id').sort({ created: -1 });
    ResponseUtils.success(res, edits);
  } catch (error) {
    next(error);
  }
});

router.get('/pending', requireApiKeyAlways, readLimiter, async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const edits = await Edit.find({ status: 'pending' }).select('-_id').sort({ created: -1 });
    ResponseUtils.success(res, edits);
  } catch (error) {
    next(error);
  }
});

router.get('/user/:userId', requireKeycloakUser, readLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = parseInt(req.params.userId);
    if (!Number.isFinite(userId)) return ResponseUtils.badRequest(res, 'Invalid userId');
    if (!canAccessEdit(req, userId)) return ResponseUtils.unauthorized(res, 'Cannot access another user');
    const edits = await Edit.find({ userId }).select('-_id').sort({ created: -1 });
    ResponseUtils.success(res, edits);
  } catch (error) {
    next(error);
  }
});

router.get('/:editId', requireKeycloakUser, readLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const edit = await Edit.findOne({ editId: parseInt(req.params.editId) }).select('-_id');
    if (!edit) return ResponseUtils.notFound(res, 'Edit not found');
    if (!canAccessEdit(req, edit.userId)) return ResponseUtils.unauthorized(res, 'Cannot access another user');
    ResponseUtils.success(res, edit);
  } catch (error) {
    next(error);
  }
});

router.post('/', requireKeycloakUser, writeLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.body.title) return ResponseUtils.badRequest(res, 'title is required');
    const counter = await Acounter.findOneAndUpdate(
      { _id: 'edits' },
      { $inc: { seq: 1 } },
      { new: true, upsert: true },
    );
    const edit = await Edit.create({
      editId: counter!.seq,
      songId: req.body.songId,
      book: req.body.book,
      songNo: req.body.songNo,
      title: req.body.title,
      content: req.body.content,
      userId: req.songlibUser!.userId,
      status: 'pending',
    });
    ResponseUtils.created(res, edit);
  } catch (error: any) {
    if (error.code === 11000) return ResponseUtils.conflict(res, 'Duplicate edit');
    next(error);
  }
});

router.put('/:editId', requireKeycloakUser, writeLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.body.title) return ResponseUtils.badRequest(res, 'title is required');
    const editId = parseInt(req.params.editId);
    const existing = await Edit.findOne({ editId, userId: req.songlibUser!.userId });
    if (!existing) return ResponseUtils.notFound(res, 'Edit not found');
    if (existing.status !== 'pending') return ResponseUtils.badRequest(res, 'Only pending edits can be updated');

    const updated = await Edit.findOneAndUpdate(
      { editId, userId: req.songlibUser!.userId },
      { title: req.body.title, content: req.body.content, status: 'pending', updated: new Date() },
      { new: true, runValidators: true },
    );
    ResponseUtils.success(res, updated);
  } catch (error: any) {
    if (error.code === 11000) return ResponseUtils.conflict(res, 'Duplicate record');
    next(error);
  }
});

router.patch('/:editId/approve', requireApiKeyAlways, writeLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const edit = await Edit.findOneAndUpdate(
      { editId: parseInt(req.params.editId) },
      { status: 'accepted', updated: new Date() },
      { new: true },
    );
    if (!edit) return ResponseUtils.notFound(res, 'Edit not found');
    ResponseUtils.success(res, { message: 'Edit approved', edit });
  } catch (error) {
    next(error);
  }
});

router.patch('/:editId/reject', requireApiKeyAlways, writeLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const updatePayload: Record<string, unknown> = { status: 'rejected', updated: new Date() };
    if (req.body?.reason) updatePayload.rejectReason = req.body.reason;
    const edit = await Edit.findOneAndUpdate({ editId: parseInt(req.params.editId) }, updatePayload, { new: true });
    if (!edit) return ResponseUtils.notFound(res, 'Edit not found');
    ResponseUtils.success(res, { message: 'Edit rejected', edit });
  } catch (error) {
    next(error);
  }
});

router.delete('/:editId', requireApiKeyAlways, writeLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await Edit.deleteOne({ editId: parseInt(req.params.editId) });
    if (result.deletedCount === 0) return ResponseUtils.notFound(res, 'Edit not found');
    ResponseUtils.success(res, { message: 'Edit deleted successfully' });
  } catch (error) {
    next(error);
  }
});

export default router;
