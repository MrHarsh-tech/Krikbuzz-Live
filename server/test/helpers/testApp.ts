import { createServer } from 'http';
import { app, initializeApp, getHub, getSimulator } from '../../src/app.js';
import { getPool } from '../../src/db/pool.js';
import { runMigrations, seedDatabase } from '../../src/db/migrate.js';

let testServer: ReturnType<typeof createServer>;
let baseUrl: string;

export async function setupTestApp(): Promise<string> {
  // Run migrations on test database
  await runMigrations();
  await seedDatabase();

  // Create HTTP server
  testServer = createServer(app);

  await new Promise<void>((resolve) => {
    testServer.listen(0, () => {
      const addr = testServer.address();
      const port = typeof addr === 'object' && addr ? addr.port : 8080;
      baseUrl = `http://localhost:${port}`;
      resolve();
    });
  });

  await initializeApp(testServer);
  return baseUrl;
}

export async function teardownTestApp(): Promise<void> {
  const simulator = getSimulator();
  if (simulator) {
    simulator.stop();
  }
  const hub = getHub();
  if (hub) {
    hub.shutdown();
  }
  if (testServer) {
    await new Promise<void>((resolve) => testServer.close(() => resolve()));
  }
  const pool = getPool();
  await pool.end();
}

export function getBaseUrl(): string {
  return baseUrl;
}

export async function clearDatabase(): Promise<void> {
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query(`
      TRUNCATE balls, predictions, chat_messages, innings_summaries, users, matches RESTART IDENTITY CASCADE
    `);
    await seedDatabase();
  } finally {
    client.release();
  }
}