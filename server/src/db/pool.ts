import pg from 'pg';
import { getConfig } from '../config.js';
import { logger } from '../logger.js';

const { Pool } = pg;

let pool: pg.Pool;

function buildPoolConfig(databaseUrl: string): pg.PoolConfig {
  const url = new URL(databaseUrl);
  const host = url.hostname.toLowerCase();
  const sslMode = url.searchParams.get('sslmode')?.toLowerCase();
  const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1';

  const poolConfig: pg.PoolConfig = {
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  };

  if (sslMode === 'disable') {
    poolConfig.connectionString = databaseUrl;
    poolConfig.ssl = false;
  } else if (!isLocal || sslMode === 'require' || sslMode === 'no-verify') {
    // Remove sslmode from URL so pg-connection-string doesn't override rejectUnauthorized
    url.searchParams.delete('sslmode');
    poolConfig.connectionString = url.toString();
    poolConfig.ssl = { rejectUnauthorized: false };
  } else {
    poolConfig.connectionString = databaseUrl;
  }

  return poolConfig;
}

export function getPool(): pg.Pool {
  if (pool) return pool;
  const config = getConfig();
  pool = new Pool(buildPoolConfig(config.DATABASE_URL));

  pool.on('error', (err) => {
    logger.error({ err }, 'Unexpected database pool error');
  });

  logger.info('Database pool created');
  return pool;
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    logger.info('Database pool closed');
  }
}