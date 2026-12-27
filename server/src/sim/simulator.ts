import { getPool } from '../db/pool.js';
import { getConfig } from '../config.js';
import { logger } from '../logger.js';
import { SeededRNG } from './rng.js';
import { TEAM_A_PLAYERS, TEAM_B_PLAYERS, getBattingOrder, getBowlingOrder } from './players.js';
import * as matchService from '../matches/service.js';
import { serializeBallRow } from '../matches/serialize.js';
import { computeScoreboard, isInningsComplete } from '../matches/scoreboard.js';
import type { BallRow } from '../matches/types.js';
import { RealtimeHub } from '../realtime/hub.js';
import { generateCommentary, fallbackCommentary } from '../ai/commentary.js';
import { scoreOverPredictions } from '../predictions/service.js';

interface SimulatorState {
  matchId: string;
  cycle: number;
  innings: number;
  over: number;
  ballInOver: number;
  legalBallsInOver: number;
  strikerIndex: number;
  nonStrikerIndex: number;
  bowlerIndex: number;
  battingOrder: string[];
  bowlingOrder: string[];
  wickets: number;
  firstInningsRuns?: number;
  lastSeq: number;
}

interface Outcome {
  weight: number;
  runs: number;
  extra: string | null;
  wicket: boolean;
}

const OUTCOMES: Outcome[] = [
  { weight: 35, runs: 0, extra: null, wicket: false },
  { weight: 28, runs: 1, extra: null, wicket: false },
  { weight: 7, runs: 2, extra: null, wicket: false },
  { weight: 1, runs: 3, extra: null, wicket: false },
  { weight: 10, runs: 4, extra: null, wicket: false },
  { weight: 5, runs: 6, extra: null, wicket: false },
  { weight: 5, runs: 0, extra: 'wide', wicket: false },
  { weight: 2, runs: 0, extra: 'noball', wicket: false },
  { weight: 7, runs: 0, extra: null, wicket: true },
];

const WICKET_KINDS: string[] = ['bowled', 'caught', 'lbw', 'run out', 'stumped'];

export class MatchSimulator {
  private state: SimulatorState;
  private rng: SeededRNG;
  private hub: RealtimeHub;
  private running = false;
  private tickInFlight = false;
  private opChain: Promise<void> = Promise.resolve();
  private interval: ReturnType<typeof setInterval> | null = null;
  private commentaryConcurrency = 0;
  private readonly maxCommentaryConcurrency = 3;

  constructor(matchId: string, hub: RealtimeHub) {
    const config = getConfig();
    this.hub = hub;
    this.rng = new SeededRNG(config.SIM_SEED);
    this.state = this.initializeState(matchId);
  }

  private initializeState(matchId: string): SimulatorState {
    return {
      matchId,
      cycle: 1,
      innings: 1,
      over: 0,
      ballInOver: 0,
      legalBallsInOver: 0,
      strikerIndex: 0,
      nonStrikerIndex: 1,
      bowlerIndex: 0,
      battingOrder: getBattingOrder(TEAM_A_PLAYERS, TEAM_B_PLAYERS, 1),
      bowlingOrder: getBowlingOrder(TEAM_A_PLAYERS, TEAM_B_PLAYERS, 1),
      wickets: 0,
      lastSeq: 0,
    };
  }

  async resumeFromDatabase(): Promise<void> {
    const latestBall = await matchService.getLatestBall(this.state.matchId);
    if (!latestBall) return;

    this.state.cycle = latestBall.cycle;
    this.state.innings = latestBall.innings;
    this.state.over = latestBall.over;
    this.state.ballInOver = latestBall.ball_in_over;
    this.state.lastSeq = latestBall.seq;

    // Calculate legal balls in current over
    const legalBalls = await matchService.getLegalBallsCount(this.state.matchId, this.state.cycle, this.state.innings, this.state.over);
    this.state.legalBallsInOver = legalBalls;

    // Reconstruct batting/bowling order and positions from current cycle only (not 1,800+ rows!)
    const currentBalls = await matchService.getCurrentInningsBalls(this.state.matchId, this.state.cycle, this.state.innings);
    const scoreboard = computeScoreboard(currentBalls);
    this.state.wickets = scoreboard.wickets;

    // Get first innings runs if in second innings
    if (this.state.innings === 2) {
      const firstInningsBalls = await matchService.getCurrentInningsBalls(this.state.matchId, this.state.cycle, 1);
      this.state.firstInningsRuns = computeScoreboard(firstInningsBalls).runs;
    }

    // Determine striker/non-striker/bowler from recent balls
    this.reconstructPositions(currentBalls);

    logger.info({ state: this.state }, 'Simulator resumed from database');
  }

