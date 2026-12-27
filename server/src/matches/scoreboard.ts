import type { BallRow, Scoreboard, BallSummary, ExtrasSummary } from './types.js';

export function computeScoreboard(balls: BallRow[]): Scoreboard {
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let wides = 0;
  let noBalls = 0;

  const latestOver = balls.length > 0 ? balls[balls.length - 1].over : 0;
  const currentOver: BallSummary[] = [];

  for (const ball of balls) {
    runs += ball.runs_bat + ball.extra_runs;
    if (ball.wicket) wickets++;
    if (ball.legal) legalBalls++;

    if (ball.over === latestOver) {
      currentOver.push({
        ballInOver: ball.ball_in_over,
        runsBat: ball.runs_bat,
        extraType: ball.extra_type,
        extraRuns: ball.extra_runs,
        wicket: ball.wicket,
        wicketKind: ball.wicket_kind,
        batter: ball.batter,
        bowler: ball.bowler,
        legal: ball.legal,
      });
    }

    if (ball.extra_type === 'wide') wides++;
    if (ball.extra_type === 'noball') noBalls++;
  }

  const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
  const runRate = legalBalls > 0 ? Number((runs / (legalBalls / 6)).toFixed(2)) : 0;

  return {
    runs,
    wickets,
    legalBalls,
    overs,
    runRate,
    currentOver,
    extras: {
      wides,
      noBalls,
      total: wides + noBalls,
    },
  };
}

export function isInningsComplete(
  balls: BallRow[],
  oversPerInnings: number,
  innings: number,
  firstInningsRuns?: number
): boolean {
  const scoreboard = computeScoreboard(balls);
  const maxLegalBalls = oversPerInnings * 6;

  if (scoreboard.legalBalls >= maxLegalBalls) return true;
  if (scoreboard.wickets >= 10) return true;
  if (innings === 2 && firstInningsRuns !== undefined && scoreboard.runs > firstInningsRuns) return true;

  return false;
}

export function getCurrentInnings(balls: BallRow[]): number {
  if (balls.length === 0) return 1;
  const lastBall = balls[balls.length - 1];
  return lastBall.innings;
}

export function getCurrentCycle(balls: BallRow[]): number {
  if (balls.length === 0) return 1;
  const lastBall = balls[balls.length - 1];
  return lastBall.cycle;
}

export function getFirstInningsRuns(balls: BallRow[]): number | undefined {
  const firstInningsBalls = balls.filter(b => b.cycle === 1 && b.innings === 1);
  if (firstInningsBalls.length === 0) return undefined;
  return computeScoreboard(firstInningsBalls).runs;
}