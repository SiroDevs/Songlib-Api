import { Router, Request, Response, NextFunction } from 'express';
import { SongService } from '../services/songService';
import { ResponseUtils } from '../utils/responseUtils';
import { ValidationUtils } from '../utils/validationUtils';
import { requireApiKey } from '../middleware/auth';
import { requireKeycloakUser } from '../middleware/keycloakAuth';
import { readLimiter, writeLimiter, bulkLimiter } from '../middleware/rateLimit';
import { edgeCache } from '../middleware/cache';
import { SyncService } from '../services/syncService';

const router = Router();


/**
 * GET /api/v2/songs/sync-meta?books=1,3,7
 * Tiny change-check payload: per book, the song count and last-updated time,
 * plus serverTime to use as the next `since` cursor. Must be declared before
 * `/:songId` so "sync-meta" is not parsed as an id.
 */
router.get('/sync-meta', edgeCache(120, 600), readLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const bookIds = ValidationUtils.parseIds(String(req.query.books ?? ''));
    if (bookIds.length === 0) {
      return ResponseUtils.badRequest(res, 'books query param is required, e.g. ?books=1,3,7');
    }
    if (bookIds.length > ValidationUtils.maxBooksPerRequest()) {
      return ResponseUtils.badRequest(res, ValidationUtils.tooManyBooksMessage());
    }
    ResponseUtils.success(res, await SyncService.getBookMeta(bookIds));
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/v2/songs/:songId
 * Fetch a single song by its ID.
 */
router.get('/:songId', edgeCache(300, 3600), readLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const songId = parseInt(req.params.songId as string);
    if (!ValidationUtils.isValidId(songId)) {
      return ResponseUtils.badRequest(res, 'Invalid songId');
    }

    const song = await SongService.getSongById(songId);
    if (!song) {
      return ResponseUtils.notFound(res, 'Song not found');
    }

    ResponseUtils.success(res, song);
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/v2/songs/books/:bookIds
 * Fetch songs for one or more books with pagination and delta sync.
 *
 * Query params:
 *   ?page=1          — page number (default: 1)
 *   ?limit=500        — results per page (default: 500, max: 1000)
 *   ?since=<ISODate>  — only return songs updated after this date (delta sync)
 *
 * Example:
 *   /api/v2/songs/books/1,3,7?since=2025-01-01T00:00:00Z
 */
router.get('/books/:bookIds', edgeCache(300, 3600), readLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const bookIds = ValidationUtils.parseBookIds(req.params.bookIds as string);
    if (bookIds.length === 0) {
      return ResponseUtils.badRequest(res, 'No valid book IDs provided');
    }
    if (bookIds.length > ValidationUtils.maxBooksPerRequest()) {
      return ResponseUtils.badRequest(res, ValidationUtils.tooManyBooksMessage());
    }

    const { page, limit } = ValidationUtils.parsePagination(req.query);
    const since = req.query.since as string | undefined;

    const result = await SongService.getSongsByBookIds(bookIds, { page, limit, since });

    if (result.songs.length === 0 && !since) {
      return ResponseUtils.notFound(res, 'No songs found for the specified books');
    }

    ResponseUtils.paginated(res, result.songs, result.pagination);
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/v2/songs
 * Create one song (object body) or many (array body).
 */
router.post('/', requireApiKey, bulkLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (ValidationUtils.isBulkOperation(req.body)) {
      const { createdSongs, errors } = await SongService.createMultipleSongs(req.body);
      return ResponseUtils.bulkResult(res, 'songs', createdSongs, errors, 201);
    }

    const validationError = ValidationUtils.validateSongData(req.body);
    if (validationError) {
      return ResponseUtils.badRequest(res, validationError);
    }

    const song = await SongService.createSingleSong(req.body);
    ResponseUtils.created(res, song);
  } catch (error: any) {
    if (error.code === 11000 || error.code === 'DUPLICATE_SONG') {
      return ResponseUtils.conflict(res, error.message || 'Duplicate record');
    }
    next(error);
  }
});

/**
 * PUT /api/v2/songs
 * Update one song (object body, requires songId) or many (array body).
 *
 * v1 bug fixed: v1 had two router.put("/") handlers — the second was
 * unreachable. This single handler covers both bulk and single updates.
 */
router.put('/', requireApiKey, writeLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (ValidationUtils.isBulkOperation(req.body)) {
      const { updateResults, errors } = await SongService.updateMultipleSongs(req.body);
      return ResponseUtils.bulkResult(res, 'songs', updateResults, errors);
    }

    if (!req.body.songId || !req.body.title) {
      return ResponseUtils.badRequest(res, 'songId and title are required');
    }

    const song = await SongService.updateSong(req.body.songId, req.body);
    if (!song) {
      return ResponseUtils.notFound(res, 'Song not found');
    }

    ResponseUtils.success(res, song);
  } catch (error: any) {
    if (error.code === 11000) {
      return ResponseUtils.conflict(res, 'Duplicate record');
    }
    next(error);
  }
});

/**
 * DELETE /api/v2/songs/:songId
 */
router.delete('/:songId', requireApiKey, writeLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const songId = parseInt(req.params.songId as string);
    if (!ValidationUtils.isValidId(songId)) {
      return ResponseUtils.badRequest(res, 'Invalid songId');
    }

    const result = await SongService.deleteSong(songId);
    if (result.deletedCount === 0) {
      return ResponseUtils.notFound(res, 'Song not found');
    }

    ResponseUtils.success(res, { message: 'Song deleted successfully' });
  } catch (error) {
    next(error);
  }
});

// ── Per-user likes ──────────────────────────────────────────────────────────

/**
 * POST /api/v2/songs/likes/toggle
 * Toggle a like for a user on a song. Idempotent — like again to unlike.
 * Body: { userId: number, songId: number }
 */
router.post('/likes/toggle', requireKeycloakUser, writeLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { songId } = req.body;
    const userId = req.songlibUser!.userId;
    if (!songId) return ResponseUtils.badRequest(res, 'songId is required');

    const result = await SongService.toggleLike(userId, Number(songId));
    ResponseUtils.success(res, result);
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/v2/songs/likes/:userId
 * Returns all songIds liked by a given user.
 */
router.get('/likes/:userId', requireKeycloakUser, readLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = parseInt(req.params.userId as string);
    if (!ValidationUtils.isValidId(userId)) {
      return ResponseUtils.badRequest(res, 'Invalid userId');
    }
    if (userId !== req.songlibUser!.userId && req.songlibUser!.role !== 'admin') {
      return ResponseUtils.unauthorized(res, 'Cannot access another user');
    }

    const songIds = await SongService.getLikedSongIds(userId);
    ResponseUtils.success(res, { userId, likedSongIds: songIds });
  } catch (error) {
    next(error);
  }
});

export default router;