  private reconstructPositions(balls: BallRow[]): void {
    this.state.battingOrder = getBattingOrder(TEAM_A_PLAYERS, TEAM_B_PLAYERS, this.state.innings);
    this.state.bowlingOrder = getBowlingOrder(TEAM_A_PLAYERS, TEAM_B_PLAYERS, this.state.innings);

    // Find current striker, non-striker, bowler from last few balls
    for (let i = balls.length - 1; i >= 0; i--) {
      const ball = balls[i];
      const strikerIdx = this.state.battingOrder.indexOf(ball.batter);
      const bowlerIdx = this.state.bowlingOrder.indexOf(ball.bowler);
      if (strikerIdx >= 0) this.state.strikerIndex = strikerIdx;
      if (bowlerIdx >= 0) this.state.bowlerIndex = bowlerIdx;

      // Find non-striker (the other batter who faced balls in this over)
      const overBalls = balls.filter(b => b.over === ball.over && b.innings === ball.innings && b.cycle === ball.cycle);
      const batters = new Set(overBalls.map(b => b.batter));
      batters.delete(ball.batter);
      if (batters.size > 0) {
        const nonStriker = batters.values().next().value;
        if (nonStriker) {
          const nonStrikerIdx = this.state.battingOrder.indexOf(nonStriker);
          if (nonStrikerIdx >= 0) this.state.nonStrikerIndex = nonStrikerIdx;
        }
      }
      break;
    }
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    const config = getConfig();
    this.interval = setInterval(() => this.tick(), config.SIM_TICK_MS);
    logger.info({ matchId: this.state.matchId }, 'Simulator started');
  }

  stop(): void {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
    this.running = false;
    logger.info({ matchId: this.state.matchId }, 'Simulator stopped');
  }

  async simulateBalls(count: number): Promise<void> {
    // Queue onto opChain so parallel POST /simulate calls and timer ticks never overlap
    const task = this.opChain.then(async () => {
      for (let i = 0; i < count; i++) {
        await this.runWithAdvisoryLock(true);
      }
    });
    this.opChain = task.catch(() => {});
    await task;
  }

  private async tick(): Promise<void> {
    if (this.tickInFlight) return;
    this.tickInFlight = true;
    const task = this.opChain.then(async () => {
      await this.runWithAdvisoryLock(false);
    });
    this.opChain = task.catch(() => {});
    try {
      await task;
    } finally {
      this.tickInFlight = false;
    }
  }

  /**
   * Acquires a Postgres advisory lock for this match before generating & inserting a ball.
   * - Scheduled ticks use pg_try_advisory_lock (skip if another instance holds it).
   * - Admin POST /simulate uses pg_advisory_lock (waits briefly so every requested ball runs cleanly).
   */
  private async runWithAdvisoryLock(waitForLock: boolean): Promise<void> {
    const pool = getPool();
    const client = await pool.connect();
    let locked = false;
    const lockKey = `sim:${this.state.matchId}`;

    try {
      if (waitForLock) {
        await client.query('SELECT pg_advisory_lock(hashtext($1))', [lockKey]);
        locked = true;
      } else {
        const { rows } = await client.query<{ locked: boolean }>(
          'SELECT pg_try_advisory_lock(hashtext($1)) AS locked',
          [lockKey]
        );
        locked = Boolean(rows[0]?.locked);
        if (!locked) {
          logger.debug({ matchId: this.state.matchId }, 'Skipping tick: advisory lock held by another instance');
          return;
        }
      }

      // Sync cursor from DB inside the lock so state never drifts across instances/simulate
      const latest = await matchService.getLatestBall(this.state.matchId);
      if (latest && latest.seq > this.state.lastSeq) {
        await this.resumeFromDatabase();
      }

      const ball = await this.generateNextBall();
      await this.broadcastBall(ball);
    } catch (err) {
      logger.error({ err }, 'Error in simulator tick');
      if (waitForLock) throw err;
    } finally {
      if (locked) {
        await client
          .query('SELECT pg_advisory_unlock(hashtext($1))', [lockKey])
          .catch((unlockErr) => logger.warn({ unlockErr }, 'Failed to release advisory lock'));
      }
      client.release();
    }
  }

