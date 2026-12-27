import { z } from 'zod';
import { config as loadDotenv } from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load server/.env first, then repo root .env (never override existing process.env)
loadDotenv({ path: path.resolve(__dirname, '../../.env') });
loadDotenv({ path: path.resolve(__dirname, '../../../.env') });

const optionalUrl = z.preprocess(
  (v) => (v === '' ? undefined : v),
  z.string().url().optional(),
);

const envSchema = z.object({
  PORT: z.coerce.number().default(8080),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DATABASE_URL: z.string().url(),
  JWT_SECRET: z.string().min(32),
  ADMIN_EMAIL: z.string().email(),
  ADMIN_PASSWORD: z.string().min(8),
  GOOGLE_CLIENT_ID: z.string().optional(),
  LLM_PROVIDER: z.enum(['gemini', 'groq', 'openrouter']).default('gemini'),
  GEMINI_API_KEY: z.string().optional(),
  GROQ_API_KEY: z.string().optional(),
  OPENROUTER_API_KEY: z.string().optional(),
  SIM_TICK_MS: z.coerce.number().min(3000).default(3000),
  SIM_OVERS_PER_INNINGS: z.coerce.number().min(1).max(50).default(5),
  SIM_SEED: z.coerce.number().default(42),
  REDIS_URL: optionalUrl,
  STREAM_URL: optionalUrl,
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().optional(),
});

export type Config = z.infer<typeof envSchema>;

let config: Config;

export function loadConfig(): Config {
  if (config) return config;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors);
    process.exit(1);
  }
  config = parsed.data;
  return config;
}

export function getConfig(): Config {
  if (!config) return loadConfig();
  return config;
}