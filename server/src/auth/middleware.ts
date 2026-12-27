import { Request, Response, NextFunction } from 'express';
import { getPool } from '../db/pool.js';
import { extractToken, verifyToken, JWTPayload } from './jwt.js';
import { logger } from '../logger.js';

export interface AuthenticatedRequest extends Request {
  user?: JWTPayload;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractToken(req.headers.authorization);
  if (!token) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid token' });
    return;
  }

  // Verify user still exists and get current role from DB
  const pool = getPool();
  const { rows } = await pool.query(
    'SELECT id, email, role FROM users WHERE id = $1',
    [payload.userId]
  );

  if (rows.length === 0) {
    res.status(401).json({ error: 'User not found' });
    return;
  }

  req.user = {
    userId: rows[0].id,
    email: rows[0].email,
    role: rows[0].role,
  };
  next();
}

export function requireRole(...roles: ('fan' | 'admin')[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    next();
  };
}

export async function optionalAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractToken(req.headers.authorization);
  if (!token) {
    next();
    return;
  }

  const payload = verifyToken(token);
  if (!payload) {
    next();
    return;
  }

  const pool = getPool();
  const { rows } = await pool.query(
    'SELECT id, email, role FROM users WHERE id = $1',
    [payload.userId]
  );

  if (rows.length > 0) {
    req.user = {
      userId: rows[0].id,
      email: rows[0].email,
      role: rows[0].role,
    };
  }
  next();
}