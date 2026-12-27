import { Router, Response } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { getPool } from '../db/pool.js';
import { getConfig } from '../config.js';
import { hashPassword, verifyPassword } from './passwords.js';
import { generateToken, JWTPayload } from './jwt.js';
import { requireAuth, AuthenticatedRequest } from './middleware.js';
import { logger } from '../logger.js';

const router = Router();

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
  name: z.string().trim().min(1).max(100),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
});

function userResponse(user: { id: number; email: string; name: string; role: string }, token: string) {
  return {
    token,
    user: { id: user.id, email: user.email, name: user.name, role: user.role },
  };
}

router.post('/signup', async (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors });
    return;
  }

  const { email, password, name } = parsed.data;
  const lowerEmail = email.toLowerCase();
  const pool = getPool();

  try {
    const existing = await pool.query('SELECT 1 FROM users WHERE email = $1', [lowerEmail]);
    if (existing.rows.length > 0) {
      res.status(409).json({ error: 'Email already exists' });
      return;
    }

    const passwordHash = await hashPassword(password);
    const { rows } = await pool.query(
      `INSERT INTO users (email, name, password_hash, role)
       VALUES ($1, $2, $3, 'fan')
       RETURNING id, email, name, role`,
      [lowerEmail, name, passwordHash]
    );

    const payload: JWTPayload = { userId: rows[0].id, email: rows[0].email, role: rows[0].role as 'fan' | 'admin' };
    const token = generateToken(payload);

    logger.info({ userId: rows[0].id }, 'User signed up');
    res.status(201).json(userResponse(rows[0], token));
  } catch (err) {
    logger.error({ err }, 'Signup error');
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors });
    return;
  }

  const { email, password } = parsed.data;
  const lowerEmail = email.toLowerCase();
  const pool = getPool();

  const { rows } = await pool.query(
    'SELECT id, email, name, password_hash, role FROM users WHERE email = $1',
    [lowerEmail]
  );

  if (rows.length === 0 || !(await verifyPassword(password, rows[0].password_hash))) {
    res.status(401).json({ error: 'Invalid credentials' });
    return;
  }

  const payload: JWTPayload = { userId: rows[0].id, email: rows[0].email, role: rows[0].role as 'fan' | 'admin' };
  const token = generateToken(payload);

  logger.info({ userId: rows[0].id }, 'User logged in');
  res.json(userResponse(rows[0], token));
});

const googleSchema = z.object({
  credential: z.string().min(1),
});

router.post('/google', async (req, res) => {
  const parsed = googleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input' });
    return;
  }

  const { GOOGLE_CLIENT_ID } = getConfig();
  if (!GOOGLE_CLIENT_ID) {
    res.status(503).json({ error: 'Google sign-in is not configured' });
    return;
  }

  try {
    const verifyRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(parsed.data.credential)}`
    );
    if (!verifyRes.ok) {
      res.status(401).json({ error: 'Invalid Google credential' });
      return;
    }

    const info = (await verifyRes.json()) as {
      aud?: string;
      iss?: string;
      exp?: string;
      email?: string;
      email_verified?: string | boolean;
      name?: string;
    };

    const validIssuer = info.iss === 'https://accounts.google.com' || info.iss === 'accounts.google.com';
    const isVerified = info.email_verified === 'true' || info.email_verified === true;
    const isUnexpired = info.exp ? Number(info.exp) * 1000 > Date.now() : false;

    if (!info.email || info.aud !== GOOGLE_CLIENT_ID || !validIssuer || !isVerified || !isUnexpired) {
      res.status(401).json({ error: 'Google token verification failed' });
      return;
    }

    const lowerEmail = info.email.toLowerCase();
    const displayName = (info.name?.trim() || lowerEmail.split('@')[0]).slice(0, 100);
    const pool = getPool();

    const existing = await pool.query(
      'SELECT id, email, name, role FROM users WHERE email = $1',
      [lowerEmail]
    );

    let user: { id: number; email: string; name: string; role: string };
    if (existing.rows.length > 0) {
      user = existing.rows[0];
    } else {
      const randomPassword = crypto.randomBytes(32).toString('hex');
      const passwordHash = await hashPassword(randomPassword);
      const inserted = await pool.query(
        `INSERT INTO users (email, name, password_hash, role)
         VALUES ($1, $2, $3, 'fan')
         RETURNING id, email, name, role`,
        [lowerEmail, displayName, passwordHash]
      );
      user = inserted.rows[0];
    }

    const payload: JWTPayload = {
      userId: user.id,
      email: user.email,
      role: user.role as 'fan' | 'admin',
    };
    const token = generateToken(payload);

    logger.info({ userId: user.id }, 'User authenticated via Google');
    res.json(userResponse(user, token));
  } catch (err) {
    logger.error({ err }, 'Google auth error');
    res.status(500).json({ error: 'Google authentication failed' });
  }
});

router.get('/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const pool = getPool();
  const { rows } = await pool.query(
    'SELECT id, email, name, role FROM users WHERE id = $1',
    [req.user!.userId]
  );
  if (rows.length === 0) {
    res.status(401).json({ error: 'User not found' });
    return;
  }
  res.json({ user: rows[0] });
});

export default router;