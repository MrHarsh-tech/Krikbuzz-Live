import { getPool } from '../db/pool.js';
import { logger } from '../logger.js';
import type { BallRow, Match, Scoreboard } from './types.js';
import { computeScoreboard, isInningsComplete, getFirstInningsRuns } from './scoreboard.js';

export async function getMatches(): Promise<Match[]> {
  const pool = getPool();
  const { rows } = await pool.query('SELECT * FROM matches ORDER BY id');
  return rows;
}

export async function getMatchById(id: string): Promise<Match | null> {
  const pool = getPool();
  const { rows } = await pool.query('SELECT * FROM matches WHERE id = $1', [id]);
  return rows[0] || null;
}

export async function getBalls(matchId: string, since: number): Promise<BallRow[]> {
  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC`,
    [matchId, since]
  );
  return rows;
}

export async function getLatestBall(matchId: string): Promise<BallRow | null> {
  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT * FROM balls WHERE match_id = $1 ORDER BY seq DESC LIMIT 1`,
    [matchId]
  );
  return rows[0] || null;
}

export async function getCurrentInningsBalls(
  matchId: string,
  cycle: number,
  innings: number
): Promise<BallRow[]> {
  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT * FROM balls
     WHERE match_id = $1 AND cycle = $2 AND innings = $3
     ORDER BY seq ASC`,
    [matchId, cycle, innings]
  );
  return rows;
}

export async function getScoreboard(matchId: string): Promise<Scoreboard | null> {
  const match = await getMatchById(matchId);
  if (!match) return null;

  const latest = await getLatestBall(matchId);
  const currentCycle = latest?.cycle ?? 1;
  const currentInnings = latest?.innings ?? 1;

  const currentBalls = latest
    ? await getCurrentInningsBalls(matchId, currentCycle, currentInnings)
    : [];
  let firstInningsRuns: number | undefined;
  if (currentInnings === 2) {
    const firstInningsBalls = await getCurrentInningsBalls(matchId, currentCycle, 1);
    firstInningsRuns = computeScoreboard(firstInningsBalls).runs;
  }

  const scoreboard = computeScoreboard(currentBalls);
  scoreboard.inningsComplete = isInningsComplete(currentBalls, match.overs_per_innings, currentInnings, firstInningsRuns);
  scoreboard.cycle = currentCycle;
  scoreboard.innings = currentInnings;

  return scoreboard;
}

export async function insertBall(
  matchId: string,
  ball: Omit<BallRow, 'match_id' | 'ts'>
): Promise<BallRow> {
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Transaction-scoped advisory lock per match: strictly serializes seq generation
    // across concurrent POST /simulate calls and multiple server instances.
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`balls:${matchId}`]);

    // Get next seq safely under the lock
    const { rows: seqRows } = await client.query(
      'SELECT COALESCE(MAX(seq), 0) + 1 as next_seq FROM balls WHERE match_id = $1',
      [matchId]
    );
    const seq = Number(seqRows[0].next_seq);

    const { rows } = await client.query(
      `INSERT INTO balls (match_id, seq, cycle, innings, over, ball_in_over, legal, batter, bowler, runs_bat, extra_type, extra_runs, wicket, wicket_kind)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       RETURNING *`,
      [matchId, seq, ball.cycle, ball.innings, ball.over, ball.ball_in_over, ball.legal, ball.batter, ball.bowler, ball.runs_bat, ball.extra_type, ball.extra_runs, ball.wicket, ball.wicket_kind]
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

export async function updateBallCommentary(matchId: string, seq: number, commentary: string): Promise<void> {
  const pool = getPool();
  await pool.query(
    'UPDATE balls SET commentary = $1 WHERE match_id = $2 AND seq = $3',
    [commentary, matchId, seq]
  );
}

export async function getBallsForOver(matchId: string, cycle: number, innings: number, over: number): Promise<BallRow[]> {
  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT * FROM balls WHERE match_id = $1 AND cycle = $2 AND innings = $3 AND over = $4 ORDER BY seq ASC`,
    [matchId, cycle, innings, over]
  );
  return rows;
}

export async function getLegalBallsCount(matchId: string, cycle: number, innings: number, over: number): Promise<number> {
  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT COUNT(*) FROM balls WHERE match_id = $1 AND cycle = $2 AND innings = $3 AND over = $4 AND legal = true`,
    [matchId, cycle, innings, over]
  );
  return parseInt(rows[0].count, 10);
}

export async function getOverRuns(matchId: string, cycle: number, innings: number, over: number): Promise<number> {
  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT COALESCE(SUM(runs_bat + extra_runs), 0) as total FROM balls WHERE match_id = $1 AND cycle = $2 AND innings = $3 AND over = $4`,
    [matchId, cycle, innings, over]
  );
  return parseInt(rows[0].total, 10);
}