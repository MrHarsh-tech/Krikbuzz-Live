import { getPool } from '../db/pool.js';
import { logger } from '../logger.js';
import { bucketOf, pointsFor, type Bucket } from './buckets.js';
import type { RealtimeHub } from '../realtime/hub.js';

export interface PredictionRow {
  id: number;
  user_id: number;
  match_id: string;
  cycle: number;
  innings: number;
  over: number;
  bucket: Bucket;
  points: number | null;
  scored_at: Date | null;
  created_at: Date;
}

export interface LeaderboardEntry {
  rank: number;
  userId: number;
  name: string;
  points: number;
}

export async function createPrediction(
  userId: number,
  matchId: string,
  cycle: number,
  innings: number,
  over: number,
  bucket: Bucket
): Promise<PredictionRow> {
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Check if over has already started (has any balls in current cycle)
    const { rows: ballRows } = await client.query(
      `SELECT 1 FROM balls WHERE match_id = $1 AND cycle = $2 AND innings = $3 AND over = $4 LIMIT 1`,
      [matchId, cycle, innings, over]
    );

    if (ballRows.length > 0) {
      await client.query('ROLLBACK');
      throw new Error('over_locked');
    }

    // Check if this is the next open over
    // Get the current over in progress
    const { rows: currentOverRows } = await client.query(
      `SELECT over FROM balls WHERE match_id = $1 AND cycle = $2 AND innings = $3 ORDER BY seq DESC LIMIT 1`,
      [matchId, cycle, innings]
    );

    let currentOver = -1;
    if (currentOverRows.length > 0) {
      currentOver = currentOverRows[0].over;
    }

    const nextOver = currentOver + 1;
    if (over !== nextOver) {
      await client.query('ROLLBACK');
      throw new Error('over_locked');
    }

    // Insert prediction
    const { rows } = await client.query(
      `INSERT INTO predictions (user_id, match_id, cycle, innings, over, bucket)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [userId, matchId, cycle, innings, over, bucket]
    );

    await client.query('COMMIT');
    return rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function getUserPrediction(
  userId: number,
  matchId: string,
  cycle: number,
  innings: number,
  over: number
): Promise<PredictionRow | null> {
  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT * FROM predictions WHERE user_id = $1 AND match_id = $2 AND cycle = $3 AND innings = $4 AND over = $5`,
    [userId, matchId, cycle, innings, over]
  );
  return rows[0] || null;
}

export async function scoreOverPredictions(
  matchId: string,
  cycle: number,
  innings: number,
  over: number,
  hub: RealtimeHub
): Promise<void> {
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Get actual runs for this over
    const { rows: ballRows } = await client.query(
      `SELECT COALESCE(SUM(runs_bat + extra_runs), 0) as total_runs
       FROM balls WHERE match_id = $1 AND cycle = $2 AND innings = $3 AND over = $4`,
      [matchId, cycle, innings, over]
    );

    const actualRuns = parseInt(ballRows[0].total_runs, 10);
    const actualBucket = bucketOf(actualRuns);

    // Update predictions for this over that haven't been scored yet
    const { rows: predictions } = await client.query(
      `SELECT id, bucket FROM predictions
       WHERE match_id = $1 AND cycle = $2 AND innings = $3 AND over = $4 AND scored_at IS NULL`,
      [matchId, cycle, innings, over]
    );

    for (const pred of predictions) {
      const points = pointsFor(pred.bucket as Bucket, actualBucket);
      await client.query(
        `UPDATE predictions SET points = $1, scored_at = now() WHERE id = $2`,
        [points, pred.id]
      );
    }

    await client.query('COMMIT');

    // Broadcast updated leaderboard
    await broadcastLeaderboard(matchId, hub);
  } catch (err) {
    await client.query('ROLLBACK');
    logger.error({ err, matchId, cycle, innings, over }, 'Error scoring predictions');
  } finally {
    client.release();
  }
}

export async function getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT u.id as user_id,
            COALESCE(NULLIF(NULLIF(TRIM(u.name), ''), 'Unknown'), SPLIT_PART(u.email, '@', 1)) as name,
            COALESCE(SUM(p.points), 0) as points
     FROM users u
     LEFT JOIN predictions p ON u.id = p.user_id AND p.match_id = $1 AND p.scored_at IS NOT NULL
     WHERE u.role = 'fan'
     GROUP BY u.id, u.name, u.email
     ORDER BY points DESC, name ASC
     LIMIT 50`,
    [matchId]
  );

  return rows.map((row, index) => ({
    rank: index + 1,
    userId: row.user_id,
    name: row.name,
    points: parseInt(row.points, 10),
  }));
}

async function broadcastLeaderboard(matchId: string, hub: RealtimeHub): Promise<void> {
  const leaderboard = await getLeaderboard(matchId);
  hub.broadcast(matchId, {
    type: 'leaderboard',
    leaderboard,
  });
}