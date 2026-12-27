import path from 'path';
import { fileURLToPath } from 'url';
import { getPool } from './pool.js';
import { getConfig } from '../config.js';
import { logger } from '../logger.js';
import { hashPassword } from '../auth/passwords.js';

const __filename = fileURLToPath(import.meta.url);

export async function seedDatabase(): Promise<void> {
  const pool = getPool();
  const config = getConfig();
  const client = await pool.connect();

  try {
    // Seed demo match
    await client.query(`
      INSERT INTO matches (id, name, team_a, team_b, overs_per_innings, status)
      VALUES ('demo', 'Demo Match', 'Krikbuzz Titans', 'Krikbuzz Challengers', $1, 'live')
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        team_a = EXCLUDED.team_a,
        team_b = EXCLUDED.team_b,
        overs_per_innings = EXCLUDED.overs_per_innings,
        status = EXCLUDED.status
    `, [config.SIM_OVERS_PER_INNINGS]);

    // Seed admin user
    const passwordHash = await hashPassword(config.ADMIN_PASSWORD);

    await client.query(`
      INSERT INTO users (email, name, password_hash, role)
      VALUES ($1, 'Admin', $2, 'admin')
      ON CONFLICT (email) DO UPDATE SET
        password_hash = EXCLUDED.password_hash,
        role = EXCLUDED.role
    `, [config.ADMIN_EMAIL.toLowerCase(), passwordHash]);

    logger.info('Database seeded successfully');
  } finally {
    client.release();
  }
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  seedDatabase()
    .then(() => {
      logger.info('Seed CLI complete');
      return getPool().end();
    })
    .catch((err) => {
      logger.error({ err }, 'Seed CLI failed');
      process.exit(1);
    });
}