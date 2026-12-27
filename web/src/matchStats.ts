import type { Ball, Match } from './types.js';

export interface BatterStats {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  outText: string | null;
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

export interface InningsScorecard {
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
  extras: { wides: number; noBalls: number; total: number };
  batters: BatterStats[];
  bowlers: BowlerStats[];
  overBars: Array<{ over: number; runs: number; wickets: number }>;
  fallOfWickets: Array<{ wicket: number; score: number; batter: string; overs: string }>;
}

export interface MatchPulseStats {
  fours: number;
  sixes: number;
  dots: number;
  wickets: number;
  lastSixRuns: number;
  currentBatter: BatterStats | null;
  partnerBatter: BatterStats | null;
  currentBowler: BowlerStats | null;
  firstInningsSummary: { runs: number; wickets: number; overs: string } | null;
  chase: ChaseInfo | null;
  partnership: PartnershipInfo;
  lastTenBalls: Ball[];
  winProb: WinProbability;
  recentOvers: Array<{ over: number; runs: number; wickets: number }>;
}

export function computeInningsScorecard(
  ballsNewestFirst: Ball[],
  match: Match,
  cycle: number,
  innings: number
): InningsScorecard {
  const inningsBalls = ballsNewestFirst
    .filter((b) => b.cycle === cycle && b.innings === innings)
    .sort((a, b) => a.seq - b.seq);

  const battingTeam = innings === 1 ? match.team_a : match.team_b;
  const bowlingTeam = innings === 1 ? match.team_b : match.team_a;

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let wides = 0;
  let noBalls = 0;

  const batterOrder: string[] = [];
  const batterMap = new Map<string, BatterStats>();
  const bowlerOrder: string[] = [];
  const bowlerMap = new Map<string, BowlerStats>();
  const overMap = new Map<number, { over: number; runs: number; wickets: number }>();
  const fallOfWickets: Array<{ wicket: number; score: number; batter: string; overs: string }> = [];

  for (const b of inningsBalls) {
    const ballTotal = b.runsBat + b.extraRuns;
    runs += ballTotal;
    if (b.legal) legalBalls++;
    if (b.extraType === 'wide') wides++;
    if (b.extraType === 'noball') noBalls++;

    // Batter
    let bt = batterMap.get(b.batter);
    if (!bt) {
      bt = { name: b.batter, runs: 0, balls: 0, fours: 0, sixes: 0, strikeRate: 0, outText: null };
      batterMap.set(b.batter, bt);
      batterOrder.push(b.batter);
    }
    bt.runs += b.runsBat;
    if (b.extraType !== 'wide') bt.balls++;
    if (b.runsBat === 4 && b.extraType === null) bt.fours++;
    if (b.runsBat === 6 && b.extraType === null) bt.sixes++;

    // Bowler
    let bw = bowlerMap.get(b.bowler);
    if (!bw) {
      bw = { name: b.bowler, legalBalls: 0, overs: '0.0', runs: 0, wickets: 0, economy: 0 };
      bowlerMap.set(b.bowler, bw);
      bowlerOrder.push(b.bowler);
    }
    bw.runs += ballTotal;
    if (b.legal) bw.legalBalls++;

    // Wicket
    if (b.wicket) {
      wickets++;
      if (b.wicketKind !== 'run out') {
        bw.wickets++;
      }
      bt.outText =
        b.wicketKind === 'run out'
          ? 'run out'
          : `${b.wicketKind ?? 'out'} b ${b.bowler}`;
      fallOfWickets.push({
        wicket: wickets,
        score: runs,
        batter: b.batter,
        overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
      });
    }

    const ov = overMap.get(b.over) ?? { over: b.over, runs: 0, wickets: 0 };
    ov.runs += ballTotal;
    if (b.wicket) ov.wickets++;
    overMap.set(b.over, ov);
  }

  const batters = batterOrder.map((name) => {
    const bt = batterMap.get(name)!;
    return {
      ...bt,
      strikeRate: bt.balls > 0 ? Number(((bt.runs / bt.balls) * 100).toFixed(1)) : 0,
    };
  });

  const bowlers = bowlerOrder.map((name) => {
    const bw = bowlerMap.get(name)!;
    return {
      ...bw,
      overs: `${Math.floor(bw.legalBalls / 6)}.${bw.legalBalls % 6}`,
      economy: bw.legalBalls > 0 ? Number((bw.runs / (bw.legalBalls / 6)).toFixed(2)) : 0,
    };
  });

  const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
  const runRate = legalBalls > 0 ? Number((runs / (legalBalls / 6)).toFixed(2)) : 0;

  return {
    innings,
    battingTeam,
    bowlingTeam,
    runs,
    wickets,
    overs,
    runRate,
    extras: { wides, noBalls, total: wides + noBalls },
    batters,
    bowlers,
    overBars: Array.from(overMap.values()).sort((a, b) => a.over - b.over),
    fallOfWickets,
  };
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
    const expectedRuns = (legalBalls / 6) * 8.0;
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
      partnerBatter: null,
      currentBowler: null,
      firstInningsSummary: null,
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
  const scorecard = computeInningsScorecard(ballsNewestFirst, match, currentCycle, currentInnings);

  const inningsBalls = ballsNewestFirst
    .filter((b) => b.cycle === currentCycle && b.innings === currentInnings)
    .sort((a, b) => a.seq - b.seq);

  let fours = 0;
  let sixes = 0;
  let dots = 0;
  let legalBalls = 0;
  for (const b of inningsBalls) {
    if (b.legal) legalBalls++;
    if (!b.wicket && b.extraType === null && b.runsBat === 4) fours++;
    if (!b.wicket && b.extraType === null && b.runsBat === 6) sixes++;
    if (!b.wicket && b.runsBat + b.extraRuns === 0) dots++;
  }

  let partRuns = 0;
  let partBalls = 0;
  for (let i = inningsBalls.length - 1; i >= 0; i--) {
    const b = inningsBalls[i];
    if (b.wicket) break;
    partRuns += b.runsBat + b.extraRuns;
    if (b.extraType !== 'wide') partBalls++;
  }

  const lastSixRuns = inningsBalls.slice(-6).reduce((sum, b) => sum + b.runsBat + b.extraRuns, 0);
  const lastTenBalls = inningsBalls.slice(-10);

  const currentBatter =
    scorecard.batters.find((bt) => bt.name === latest.batter) ?? null;
  const partnerBatter =
    scorecard.batters
      .filter((bt) => bt.name !== latest.batter && bt.outText === null)
      .slice(-1)[0] ?? null;
  const currentBowler =
    scorecard.bowlers.find((bw) => bw.name === latest.bowler) ?? null;

  let chase: ChaseInfo | null = null;
  let firstInningsSummary: { runs: number; wickets: number; overs: string } | null = null;
  if (currentInnings === 2) {
    const inn1 = computeInningsScorecard(ballsNewestFirst, match, currentCycle, 1);
    firstInningsSummary = { runs: inn1.runs, wickets: inn1.wickets, overs: inn1.overs };
    const target = inn1.runs + 1;
    const maxBalls = match.overs_per_innings * 6;
    const runsNeeded = Math.max(0, target - scorecard.runs);
    const ballsRemaining = Math.max(0, maxBalls - legalBalls);
    const requiredRate = ballsRemaining > 0 ? Number((runsNeeded / (ballsRemaining / 6)).toFixed(2)) : 0;
    const progressPct = target > 0 ? Math.min(100, Math.round((scorecard.runs / target) * 100)) : 0;
    chase = {
      firstInningsRuns: inn1.runs,
      target,
      runsNeeded,
      ballsRemaining,
      requiredRate,
      progressPct,
    };
  }

  const winProb = computeWinProbability(
    currentInnings,
    scorecard.runs,
    scorecard.wickets,
    legalBalls,
    match.overs_per_innings,
    chase
  );

  return {
    fours,
    sixes,
    dots,
    wickets: scorecard.wickets,
    lastSixRuns,
    currentBatter,
    partnerBatter,
    currentBowler,
    firstInningsSummary,
    chase,
    partnership: { runs: partRuns, balls: partBalls },
    lastTenBalls,
    winProb,
    recentOvers: scorecard.overBars,
  };
}
