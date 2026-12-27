import { describe, it, expect } from 'vitest';
import { computeScoreboard, isInningsComplete } from '../../src/matches/scoreboard.js';

const createBall = (overrides: Partial<any> = {}) => ({
  match_id: 'demo',
  seq: 1,
  cycle: 1,
  innings: 1,
  over: 0,
  ball_in_over: 1,
  legal: true,
  batter: 'A. Sharma',
  bowler: 'J. Archer',
  runs_bat: 0,
  extra_type: null,
  extra_runs: 0,
  wicket: false,
  wicket_kind: null,
  commentary: null,
  ts: new Date(),
  ...overrides,
});

describe('computeScoreboard', () => {
  it('returns zeros for empty balls', () => {
    const sb = computeScoreboard([]);
    expect(sb.runs).toBe(0);
    expect(sb.wickets).toBe(0);
    expect(sb.legalBalls).toBe(0);
    expect(sb.overs).toBe('0.0');
    expect(sb.runRate).toBe(0);
  });

  it('counts legal balls correctly', () => {
    const balls = [
      createBall({ legal: true, runs_bat: 1 }),
      createBall({ legal: true, runs_bat: 0 }),
      createBall({ legal: false, extra_type: 'wide', extra_runs: 1 }),
      createBall({ legal: true, runs_bat: 4 }),
    ];
    const sb = computeScoreboard(balls);
    expect(sb.legalBalls).toBe(3);
    expect(sb.overs).toBe('0.3');
    expect(sb.runs).toBe(6); // 1 + 0 + 1(wide) + 4
  });

  it('formats overs correctly', () => {
    const balls = Array.from({ length: 13 }, (_, i) => createBall({ legal: true, ball_in_over: i + 1 }));
    const sb = computeScoreboard(balls);
    expect(sb.overs).toBe('2.1'); // 13 legal balls = 2 overs + 1 ball
  });

  it('calculates run rate', () => {
    const balls = Array.from({ length: 6 }, () => createBall({ legal: true, runs_bat: 1 }));
    const sb = computeScoreboard(balls);
    expect(sb.runRate).toBe(6.0); // 6 runs / 1 over
  });

  it('counts wickets', () => {
    const balls = [
      createBall({ legal: true, wicket: true, wicket_kind: 'bowled' }),
      createBall({ legal: true, wicket: true, wicket_kind: 'caught' }),
    ];
    const sb = computeScoreboard(balls);
    expect(sb.wickets).toBe(2);
  });

  it('tracks extras', () => {
    const balls = [
      createBall({ legal: false, extra_type: 'wide', extra_runs: 1 }),
      createBall({ legal: false, extra_type: 'wide', extra_runs: 2 }),
      createBall({ legal: false, extra_type: 'noball', extra_runs: 1 }),
    ];
    const sb = computeScoreboard(balls);
    expect(sb.extras.wides).toBe(2);
    expect(sb.extras.noBalls).toBe(1);
    expect(sb.extras.total).toBe(3);
  });

  it('currentOver includes ball details', () => {
    const balls = [
      createBall({ ball_in_over: 1, runs_bat: 1, legal: true }),
      createBall({ ball_in_over: 2, runs_bat: 4, legal: true }),
      createBall({ ball_in_over: 3, extra_type: 'wide', extra_runs: 1, legal: false }),
    ];
    const sb = computeScoreboard(balls);
    expect(sb.currentOver).toHaveLength(3);
    expect(sb.currentOver[0].runsBat).toBe(1);
    expect(sb.currentOver[1].runsBat).toBe(4);
    expect(sb.currentOver[2].extraType).toBe('wide');
  });
});

describe('isInningsComplete', () => {
  it('returns true when overs completed', () => {
    const balls = Array.from({ length: 30 }, (_, i) => createBall({ legal: true, ball_in_over: i + 1 }));
    const complete = isInningsComplete(balls, 5, 1);
    expect(complete).toBe(true); // 5 overs = 30 legal balls
  });

  it('returns true when 10 wickets fallen', () => {
    const balls = Array.from({ length: 10 }, (_, i) => createBall({ legal: true, wicket: true, wicket_kind: 'bowled' }));
    const complete = isInningsComplete(balls, 5, 1);
    expect(complete).toBe(true);
  });

  it('returns true when chasing target reached', () => {
    const balls = Array.from({ length: 10 }, (_, i) => createBall({ legal: true, runs_bat: 10 }));
    const complete = isInningsComplete(balls, 5, 2, 50); // Target 50, scored 100
    expect(complete).toBe(true);
  });

  it('returns false when innings not complete', () => {
    const balls = Array.from({ length: 5 }, () => createBall({ legal: true, runs_bat: 1 }));
    const complete = isInningsComplete(balls, 5, 1);
    expect(complete).toBe(false);
  });
});