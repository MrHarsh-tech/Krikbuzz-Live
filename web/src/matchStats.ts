import type { Ball, Match } from './types.js';

export interface BatterStats {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
}

export interface BowlerStats {
  name: string;
  legalBalls: number;
  overs: string;
  runs: number;
  wickets: number;
  economy: number;
}

export interface ChaseInfo {
  firstInningsRuns: number;
  target: number;
  runsNeeded: number;
  ballsRemaining: number;
  requiredRate: number;
  progressPct: number;
}

export interface PartnershipInfo {
  runs: number;
  balls: number;
}

export interface WinProbability {
  teamA: number;
  teamB: number;
}

export interface MatchPulseStats {
  fours: number;
  sixes: number;
  dots: number;
  wickets: number;
  lastSixRuns: number;
  currentBatter: BatterStats | null;
  currentBowler: BowlerStats | null;
  chase: ChaseInfo | null;
  partnership: PartnershipInfo;
  lastTenBalls: Ball[];
  winProb: WinProbability;
  recentOvers: Array<{ over: number; runs: number; wickets: number }>;
}

function computeWinProbability(
  innings: number,
  totalRuns: number,
  wickets: number,
  legalBalls: number,
  oversPerInnings: number,
  chase: ChaseInfo | null
): WinProbability {
  const maxBalls = Math.max(1, oversPerInnings * 6);
  const wicketsInHand = Math.max(0, 10 - wickets);

  let teamAProb = 50;
  if (legalBalls === 0 && !chase) {
    teamAProb = 50;
  } else if (innings === 1) {
    const parRate = 8.0;
    const expectedRuns = (legalBalls / 6) * parRate;
    const runDelta = totalRuns - expectedRuns;
    const wicketFactor = (wicketsInHand - 8.5) * 4.5;
    teamAProb = Math.round(50 + runDelta * 1.4 + wicketFactor);
  } else if (chase) {
    if (chase.runsNeeded <= 0) {
      teamAProb = 2;
    } else if (chase.ballsRemaining <= 0 || wickets >= 10) {
      teamAProb = 98;
    } else {
      const currentRR = legalBalls > 0 ? totalRuns / (legalBalls / 6) : 7.5;
      const pressure = chase.requiredRate - Math.max(4, currentRR);
      const teamBProb =
        50 - pressure * 4.5 + (wicketsInHand - 6) * 4.5 + (chase.ballsRemaining / maxBalls) * 6;
      teamAProb = Math.round(100 - teamBProb);
    }
  }

  teamAProb = Math.max(5, Math.min(95, teamAProb));
  return { teamA: teamAProb, teamB: 100 - teamAProb };
}