  private async generateNextBall(): Promise<BallRow> {
    // Query ONLY current innings (max ~30 rows instead of 1,800+ historical balls!)
    const currentBalls = await matchService.getCurrentInningsBalls(this.state.matchId, this.state.cycle, this.state.innings);
    const match = await matchService.getMatchById(this.state.matchId);

    if (isInningsComplete(currentBalls, match!.overs_per_innings, this.state.innings, this.state.firstInningsRuns)) {
      await this.endInnings();
      return this.generateNextBall();
    }

    // Check if over is complete
    if (this.state.legalBallsInOver >= 6) {
      await this.endOver();
    }

    // Generate ball outcome
    const outcome = this.rng.weightedChoice(OUTCOMES.map(o => ({ weight: o.weight, value: o })));
    const isLegal = outcome.extra === null;
    const extraRuns = outcome.extra ? 1 : 0; // wides and noballs give at least 1 run
    const totalRuns = outcome.runs + extraRuns;

    this.state.ballInOver++;
    if (isLegal) {
      this.state.legalBallsInOver++;
    }

    const batter = this.state.battingOrder[this.state.strikerIndex];
    const bowler = this.state.bowlingOrder[this.state.bowlerIndex % this.state.bowlingOrder.length];

    let wicket = false;
    let wicketKind: string | null = null;
    let newBatter = batter;

    if (outcome.wicket && isLegal) {
      wicket = true;
      wicketKind = this.rng.weightedChoice(WICKET_KINDS.map(k => ({ weight: 1, value: k } as const)));
      this.state.wickets++;
      // Next batter comes in
      this.state.strikerIndex = Math.max(this.state.strikerIndex, this.state.nonStrikerIndex) + 1;
      newBatter = this.state.battingOrder[this.state.strikerIndex] || 'Batter';
    }

    // Handle runs - swap strikers on odd runs
    if (isLegal && outcome.runs % 2 === 1) {
      [this.state.strikerIndex, this.state.nonStrikerIndex] = [this.state.nonStrikerIndex, this.state.strikerIndex];
    }

    // Wide/noball don't count as legal ball, batter stays on strike
    // But runs can be scored off them
    if (!isLegal && totalRuns % 2 === 1) {
      [this.state.strikerIndex, this.state.nonStrikerIndex] = [this.state.nonStrikerIndex, this.state.strikerIndex];
    }

    const ballData: Omit<BallRow, 'match_id' | 'ts'> = {
      seq: 0, // Will be set by insertBall
      cycle: this.state.cycle,
      innings: this.state.innings,
      over: this.state.over,
      ball_in_over: this.state.ballInOver,
      legal: isLegal,
      batter,
      bowler,
      runs_bat: outcome.runs,
      extra_type: outcome.extra,
      extra_runs: extraRuns,
      wicket,
      wicket_kind: wicketKind,
      commentary: null,
    };

    const savedBall = await matchService.insertBall(this.state.matchId, ballData);
    this.state.lastSeq = savedBall.seq;

    // Fire commentary generation in background (don't await)
    this.generateCommentaryAsync(savedBall);

    // Check if over just completed (6th legal ball)
    if (isLegal && this.state.legalBallsInOver === 6) {
      // Score predictions for this over
      scoreOverPredictions(this.state.matchId, this.state.cycle, this.state.innings, this.state.over, this.hub)
        .catch(err => logger.error({ err }, 'Error scoring predictions'));
    }

    return savedBall;
  }

  private async endOver(): Promise<void> {
    this.state.over++;
    this.state.ballInOver = 0;
    this.state.legalBallsInOver = 0;
    // Swap strikers at end of over
    [this.state.strikerIndex, this.state.nonStrikerIndex] = [this.state.nonStrikerIndex, this.state.strikerIndex];
    // Next bowler
    this.state.bowlerIndex++;
  }

