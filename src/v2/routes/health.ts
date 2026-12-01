import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';

const router = Router();

const connectionStateLabel: Record<number, string> = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

// Reports server and database status for monitors and the root status page
router.get('/', (_req: Request, res: Response) => {
  const databaseState = mongoose.connection.readyState;
  const databaseStatus = connectionStateLabel[databaseState] ?? 'unknown';
  const isHealthy = databaseState === 1;

  res.status(isHealthy ? 200 : 503).json({
    status: isHealthy ? 200 : 503,
    api: 'v2',
    server: 'ok',
    database: databaseStatus,
    docs: '/api/v2',
    timestamp: new Date().toISOString(),
    uptime: Math.floor(process.uptime()),
  });
});

export default router;
