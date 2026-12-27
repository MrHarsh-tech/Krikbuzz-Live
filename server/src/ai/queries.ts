import { getPool } from '../db/pool.js';

export interface CurrentScoreFacts {
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
  innings: number;
  cycle: number;
  target?: number;
  runsNeeded?: number;
  ballsRemaining?: number;
  requiredRate?: number;
}

export interface TopScorerFacts {
  batter: string;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
}

export interface TopWicketTakerFacts {
  bowler: string;
  wickets: number;
  runsConceded: number;
  legalBalls: number;
}

export interface BatterRunsFacts {
  batter: string;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  strikeRate: number;
}

export interface BowlerFiguresFacts {
  bowler: string;
  wickets: number;
  runsConceded: number;
  legalBalls: number;
  overs: string;
  economy: number;
}

export interface BoundariesFacts {
  fours: number;
  sixes: number;
}

export interface ExtrasFacts {
  wides: number;
  noBalls: number;
  total: number;
}

export interface PartnershipFacts {
  runs: number;
  balls: number;
}

export interface WinProbFacts {
  teamA: string;
  teamB: string;
  teamAProb: number;
  teamBProb: number;
  estimateNote: string;
}

export interface LastNBallsFacts {
  balls: Array<{
    seq: number;
    over: number;
    ballInOver: number;
    batter: string;
    bowler: string;
    runs: number;
    wicket: boolean;
    wicketKind: string | null;
    extraType: string | null;
  }>;
}

export interface RunRateFacts {
  runRate: number;
  runs: number;
  legalBalls: number;
}

export interface InningsTotalFacts {
  innings: number;
  runs: number;
  wickets: number;
  overs: string;
}

export interface MatchFactsBundle {
  score: CurrentScoreFacts | null;
  topScorer: TopScorerFacts | null;
  topWicketTaker: TopWicketTakerFacts | null;
  boundaries: BoundariesFacts;
  extras: ExtrasFacts;
  partnership: PartnershipFacts;
  requiredRate: number | null;
  winProb: WinProbFacts | null;
}

async function getLatestCycleAndInnings(matchId: string): Promise<{ cycle: number; innings: number } | null> {
  const pool = getPool();
  const { rows } = await pool.query(
    'SELECT cycle, innings FROM balls WHERE match_id = $1 ORDER BY seq DESC LIMIT 1',
    [matchId]
  );
  if (rows.length === 0) return null;
  return { cycle: Number(rows[0].cycle), innings: Number(rows[0].innings) };
}

export async function getCurrentScore(matchId: string): Promise<CurrentScoreFacts | null> {
  const pool = getPool();
  const latest = await getLatestCycleAndInnings(matchId);
  if (!latest) return null;

  const { rows: matchRows } = await pool.query(
    'SELECT overs_per_innings FROM matches WHERE id = $1',
    [matchId]
  );
  const oversPerInnings = Number(matchRows[0]?.overs_per_innings ?? 5);

  const { rows } = await pool.query(
    `SELECT COALESCE(SUM(runs_bat + extra_runs), 0) AS runs,
            COUNT(*) FILTER (WHERE wicket = true) AS wickets,
            COUNT(*) FILTER (WHERE legal = true) AS legal_balls
     FROM balls
     WHERE match_id = $1 AND cycle = $2 AND innings = $3`,
    [matchId, latest.cycle, latest.innings]
  );

  const runs = parseInt(rows[0].runs, 10);
  const wickets = parseInt(rows[0].wickets, 10);
  const legalBalls = parseInt(rows[0].legal_balls, 10);
  const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
  const runRate = legalBalls > 0 ? Number((runs / (legalBalls / 6)).toFixed(2)) : 0;

  const facts: CurrentScoreFacts = {
    runs,
    wickets,
    overs,
    runRate,
    innings: latest.innings,
    cycle: latest.cycle,
  };

  if (latest.innings === 2) {
    const { rows: inn1Rows } = await pool.query(
      `SELECT COALESCE(SUM(runs_bat + extra_runs), 0) AS runs
       FROM balls WHERE match_id = $1 AND cycle = $2 AND innings = 1`,
      [matchId, latest.cycle]
    );
    const inn1Runs = parseInt(inn1Rows[0].runs, 10);
    const target = inn1Runs + 1;
    const maxBalls = oversPerInnings * 6;
    const runsNeeded = Math.max(0, target - runs);
    const ballsRemaining = Math.max(0, maxBalls - legalBalls);
    const requiredRate = ballsRemaining > 0 ? Number((runsNeeded / (ballsRemaining / 6)).toFixed(2)) : 0;
    facts.target = target;
    facts.runsNeeded = runsNeeded;
    facts.ballsRemaining = ballsRemaining;
    facts.requiredRate = requiredRate;
  }

  return facts;
}

