import { Router, Request, Response, NextFunction } from 'express';
import { Draft, Acounter } from '../models';
import { ResponseUtils } from '../utils/responseUtils';
import { requireKeycloakUser } from '../middleware/keycloakAuth';
import { readLimiter, writeLimiter } from '../middleware/rateLimit';

const router = Router();
router.use(requireKeycloakUser);

router.get('/', readLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const drafts = await Draft.find({ userId: req.songlibUser!.userId }).select('-_id').sort({ created: -1 });
    ResponseUtils.success(res, drafts);
  } catch (error) {
    next(error);
  }
});

router.get('/:draftId', readLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const draft = await Draft.findOne({
      draftId: parseInt(req.params.draftId),
      userId: req.songlibUser!.userId,
    }).select('-_id');
    if (!draft) return ResponseUtils.notFound(res, 'Draft not found');
    ResponseUtils.success(res, draft);
  } catch (error) {
    next(error);
  }
});

router.post('/', writeLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.body.title) return ResponseUtils.badRequest(res, 'title is required');
    const counter = await Acounter.findOneAndUpdate(
      { _id: 'drafts' },
      { $inc: { seq: 1 } },
      { new: true, upsert: true },
    );
    const draft = await Draft.create({
      draftId: counter!.seq,
      title: req.body.title,
      content: req.body.content,
      songNo: req.body.songNo,
      book: req.body.book,
      userId: req.songlibUser!.userId,
    });
    ResponseUtils.created(res, draft);
  } catch (error: any) {
    if (error.code === 11000) return ResponseUtils.conflict(res, 'Duplicate draft');
    next(error);
  }
});

router.put('/:draftId', writeLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.body.title) return ResponseUtils.badRequest(res, 'title is required');
    const updated = await Draft.findOneAndUpdate(
      { draftId: parseInt(req.params.draftId), userId: req.songlibUser!.userId },
      { title: req.body.title, content: req.body.content, songNo: req.body.songNo, book: req.body.book, updated: new Date() },
      { new: true, runValidators: true },
    );
    if (!updated) return ResponseUtils.notFound(res, 'Draft not found');
    ResponseUtils.success(res, updated);
  } catch (error) {
    next(error);
  }
});

router.delete('/:draftId', writeLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await Draft.deleteOne({ draftId: parseInt(req.params.draftId), userId: req.songlibUser!.userId });
    if (result.deletedCount === 0) return ResponseUtils.notFound(res, 'Draft not found');
    ResponseUtils.success(res, { message: 'Draft deleted successfully' });
  } catch (error) {
    next(error);
  }
});

export default router;