  private async endInnings(): Promise<void> {
    if (this.state.innings === 1) {
      // Move to innings 2
      this.state.innings = 2;
      this.state.over = 0;
      this.state.ballInOver = 0;
      this.state.legalBallsInOver = 0;
      this.state.strikerIndex = 0;
      this.state.nonStrikerIndex = 1;
      this.state.bowlerIndex = 0;
      this.state.battingOrder = getBattingOrder(TEAM_A_PLAYERS, TEAM_B_PLAYERS, 2);
      this.state.bowlingOrder = getBowlingOrder(TEAM_A_PLAYERS, TEAM_B_PLAYERS, 2);
      this.state.wickets = 0;

      // Get first innings total runs
      const firstInningsBalls = await matchService.getCurrentInningsBalls(this.state.matchId, this.state.cycle, 1);
      this.state.firstInningsRuns = computeScoreboard(firstInningsBalls).runs;

      logger.info({ matchId: this.state.matchId, cycle: this.state.cycle }, 'Innings 1 complete, starting innings 2');
    } else {
      // End of match, start new cycle
      this.state.cycle++;
      this.state.innings = 1;
      this.state.over = 0;
      this.state.ballInOver = 0;
      this.state.legalBallsInOver = 0;
      this.state.strikerIndex = 0;
      this.state.nonStrikerIndex = 1;
      this.state.bowlerIndex = 0;
      this.state.battingOrder = getBattingOrder(TEAM_A_PLAYERS, TEAM_B_PLAYERS, 1);
      this.state.bowlingOrder = getBowlingOrder(TEAM_A_PLAYERS, TEAM_B_PLAYERS, 1);
      this.state.wickets = 0;
      this.state.firstInningsRuns = undefined;

      logger.info({ matchId: this.state.matchId, cycle: this.state.cycle }, 'Match complete, starting new cycle');
    }
  }

  private async broadcastBall(ball: BallRow): Promise<void> {
    // Compute scoreboard for this ball's cycle/innings only (fast indexed query, <100ms)
    const currentBalls = await matchService.getCurrentInningsBalls(this.state.matchId, ball.cycle, ball.innings);
    const scoreboard = computeScoreboard(currentBalls);

    const message = serializeBallRow(ball, {
      runs: scoreboard.runs,
      wickets: scoreboard.wickets,
      overs: scoreboard.overs,
      runRate: scoreboard.runRate,
    });
    // Stamp server emit time right before fan-out (in addition to DB ts)
    (message as any).ts = new Date().toISOString();

    this.hub.broadcast(this.state.matchId, message);
  }

  private generateCommentaryAsync(ball: BallRow): void {
    // If LLM slots are busy, immediately save + broadcast template line so every ball has commentary
    if (this.commentaryConcurrency >= this.maxCommentaryConcurrency) {
      const text = fallbackCommentary(ball);
      matchService.updateBallCommentary(ball.match_id, ball.seq, text).catch((err) => {
        logger.warn({ err, seq: ball.seq }, 'Failed to persist fallback commentary');
      });
      this.hub.broadcast(this.state.matchId, {
        type: 'commentary',
        seq: ball.seq,
        text,
      });
      return;
    }

    this.commentaryConcurrency++;
    generateCommentary(ball)
      .then((commentary) => {
        const text = commentary || fallbackCommentary(ball);
        matchService.updateBallCommentary(ball.match_id, ball.seq, text).catch((err) => {
          logger.warn({ err, seq: ball.seq }, 'Failed to persist commentary');
        });
        this.hub.broadcast(this.state.matchId, {
          type: 'commentary',
          seq: ball.seq,
          text,
        });
      })
      .catch((err) => {
        logger.error({ err, seq: ball.seq }, 'Commentary generation failed');
        const text = fallbackCommentary(ball);
        matchService.updateBallCommentary(ball.match_id, ball.seq, text).catch((persistErr) => {
          logger.warn({ err: persistErr, seq: ball.seq }, 'Failed to persist fallback commentary');
        });
        this.hub.broadcast(this.state.matchId, {
          type: 'commentary',
          seq: ball.seq,
          text,
        });
      })
      .finally(() => {
        this.commentaryConcurrency--;
      });
  }
}

// Singleton simulator instance
let simulatorInstance: MatchSimulator | null = null;

export function getSimulator(matchId: string, hub: RealtimeHub): MatchSimulator {
  if (!simulatorInstance) {
    simulatorInstance = new MatchSimulator(matchId, hub);
  }
  return simulatorInstance;
}

export function startSimulator(matchId: string, hub: RealtimeHub): MatchSimulator {
  const sim = getSimulator(matchId, hub);
  sim.start();
  return sim;
}