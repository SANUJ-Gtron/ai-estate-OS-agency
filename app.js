import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { query } from './db/pool.js';
import { loadSession } from './middleware/auth.js';
import authRoutes from './routes/auth.js';
import apiRoutes from './routes/api.js';
import publicRoutes from './routes/public.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIST = path.resolve(__dirname, '../frontend/dist');

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(helmet({
    contentSecurityPolicy: false // Inline styles used by server-rendered contract/unsubscribe pages
  }));

  app.use(cookieParser());
  app.use(express.json({
    limit: '1mb',
    verify: (req, _res, buf) => {
      req.rawBody = buf.toString('utf8');
    }
  }));

  app.use('/api', rateLimit({
    windowMs: 60 * 1000,
    limit: 240,
    standardHeaders: true,
    legacyHeaders: false
  }));

  // Health check (public)
  app.get('/api/health', async (_req, res) => {
    try {
      await query('SELECT 1');
      res.json({ ok: true, version: '4.0.0', db: 'connected' });
    } catch (err) {
      res.status(503).json({ ok: false, version: '4.0.0', db: 'disconnected', error: err.message });
    }
  });

  // Public contracts, unsubscribe, webhooks, cron, web chat
  app.use(publicRoutes);

  // Authenticated session routes
  app.use(loadSession);
  app.use('/api/auth', authRoutes);
  app.use('/api', apiRoutes);

  // Serve built frontend if present
  if (fs.existsSync(FRONTEND_DIST)) {
    app.use(express.static(FRONTEND_DIST, { maxAge: '1h', index: false }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/contract/') || req.path.startsWith('/unsubscribe')) {
        return next();
      }
      res.sendFile(path.join(FRONTEND_DIST, 'index.html'));
    });
  }

  // Centralized error handler
  app.use((err, _req, res, _next) => {
    const status = Number(err.status) || 500;
    if (status >= 500) console.error('Unhandled API error:', err);
    res.status(status).json({ error: err.message || 'Internal server error' });
  });

  return app;
}
