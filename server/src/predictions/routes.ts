import { Router, Response } from 'express';
import { z } from 'zod';
import { requireAuth, AuthenticatedRequest } from '../auth/middleware.js';
import * as service from './service.js';
import { isValidBucket, type Bucket } from './buckets.js';
import { logger } from '../logger.js';

const router = Router();

const predictionSchema = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(0),
  bucket: z.string(),
});

router.post('/:id/predictions', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = predictionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors });
      return;
    }

    const { innings, over, bucket } = parsed.data;

    if (!isValidBucket(bucket)) {
      res.status(400).json({ error: 'Invalid bucket', validBuckets: ['0-5', '6-10', '11+'] });
      return;
    }

    // Get current cycle from match
    const pool = await import('../db/pool.js').then(m => m.getPool());
    const { rows: matchRows } = await pool.query('SELECT overs_per_innings FROM matches WHERE id = $1', [req.params.id]);
    if (matchRows.length === 0) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }

    const { rows: latestBall } = await pool.query(
      `SELECT cycle FROM balls WHERE match_id = $1 ORDER BY seq DESC LIMIT 1`,
      [req.params.id]
    );

    const cycle = latestBall.length > 0 ? latestBall[0].cycle : 1;

    // Validate over is within bounds
    if (over >= matchRows[0].overs_per_innings) {
      res.status(400).json({ error: 'Invalid over number' });
      return;
    }

    const prediction = await service.createPrediction(
      req.user!.userId,
      req.params.id,
      cycle,
      innings,
      over,
      bucket as Bucket
    );

    res.status(201).json({ prediction });
  } catch (err) {
    if (err instanceof Error && err.message === 'over_locked') {
      res.status(409).json({ error: 'over_locked' });
      return;
    }
    // Check for unique constraint violation (duplicate prediction)
    if (err instanceof Error && 'code' in err && (err as any).code === '23505') {
      res.status(409).json({ error: 'Duplicate prediction' });
      return;
    }
    logger.error({ err }, 'Error creating prediction');
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/:id/leaderboard', async (req, res: Response) => {
  try {
    const leaderboard = await service.getLeaderboard(req.params.id);
    res.json({ leaderboard });
  } catch (err) {
    logger.error({ err }, 'Error fetching leaderboard');
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;