import { Router, Response } from 'express';
import { z } from 'zod';
import * as service from './service.js';
import { serializeBallRow } from './serialize.js';
import { requireAuth, AuthenticatedRequest } from '../auth/middleware.js';
import { getSimulator } from '../app.js';
import { getConfig } from '../config.js';
import { logger } from '../logger.js';

const router = Router();

router.get('/', async (_req, res: Response) => {
  try {
    const matches = await service.getMatches();
    const { STREAM_URL } = getConfig();
    const enriched = matches.map((m) =>
      m.id === 'demo' && STREAM_URL ? { ...m, streamUrl: STREAM_URL } : m
    );
    res.json({ matches: enriched });
  } catch (err) {
    logger.error({ err }, 'Error fetching matches');
    res.status(500).json({ error: 'Internal server error' });
  }
});

const ballsQuerySchema = z.object({
  since: z.coerce.number().int().min(0).default(0),
});

router.get('/:id/balls', async (req, res: Response) => {
  try {
    const parsed = ballsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid query', details: parsed.error.flatten().fieldErrors });
      return;
    }

    const { since } = parsed.data;
    const balls = await service.getBalls(req.params.id, since);

    if (balls.length === 0 && since === 0) {
      const match = await service.getMatchById(req.params.id);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }
    }

    res.json({ balls: balls.map(b => serializeBallRow(b)) });
  } catch (err) {
    logger.error({ err }, 'Error fetching balls');
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/:id/scoreboard', async (req, res: Response) => {
  try {
    const scoreboard = await service.getScoreboard(req.params.id);
    if (!scoreboard) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    res.json(scoreboard);
  } catch (err) {
    logger.error({ err }, 'Error fetching scoreboard');
    res.status(500).json({ error: 'Internal server error' });
  }
});

const simulateSchema = z.object({
  balls: z.coerce.number().int().min(1).max(100).default(1),
});

router.post('/:id/simulate', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  if (req.user?.role !== 'admin') {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  const parsed = simulateSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors });
    return;
  }

  try {
    const match = await service.getMatchById(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }

    const simulator = getSimulator();
    if (!simulator || req.params.id !== 'demo') {
      res.json({ ok: true, balls: parsed.data.balls, simulated: 0 });
      return;
    }

    await simulator.simulateBalls(parsed.data.balls);
    const latest = await service.getLatestBall(req.params.id);
    res.json({ ok: true, balls: parsed.data.balls, lastSeq: latest?.seq ?? 0 });
  } catch (err) {
    logger.error({ err }, 'Error simulating balls');
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;