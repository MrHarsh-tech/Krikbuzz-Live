import { Router, Response } from 'express';
import { z } from 'zod';
import { requireAuth, AuthenticatedRequest } from '../auth/middleware.js';
import { askMatch } from './ask.js';
import { logger } from '../logger.js';

const router = Router();

const askSchema = z.object({
  question: z.string().min(1).max(500),
});

// Simple in-memory rate limiter for /ask (10 per minute per user)
const askRateLimits = new Map<number, { count: number; resetAt: number }>();
const ASK_WINDOW_MS = 60_000;
const ASK_MAX = 10;

function checkAskRateLimit(userId: number): boolean {
  const now = Date.now();
  const entry = askRateLimits.get(userId);

  if (!entry || now > entry.resetAt) {
    askRateLimits.set(userId, { count: 1, resetAt: now + ASK_WINDOW_MS });
    return true;
  }

  if (entry.count >= ASK_MAX) {
    return false;
  }

  entry.count++;
  return true;
}

router.post('/:id/ask', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = askSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors });
      return;
    }

    const userId = req.user!.userId;

    if (!checkAskRateLimit(userId)) {
      res.status(429).json({ error: 'Rate limited. Try again in a minute.' });
      return;
    }

    const { question } = parsed.data;
    const answer = await askMatch(req.params.id, question);

    res.json({ answer });
  } catch (err) {
    logger.error({ err }, 'Error in /ask');
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;