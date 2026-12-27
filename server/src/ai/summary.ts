import { completeJson } from './llm.js';
import { logger } from '../logger.js';
import { getPool } from '../db/pool.js';

interface InningsAggregates {
  matchId: string;
  cycle: number;
  innings: number;
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
  topScorer: { name: string; runs: number; balls: number } | null;
  topBowler: { name: string; wickets: number; runs: number } | null;
  boundaries: { fours: number; sixes: number };
  extras: { wides: number; noBalls: number; total: number };
  lastWicket?: { batter: string; bowler: string; kind: string; over: number };
}

const SUMMARY_SYSTEM_PROMPT = `You are a cricket analyst. Given the innings aggregates, provide exactly 3 concise highlights (max 20 words each). Focus on key performances, turning points, and milestones. Return ONLY a JSON array of 3 strings.`;

function buildSummaryPrompt(agg: InningsAggregates): string {
  return `Innings ${agg.innings}, Cycle ${agg.cycle}:
Runs: ${agg.runs}/${agg.wickets} in ${agg.overs} overs (RR: ${agg.runRate})
Top scorer: ${agg.topScorer ? `${agg.topScorer.name} ${agg.topScorer.runs}(${agg.topScorer.balls})` : 'N/A'}
Top bowler: ${agg.topBowler ? `${agg.topBowler.name} ${agg.topBowler.wickets}/${agg.topBowler.runs}` : 'N/A'}
Boundaries: ${agg.boundaries.fours} 4s, ${agg.boundaries.sixes} 6s
Extras: ${agg.extras.wides} wd, ${agg.extras.noBalls} nb (${agg.extras.total} total)
${agg.lastWicket ? `Last wicket: ${agg.lastWicket.batter} b ${agg.lastWicket.bowler} (${agg.lastWicket.kind}) in over ${agg.lastWicket.over + 1}` : ''}
`;
}

function fallbackSummary(agg: InningsAggregates): string[] {
  const highlights: string[] = [];

  highlights.push(`Innings closed at ${agg.runs}/${agg.wickets} in ${agg.overs} overs (RR ${agg.runRate}).`);

  if (agg.topScorer) {
    highlights.push(`${agg.topScorer.name} top-scored with ${agg.topScorer.runs} off ${agg.topScorer.balls}.`);
  } else {
    highlights.push('No significant batting performance.');
  }

  if (agg.topBowler && agg.topBowler.wickets > 0) {
    highlights.push(`${agg.topBowler.name} took ${agg.topBowler.wickets} wickets for ${agg.topBowler.runs} runs.`);
  } else if (agg.boundaries.sixes > 0) {
    highlights.push(`${agg.boundaries.sixes} sixes and ${agg.boundaries.fours} fours hit.`);
  } else {
    highlights.push(`${agg.boundaries.fours} fours hit in the innings.`);
  }

  return highlights;
}

export async function generateInningsSummary(matchId: string, cycle: number, innings: number): Promise<void> {
  try {
    const pool = getPool();

    // Get balls for this innings
    const { rows: balls } = await pool.query(
      `SELECT * FROM balls WHERE match_id = $1 AND cycle = $2 AND innings = $3 ORDER BY seq ASC`,
      [matchId, cycle, innings]
    );

    if (balls.length === 0) return;

    // Compute aggregates
    let runs = 0, wickets = 0, legalBalls = 0, wides = 0, noBalls = 0, fours = 0, sixes = 0;
    const batterStats = new Map<string, { runs: number; balls: number }>();
    const bowlerStats = new Map<string, { wickets: number; runs: number }>();
    let lastWicket: InningsAggregates['lastWicket'] = undefined;

    for (const ball of balls) {
      runs += ball.runs_bat + ball.extra_runs;
      if (ball.wicket) {
        wickets++;
        lastWicket = {
          batter: ball.batter,
          bowler: ball.bowler,
          kind: ball.wicket_kind || 'out',
          over: ball.over,
        };
      }
      if (ball.legal) legalBalls++;
      if (ball.runs_bat === 4) fours++;
      if (ball.runs_bat === 6) sixes++;
      if (ball.extra_type === 'wide') wides++;
      if (ball.extra_type === 'noball') noBalls++;

      if (ball.legal) {
        const batterKey = ball.batter;
        const bStats = batterStats.get(batterKey) || { runs: 0, balls: 0 };
        bStats.runs += ball.runs_bat;
        bStats.balls += 1;
        batterStats.set(batterKey, bStats);
      }

      const bowlerKey = ball.bowler;
      const bwStats = bowlerStats.get(bowlerKey) || { wickets: 0, runs: 0 };
      bwStats.runs += ball.runs_bat + ball.extra_runs;
      if (ball.wicket) bwStats.wickets++;
      bowlerStats.set(bowlerKey, bwStats);
    }

    const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
    const runRate = legalBalls > 0 ? Number((runs / (legalBalls / 6)).toFixed(2)) : 0;

    const topScorer = Array.from(batterStats.entries())
      .sort((a, b) => b[1].runs - a[1].runs)[0];
    const topBowler = Array.from(bowlerStats.entries())
      .filter(([, v]) => v.wickets > 0)
      .sort((a, b) => b[1].wickets - a[1].wickets || a[1].runs - b[1].runs)[0];

    const aggregates: InningsAggregates = {
      matchId,
      cycle,
      innings,
      runs,
      wickets,
      overs,
      runRate,
      topScorer: topScorer ? { name: topScorer[0], runs: topScorer[1].runs, balls: topScorer[1].balls } : null,
      topBowler: topBowler ? { name: topBowler[0], wickets: topBowler[1].wickets, runs: topBowler[1].runs } : null,
      boundaries: { fours, sixes },
      extras: { wides, noBalls, total: wides + noBalls },
      lastWicket,
    };

    // Generate summary via LLM
    const prompt = buildSummaryPrompt(aggregates);
    const highlights = await completeJson<string[]>({
      system: SUMMARY_SYSTEM_PROMPT,
      user: prompt,
      json: true,
      timeoutMs: 3000,
      temperature: 0.5,
    });

    const finalHighlights = highlights && highlights.length === 3
      ? highlights
      : fallbackSummary(aggregates);

    // Store in database
    await pool.query(
      `INSERT INTO innings_summaries (match_id, cycle, innings, summary)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (match_id, cycle, innings) DO UPDATE SET summary = $4`,
      [matchId, cycle, innings, JSON.stringify(finalHighlights)]
    );

    logger.info({ matchId, cycle, innings }, 'Innings summary generated');
  } catch (err) {
    logger.error({ err, matchId, cycle, innings }, 'Failed to generate innings summary');
  }
}

export async function getInningsSummary(matchId: string, cycle: number, innings: number): Promise<string[] | null> {
  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT summary FROM innings_summaries WHERE match_id = $1 AND cycle = $2 AND innings = $3`,
    [matchId, cycle, innings]
  );
  return rows[0]?.summary || null;
}