export async function getTopScorer(matchId: string, innings?: number): Promise<TopScorerFacts | null> {
  const pool = getPool();
  const latest = await getLatestCycleAndInnings(matchId);
  if (!latest) return null;

  const targetInnings = innings ?? latest.innings;
  const { rows } = await pool.query(
    `SELECT batter,
            COALESCE(SUM(runs_bat), 0) AS runs,
            COUNT(*) FILTER (WHERE extra_type IS DISTINCT FROM 'wide') AS balls_faced,
            COUNT(*) FILTER (WHERE runs_bat = 4 AND extra_type IS NULL) AS fours,
            COUNT(*) FILTER (WHERE runs_bat = 6 AND extra_type IS NULL) AS sixes
     FROM balls
     WHERE match_id = $1 AND cycle = $2 AND innings = $3
     GROUP BY batter
     ORDER BY runs DESC, balls_faced ASC
     LIMIT 1`,
    [matchId, latest.cycle, targetInnings]
  );

  if (rows.length === 0) return null;
  return {
    batter: rows[0].batter,
    runs: parseInt(rows[0].runs, 10),
    ballsFaced: parseInt(rows[0].balls_faced, 10),
    fours: parseInt(rows[0].fours, 10),
    sixes: parseInt(rows[0].sixes, 10),
  };
}

export async function getTopWicketTaker(matchId: string, innings?: number): Promise<TopWicketTakerFacts | null> {
  const pool = getPool();
  const latest = await getLatestCycleAndInnings(matchId);
  if (!latest) return null;

  const targetInnings = innings ?? latest.innings;
  const { rows } = await pool.query(
    `SELECT bowler,
            COUNT(*) FILTER (WHERE wicket = true) AS wickets,
            COALESCE(SUM(runs_bat + extra_runs), 0) AS runs_conceded,
            COUNT(*) FILTER (WHERE legal = true) AS legal_balls
     FROM balls
     WHERE match_id = $1 AND cycle = $2 AND innings = $3
     GROUP BY bowler
     HAVING COUNT(*) FILTER (WHERE wicket = true) > 0
     ORDER BY wickets DESC, runs_conceded ASC
     LIMIT 1`,
    [matchId, latest.cycle, targetInnings]
  );

  if (rows.length === 0) return null;
  return {
    bowler: rows[0].bowler,
    wickets: parseInt(rows[0].wickets, 10),
    runsConceded: parseInt(rows[0].runs_conceded, 10),
    legalBalls: parseInt(rows[0].legal_balls, 10),
  };
}

export async function getBatterRuns(matchId: string, batterName: string): Promise<BatterRunsFacts | null> {
  if (!batterName) return null;
  const pool = getPool();
  const latest = await getLatestCycleAndInnings(matchId);
  if (!latest) return null;

  const { rows } = await pool.query(
    `SELECT batter,
            COALESCE(SUM(runs_bat), 0) AS runs,
            COUNT(*) FILTER (WHERE extra_type IS DISTINCT FROM 'wide') AS balls_faced,
            COUNT(*) FILTER (WHERE runs_bat = 4 AND extra_type IS NULL) AS fours,
            COUNT(*) FILTER (WHERE runs_bat = 6 AND extra_type IS NULL) AS sixes
     FROM balls
     WHERE match_id = $1 AND cycle = $2 AND innings = $3
       AND LOWER(batter) LIKE '%' || LOWER($4) || '%'
     GROUP BY batter
     ORDER BY runs DESC
     LIMIT 1`,
    [matchId, latest.cycle, latest.innings, batterName]
  );

  if (rows.length === 0) return null;
  const r = rows[0];
  const runs = parseInt(r.runs, 10);
  const ballsFaced = parseInt(r.balls_faced, 10);
  return {
    batter: r.batter,
    runs,
    ballsFaced,
    fours: parseInt(r.fours, 10),
    sixes: parseInt(r.sixes, 10),
    strikeRate: ballsFaced > 0 ? Number(((runs / ballsFaced) * 100).toFixed(2)) : 0,
  };
}

