import type { BallRow } from './types.js';

export interface SerializedBall {
  type: 'ball';
  seq: number;
  matchId: string;
  cycle: number;
  innings: number;
  over: number;
  ballInOver: number;
  ball: number;
  legal: boolean;
  batter: string;
  bowler: string;
  runsBat: number;
  runs: number;
  extraType: string | null;
  extraRuns: number;
  wicket: boolean;
  wicketKind: string | null;
  commentary: string | null;
  ts: string;
  scoreboard?: {
    runs: number;
    wickets: number;
    overs: string;
    runRate: number;
  };
}

export function serializeBallRow(
  ball: BallRow,
  scoreboard?: { runs: number; wickets: number; overs: string; runRate: number }
): SerializedBall {
  const ts = ball.ts instanceof Date ? ball.ts.toISOString() : String(ball.ts);
  const runsBat = Number(ball.runs_bat);
  const extraRuns = Number(ball.extra_runs);
  const ballInOver = Number(ball.ball_in_over);

  const serialized: SerializedBall = {
    type: 'ball',
    seq: Number(ball.seq),
    matchId: ball.match_id,
    cycle: Number(ball.cycle),
    innings: Number(ball.innings),
    over: Number(ball.over),
    ballInOver,
    ball: ballInOver,
    legal: Boolean(ball.legal),
    batter: ball.batter,
    bowler: ball.bowler,
    runsBat,
    runs: runsBat + extraRuns,
    extraType: ball.extra_type ?? null,
    extraRuns,
    wicket: Boolean(ball.wicket),
    wicketKind: ball.wicket_kind ?? null,
    commentary: ball.commentary ?? null,
    ts,
  };
  if (scoreboard) {
    serialized.scoreboard = scoreboard;
  }
  return serialized;
}