export function computeMatchPulse(ballsNewestFirst: Ball[], match: Match): MatchPulseStats {
  if (ballsNewestFirst.length === 0) {
    return {
      fours: 0,
      sixes: 0,
      dots: 0,
      wickets: 0,
      lastSixRuns: 0,
      currentBatter: null,
      currentBowler: null,
      chase: null,
      partnership: { runs: 0, balls: 0 },
      lastTenBalls: [],
      winProb: { teamA: 50, teamB: 50 },
      recentOvers: [],
    };
  }

  const latest = ballsNewestFirst[0];
  const currentCycle = latest.cycle;
  const currentInnings = latest.innings;

  const inningsBalls = ballsNewestFirst
    .filter((b) => b.cycle === currentCycle && b.innings === currentInnings)
    .sort((a, b) => a.seq - b.seq);

  let fours = 0;
  let sixes = 0;
  let dots = 0;
  let wickets = 0;
  let totalRuns = 0;
  let legalBalls = 0;

  const overTotals = new Map<number, { over: number; runs: number; wickets: number }>();

  for (const b of inningsBalls) {
    const ballTotal = b.runsBat + b.extraRuns;
    totalRuns += ballTotal;
    if (b.legal) legalBalls++;
    if (b.wicket) wickets++;
    if (!b.wicket && b.extraType === null && b.runsBat === 4) fours++;
    if (!b.wicket && b.extraType === null && b.runsBat === 6) sixes++;
    if (!b.wicket && ballTotal === 0) dots++;

    const entry = overTotals.get(b.over) ?? { over: b.over, runs: 0, wickets: 0 };
    entry.runs += ballTotal;
    if (b.wicket) entry.wickets++;
    overTotals.set(b.over, entry);
  }

  // Partnership since the last wicket in the current innings
  let partRuns = 0;
  let partBalls = 0;
  for (let i = inningsBalls.length - 1; i >= 0; i--) {
    const b = inningsBalls[i];
    if (b.wicket) break;
    partRuns += b.runsBat + b.extraRuns;
    if (b.extraType !== 'wide') partBalls++;
  }

  const lastSixRuns = inningsBalls
    .slice(-6)
    .reduce((sum, b) => sum + b.runsBat + b.extraRuns, 0);

  const lastTenBalls = inningsBalls.slice(-10);

  // Current batter stats
  const batterName = latest.batter;
  let bRuns = 0;
  let bBalls = 0;
  let bFours = 0;
  let bSixes = 0;
  for (const b of inningsBalls) {
    if (b.batter !== batterName) continue;
    bRuns += b.runsBat;
    if (b.extraType !== 'wide') bBalls++;
    if (b.runsBat === 4 && b.extraType === null) bFours++;
    if (b.runsBat === 6 && b.extraType === null) bSixes++;
  }
  const currentBatter: BatterStats = {
    name: batterName,
    runs: bRuns,
    balls: bBalls,
    fours: bFours,
    sixes: bSixes,
    strikeRate: bBalls > 0 ? Math.round((bRuns / bBalls) * 100) : 0,
  };

  // Current bowler stats
  const bowlerName = latest.bowler;
  let bwLegal = 0;
  let bwRuns = 0;
  let bwWickets = 0;
  for (const b of inningsBalls) {
    if (b.bowler !== bowlerName) continue;
    bwRuns += b.runsBat + b.extraRuns;
    if (b.legal) bwLegal++;
    if (b.wicket) bwWickets++;
  }
  const currentBowler: BowlerStats = {
    name: bowlerName,
    legalBalls: bwLegal,
    overs: `${Math.floor(bwLegal / 6)}.${bwLegal % 6}`,
    runs: bwRuns,
    wickets: bwWickets,
    economy: bwLegal > 0 ? Number((bwRuns / (bwLegal / 6)).toFixed(2)) : 0,
  };

  // Chase info in innings 2
  let chase: ChaseInfo | null = null;
  if (currentInnings === 2) {
    const firstInningsRuns = ballsNewestFirst
      .filter((b) => b.cycle === currentCycle && b.innings === 1)
      .reduce((sum, b) => sum + b.runsBat + b.extraRuns, 0);
    const target = firstInningsRuns + 1;
    const maxBalls = match.overs_per_innings * 6;
    const runsNeeded = Math.max(0, target - totalRuns);
    const ballsRemaining = Math.max(0, maxBalls - legalBalls);
    const requiredRate = ballsRemaining > 0 ? Number((runsNeeded / (ballsRemaining / 6)).toFixed(2)) : 0;
    const progressPct = target > 0 ? Math.min(100, Math.round((totalRuns / target) * 100)) : 0;
    chase = {
      firstInningsRuns,
      target,
      runsNeeded,
      ballsRemaining,
      requiredRate,
      progressPct,
    };
  }

  const winProb = computeWinProbability(
    currentInnings,
    totalRuns,
    wickets,
    legalBalls,
    match.overs_per_innings,
    chase
  );

  const recentOvers = Array.from(overTotals.values()).sort((a, b) => a.over - b.over);

  return {
    fours,
    sixes,
    dots,
    wickets,
    lastSixRuns,
    currentBatter,
    currentBowler,
    chase,
    partnership: { runs: partRuns, balls: partBalls },
    lastTenBalls,
    winProb,
    recentOvers,
  };
}