export async function getBowlerFigures(matchId: string, bowlerName: string): Promise<BowlerFiguresFacts | null> {
  if (!bowlerName) return null;
  const pool = getPool();
  const latest = await getLatestCycleAndInnings(matchId);
  if (!latest) return null;

  const { rows } = await pool.query(
    `SELECT bowler,
            COUNT(*) FILTER (WHERE wicket = true) AS wickets,
            COALESCE(SUM(runs_bat + extra_runs), 0) AS runs_conceded,
            COUNT(*) FILTER (WHERE legal = true) AS legal_balls
     FROM balls
     WHERE match_id = $1 AND cycle = $2 AND innings = $3
       AND LOWER(bowler) LIKE '%' || LOWER($4) || '%'
     GROUP BY bowler
     ORDER BY wickets DESC, runs_conceded ASC
     LIMIT 1`,
    [matchId, latest.cycle, latest.innings, bowlerName]
  );

  if (rows.length === 0) return null;
  const r = rows[0];
  const legalBalls = parseInt(r.legal_balls, 10);
  const runsConceded = parseInt(r.runs_conceded, 10);
  return {
    bowler: r.bowler,
    wickets: parseInt(r.wickets, 10),
    runsConceded,
    legalBalls,
    overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
    economy: legalBalls > 0 ? Number((runsConceded / (legalBalls / 6)).toFixed(2)) : 0,
  };
}

export async function getBoundaries(matchId: string, innings?: number): Promise<BoundariesFacts | null> {
  const pool = getPool();
  const latest = await getLatestCycleAndInnings(matchId);
  if (!latest) return { fours: 0, sixes: 0 };

  const targetInnings = innings ?? latest.innings;
  const { rows } = await pool.query(
    `SELECT COUNT(*) FILTER (WHERE runs_bat = 4 AND extra_type IS NULL) AS fours,
            COUNT(*) FILTER (WHERE runs_bat = 6 AND extra_type IS NULL) AS sixes
     FROM balls
     WHERE match_id = $1 AND cycle = $2 AND innings = $3`,
    [matchId, latest.cycle, targetInnings]
  );

  return {
    fours: parseInt(rows[0].fours, 10),
    sixes: parseInt(rows[0].sixes, 10),
  };
}

export async function getExtras(matchId: string, innings?: number): Promise<ExtrasFacts | null> {
  const pool = getPool();
  const latest = await getLatestCycleAndInnings(matchId);
  if (!latest) return { wides: 0, noBalls: 0, total: 0 };

  const targetInnings = innings ?? latest.innings;
  const { rows } = await pool.query(
    `SELECT COUNT(*) FILTER (WHERE extra_type = 'wide') AS wides,
            COUNT(*) FILTER (WHERE extra_type = 'noball') AS no_balls,
            COALESCE(SUM(extra_runs), 0) AS total
     FROM balls
     WHERE match_id = $1 AND cycle = $2 AND innings = $3`,
    [matchId, latest.cycle, targetInnings]
  );

  return {
    wides: parseInt(rows[0].wides, 10),
    noBalls: parseInt(rows[0].no_balls, 10),
    total: parseInt(rows[0].total, 10),
  };
}

export async function getPartnership(matchId: string): Promise<PartnershipFacts> {
  const pool = getPool();
  const latest = await getLatestCycleAndInnings(matchId);
  if (!latest) return { runs: 0, balls: 0 };

  const { rows } = await pool.query(
    `SELECT runs_bat, extra_runs, extra_type, wicket
     FROM balls
     WHERE match_id = $1 AND cycle = $2 AND innings = $3
     ORDER BY seq DESC`,
    [matchId, latest.cycle, latest.innings]
  );

  let runs = 0;
  let balls = 0;
  for (const r of rows) {
    if (r.wicket) break;
    runs += Number(r.runs_bat) + Number(r.extra_runs);
    if (r.extra_type !== 'wide') balls++;
  }
  return { runs, balls };
}

