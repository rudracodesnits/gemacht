import { artwork } from './artwork';

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import type { MusicRecognitionProvider } from './types';
import { createRecognizeRouter } from './routes/recognize.js';

export function createApp(provider: MusicRecognitionProvider) {
  const CLIENT_ORIGIN = process.env['CLIENT_ORIGIN'] ?? 'http://localhost:5173';

  if (
    new URL(CLIENT_ORIGIN).origin !== CLIENT_ORIGIN ||
    (process.env.NODE_ENV === 'production' &&
      !CLIENT_ORIGIN.startsWith('https://'))
  )
    throw Error('Invalid CLIENT_ORIGIN');
  const app = express();
  if (process.env.TRUST_PROXY === 'loopback')
    app.set('trust proxy', 'loopback');
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          mediaSrc: ["'self'", 'blob:'],
          imgSrc: [
            "'self'",
            'https://i.scdn.co',
            'https://coverartarchive.org',
            'https://*.archive.org',
          ],
        },
      },
    }),
  );
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.headers.origin && req.headers.origin !== CLIENT_ORIGIN) {
      res.status(403).json({ status: 'error', message: 'Origin denied' });
      return;
    }
    next();
  });

  // CORS — only allow the configured client origin
  app.use(
    cors({
      origin: CLIENT_ORIGIN,
      methods: ['POST', 'GET'],
      allowedHeaders: ['Content-Type', 'X-Allow-ACRCloud'],
      maxAge: 86400,
    }),
  );

  // Rate limiting on recognition endpoint
  const recognizeLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: 15, // 15 requests per minute
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      requests: 0,
      code: 'rate',
      status: 'error',
      result: null,
      message:
        'Too many recognition requests. Please wait a moment and try again.',
    },
  });

  // Routes
  app.use('/api/recognize', recognizeLimiter, createRecognizeRouter(provider));

  if (process.env.MUSICBRAINZ_CONTACT)
    app.get('/api/artwork', artwork(process.env.MUSICBRAINZ_CONTACT));
  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      availability: 'configured',
      provider: provider.name,
      fallback:
        provider.name === 'hybrid' &&
        process.env.RECOGNITION_FALLBACK === 'acrcloud',
      artwork: !!process.env.MUSICBRAINZ_CONTACT,
    });
  });

  return app;
}
