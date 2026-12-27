import { config } from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load local untracked overrides first, then defaults from .env.test
config({ path: path.resolve(__dirname, '../.env.test.local') });
config({ path: path.resolve(__dirname, '../.env.test') });

// Fallback defaults for test environment (never override values from env/.env.test.local)
process.env.NODE_ENV ??= 'test';
process.env.DATABASE_URL ??= 'postgres://krik:krik@localhost:5432/krik_test';
process.env.JWT_SECRET ??= 'test-secret-key-that-is-at-least-32-chars-long';
process.env.ADMIN_EMAIL ??= 'admin@test.com';
process.env.ADMIN_PASSWORD ??= 'testpassword';
process.env.LLM_PROVIDER ??= 'gemini';
process.env.SIM_TICK_MS ??= '3000';
process.env.SIM_OVERS_PER_INNINGS ??= '5';
process.env.SIM_SEED ??= '42';