export async function getWinProbability(matchId: string): Promise<WinProbFacts | null> {
  const pool = getPool();
  const { rows: matchRows } = await pool.query(
    'SELECT team_a, team_b, overs_per_innings FROM matches WHERE id = $1',
    [matchId]
  );
  if (matchRows.length === 0) return null;

  const teamA = matchRows[0].team_a as string;
  const teamB = matchRows[0].team_b as string;
  const oversPerInnings = Number(matchRows[0].overs_per_innings);
  const maxBalls = Math.max(1, oversPerInnings * 6);
  const score = await getCurrentScore(matchId);

  let teamAProb = 50;
  if (score) {
    const [ov, b] = score.overs.split('.').map(Number);
    const legalBalls = ov * 6 + b;
    const wicketsInHand = Math.max(0, 10 - score.wickets);

    if (score.innings === 1) {
      const expectedRuns = (legalBalls / 6) * 8.0;
      const runDelta = score.runs - expectedRuns;
      const wicketFactor = (wicketsInHand - 8.5) * 4.5;
      teamAProb = Math.round(50 + runDelta * 1.4 + wicketFactor);
    } else if (score.target !== undefined) {
      if ((score.runsNeeded ?? 0) <= 0) {
        teamAProb = 2;
      } else if ((score.ballsRemaining ?? 0) <= 0 || score.wickets >= 10) {
        teamAProb = 98;
      } else {
        const currentRR = legalBalls > 0 ? score.runs / (legalBalls / 6) : 7.5;
        const pressure = (score.requiredRate ?? 0) - Math.max(4, currentRR);
        const teamBProb =
          50 - pressure * 4.5 + (wicketsInHand - 6) * 4.5 + ((score.ballsRemaining ?? 0) / maxBalls) * 6;
        teamAProb = Math.round(100 - teamBProb);
      }
    }
  }

  teamAProb = Math.max(5, Math.min(95, teamAProb));
  return {
    teamA,
    teamB,
    teamAProb,
    teamBProb: 100 - teamAProb,
    estimateNote: 'Estimate based only on current match state.',
  };
}

export async function getLastNBalls(matchId: string, n: number): Promise<LastNBallsFacts | null> {
  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT seq, over, ball_in_over, batter, bowler, runs_bat, extra_type, extra_runs, wicket, wicket_kind
     FROM balls WHERE match_id = $1 ORDER BY seq DESC LIMIT $2`,
    [matchId, Math.min(Math.max(1, n), 12)]
  );

  if (rows.length === 0) return null;

  return {
    balls: rows.reverse().map(r => ({
      seq: Number(r.seq),
      over: Number(r.over),
      ballInOver: Number(r.ball_in_over),
      batter: r.batter,
      bowler: r.bowler,
      runs: Number(r.runs_bat) + Number(r.extra_runs),
      wicket: Boolean(r.wicket),
      wicketKind: r.wicket_kind,
      extraType: r.extra_type,
    })),
  };
}

export async function getRunRate(matchId: string, innings?: number): Promise<RunRateFacts | null> {
  const pool = getPool();
  const latest = await getLatestCycleAndInnings(matchId);
  if (!latest) return { runRate: 0, runs: 0, legalBalls: 0 };

  const targetInnings = innings ?? latest.innings;
  const { rows } = await pool.query(
    `SELECT COALESCE(SUM(runs_bat + extra_runs), 0) AS runs,
            COUNT(*) FILTER (WHERE legal = true) AS legal_balls
     FROM balls
     WHERE match_id = $1 AND cycle = $2 AND innings = $3`,
    [matchId, latest.cycle, targetInnings]
  );

  const runs = parseInt(rows[0].runs, 10);
  const legalBalls = parseInt(rows[0].legal_balls, 10);
  return {
    runRate: legalBalls > 0 ? Number((runs / (legalBalls / 6)).toFixed(2)) : 0,
    runs,
    legalBalls,
  };
}

export async function getInningsTotal(matchId: string, innings: number): Promise<InningsTotalFacts | null> {
  const pool = getPool();
  const latest = await getLatestCycleAndInnings(matchId);
  if (!latest) return null;

  const { rows } = await pool.query(
    `SELECT COALESCE(SUM(runs_bat + extra_runs), 0) AS runs,
            COUNT(*) FILTER (WHERE wicket = true) AS wickets,
            COUNT(*) FILTER (WHERE legal = true) AS legal_balls
     FROM balls
     WHERE match_id = $1 AND cycle = $2 AND innings = $3`,
    [matchId, latest.cycle, innings]
  );

  const runs = parseInt(rows[0].runs, 10);
  const wickets = parseInt(rows[0].wickets, 10);
  const legalBalls = parseInt(rows[0].legal_balls, 10);
  return {
    innings,
    runs,
    wickets,
    overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
  };
}

export async function getMatchFactsBundle(matchId: string): Promise<MatchFactsBundle> {
  const [score, topScorer, topWicketTaker, boundaries, extras, partnership, winProb] = await Promise.all([
    getCurrentScore(matchId),
    getTopScorer(matchId),
    getTopWicketTaker(matchId),
    getBoundaries(matchId),
    getExtras(matchId),
    getPartnership(matchId),
    getWinProbability(matchId),
  ]);

  return {
    score,
    topScorer,
    topWicketTaker,
    boundaries: boundaries ?? { fours: 0, sixes: 0 },
    extras: extras ?? { wides: 0, noBalls: 0, total: 0 },
    partnership,
    requiredRate: score?.requiredRate ?? null,
    winProb,
  };
}
