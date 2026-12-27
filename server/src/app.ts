import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { loadConfig } from './config.js';
import { logger } from './logger.js';
import { runMigrations, seedDatabase } from './db/migrate.js';
import { getPool } from './db/pool.js';
import authRoutes from './auth/routes.js';
import matchRoutes from './matches/routes.js';
import predictionRoutes from './predictions/routes.js';
import chatRoutes from './chat/routes.js';
import aiRoutes from './ai/routes.js';
import { RealtimeHub } from './realtime/hub.js';
import { startSimulator } from './sim/simulator.js';
import { setChatHub } from './chat/routes.js';

loadConfig();

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json());

// Request logging
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    logger.info({
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs: Date.now() - start,
    }, 'HTTP request');
  });
  next();
});

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/matches', matchRoutes);
app.use('/api/matches', predictionRoutes);
app.use('/api/matches', chatRoutes);
app.use('/api/matches', aiRoutes);

// 404 for API
app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Error handler
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  logger.error({ err }, 'Unhandled error');
  res.status(500).json({ error: 'Internal server error' });
});

let hub: RealtimeHub | null = null;
let simulator: ReturnType<typeof startSimulator> | null = null;

export async function initializeApp(server: any): Promise<void> {
  // Run migrations
  await runMigrations();
  logger.info('Migrations complete');

  // Seed database
  await seedDatabase();
  logger.info('Database seeded');

  // Initialize realtime hub
  hub = new RealtimeHub(server);
  setChatHub(hub);
  logger.info('Realtime hub initialized');

  // Start simulator for demo match
  simulator = startSimulator('demo', hub);
  // Resume from database
  await simulator.resumeFromDatabase();
  logger.info('Simulator started');

  // Serve static files in production
  const config = await import('./config.js').then(m => m.getConfig());
  if (config.NODE_ENV === 'production') {
    const path = await import('path');
    const { fileURLToPath } = await import('url');
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = path.dirname(__filename);
    const publicPath = path.join(__dirname, '../public');

    app.use(express.static(publicPath));

    // SPA fallback
    app.get('*', (_req, res) => {
      res.sendFile(path.join(publicPath, 'index.html'));
    });
  }
}

export function getHub(): RealtimeHub | null {
  return hub;
}

export function getSimulator(): ReturnType<typeof startSimulator> | null {
  return simulator;
}

export { app };