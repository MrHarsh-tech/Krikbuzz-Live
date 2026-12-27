import http from 'http';
import { getConfig } from './config.js';
import { logger } from './logger.js';
import { closePool } from './db/pool.js';
import { app, initializeApp, getSimulator } from './app.js';

const config = getConfig();

const server = http.createServer(app);

async function start(): Promise<void> {
  try {
    await initializeApp(server);

    server.listen(config.PORT, () => {
      logger.info(`Server listening on port ${config.PORT}`);
    });
  } catch (err) {
    logger.error({ err }, 'Failed to start server');
    process.exit(1);
  }
}

// Graceful shutdown
async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, 'Shutting down...');

  const simulator = getSimulator();
  if (simulator) {
    simulator.stop();
  }

  server.close(async () => {
    await closePool();
    logger.info('Server closed');
    process.exit(0);
  });

  // Force close after 10s
  setTimeout(() => {
    logger.error('Forced shutdown');
    process.exit(1);
  }, 10_000);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start();