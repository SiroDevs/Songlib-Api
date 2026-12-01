import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import compression from 'compression';

import swaggerRouter from './v2/swagger';

import {
  health,
  books as booksV2,
  songs as songsV2,
  users as usersV2,
  drafts as draftsV2,
  edits as editsV2,
  listings as listingsV2,
  organisations as organisationsV2,
  reports,
} from './v2/routes';
import authV2 from './v2/routes/auth';
import deleteAccountPage from './v2/routes/deleteAccountPage';

const app = express();

// Trust the proxy so rate limiting sees real client IPs
app.set('trust proxy', 1);

const allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map((origin) => origin.trim())
  : ['*'];

app.use(
  cors({
    origin: allowedOrigins.includes('*') ? '*' : allowedOrigins,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'x-api-key', 'Authorization'],
  })
);

let connectionPromise: Promise<typeof mongoose> | null = null;

// Shares one connection attempt and allows a retry after failure
const connectDatabase = (): Promise<typeof mongoose> => {
  if (mongoose.connection.readyState === 1) return Promise.resolve(mongoose);
  if (!connectionPromise) {
    const atlasUri = process.env.ATLAS_URI?.trim();
    if (!atlasUri) return Promise.reject(new Error('Missing ATLAS_URI'));
    connectionPromise = mongoose
      .connect(atlasUri, { authSource: 'admin', serverSelectionTimeoutMS: 5000 })
      .then((connectedMongoose) => {
        console.log('MongoDB connected ...');
        return connectedMongoose;
      })
      .catch((error) => {
        connectionPromise = null;
        throw error;
      });
  }
  return connectionPromise;
};

// Start connecting at boot so the status page reflects reality
connectDatabase().catch((error: unknown) => console.error('MongoDB connection error:', error));

app.use(compression());

app.use(express.json({ limit: '50mb' }));

// Status page at the default URLs
app.use(['/', '/api'], health);

// v2 routes
app.use('/api/v2', swaggerRouter);
app.use('/api/v2/health', health);
app.use('/api/v2/auth', deleteAccountPage);
app.use('/api/v2', (_req, res, next) => {
  connectDatabase()
    .then(() => next())
    .catch((error: unknown) => {
      console.error('MongoDB connection error:', error);
      res.status(503).json({ status: 503, error: 'Database unavailable' });
    });
});
app.use('/api/v2/auth', authV2);
app.use('/api/v2/books', booksV2);
app.use('/api/v2/songs', songsV2);
app.use('/api/v2/users', usersV2);
app.use('/api/v2/drafts', draftsV2);
app.use('/api/v2/edits', editsV2);
app.use('/api/v2/listings', listingsV2);
app.use('/api/v2/organisations', organisationsV2);
app.use('/api/v2/reports', reports);

app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ status: 500, error: 'Internal server error' });
});

export default app;

if (process.env.VERCEL !== '1' && require.main === module) {
  const port = process.env.PORT || 4000;
  connectDatabase()
    .then(() => app.listen(port, () => console.log(`SongLib server running on port ${port}`)))
    .catch(() => {
      process.exitCode = 1;
    });
}
