import { Router, Response } from 'express';
import { z } from 'zod';
import { requireAuth, AuthenticatedRequest, optionalAuth } from '../auth/middleware.js';
import { checkRateLimit } from './rateLimit.js';
import { moderateMessage } from './moderation.js';
import { getPool } from '../db/pool.js';
import { logger } from '../logger.js';
import type { RealtimeHub } from '../realtime/hub.js';

// This will be set by the main app
let hubInstance: RealtimeHub | null = null;

export function setChatHub(hub: RealtimeHub): void {
  hubInstance = hub;
}

const router = Router();

const chatSchema = z.object({
  text: z.string().min(1).max(280),
});

router.post('/:id/chat', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors });
      return;
    }

    const { text } = parsed.data;
    const userId = req.user!.userId;

    // Rate limit
    const rateLimit = checkRateLimit(userId);
    if (!rateLimit.allowed) {
      res.set('Retry-After', String(rateLimit.retryAfter || 10));
      res.status(429).json({ error: 'Rate limited', retryAfter: rateLimit.retryAfter });
      return;
    }

    // Moderation
    const modResult = await moderateMessage(text);
    if (!modResult.allowed) {
      res.status(422).json({ error: 'blocked', reason: modResult.reason });
      return;
    }

    // Persist
    const pool = getPool();
    const { rows } = await pool.query(
      `INSERT INTO chat_messages (match_id, user_id, text)
       VALUES ($1, $2, $3)
       RETURNING id, match_id, user_id, text, ts`,
      [req.params.id, userId, text]
    );

    const message = rows[0];

    // Get user name
    const { rows: userRows } = await pool.query(
      `SELECT COALESCE(NULLIF(NULLIF(TRIM(name), ''), 'Unknown'), SPLIT_PART(email, '@', 1)) AS name FROM users WHERE id = $1`,
      [userId]
    );
    const userName = userRows[0]?.name || 'Fan';

    // Broadcast
    if (hubInstance) {
      hubInstance.broadcast(req.params.id, {
        type: 'chat',
        id: message.id,
        userName,
        text: message.text,
        ts: message.ts.toISOString(),
      });
    }

    res.status(201).json({ message });
  } catch (err) {
    logger.error({ err }, 'Error posting chat message');
    res.status(500).json({ error: 'Internal server error' });
  }
});

const historyQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

router.get('/:id/chat', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = historyQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid query', details: parsed.error.flatten().fieldErrors });
      return;
    }

    const { limit } = parsed.data;
    const pool = getPool();

    const { rows } = await pool.query(
      `SELECT cm.id, cm.user_id, u.name as user_name, cm.text, cm.ts
       FROM chat_messages cm
       JOIN users u ON cm.user_id = u.id
       WHERE cm.match_id = $1
       ORDER BY cm.ts DESC
       LIMIT $2`,
      [req.params.id, limit]
    );

    res.json({
      messages: rows.reverse().map(r => ({
        id: r.id,
        userId: r.user_id,
        userName: r.user_name,
        text: r.text,
        ts: r.ts.toISOString(),
      })),
    });
  } catch (err) {
    logger.error({ err }, 'Error fetching chat history');
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;