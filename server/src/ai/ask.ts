import { completeJson, complete, hasActiveLlmKey } from './llm.js';
import { logger } from '../logger.js';
import * as queries from './queries.js';
import { numericCheck, buildTemplateAnswer } from './numericCheck.js';

interface IntentResult {
  intent: string;
  params: Record<string, any>;
}

const REFUSAL_TEXT = "I can only answer from this match's recorded data, so I can't answer that.";

const OUTSIDE_DATA_PATTERN =
  /\b(ipl|world cup|t20i|odi|test match|ashes|bcci|icc|psl|bbl|career|all[- ]time|history|20\d{2}|19\d{2}|weather|president|prime minister|news|movie|song|stock|bitcoin)\b/i;

const KNOWN_PLAYERS = [
  'A. Sharma',
  'R. Singh',
  'V. Kohli',
  'S. Iyer',
  'H. Pandya',
  'R. Jadeja',
  'M. Dhoni',
  'B. Kumar',
  'M. Shami',
  'J. Bumrah',
  'Y. Chahal',
  'D. Warner',
  'S. Smith',
  'M. Labuschagne',
  'T. Head',
  'G. Maxwell',
  'M. Marsh',
  'A. Carey',
  'P. Cummins',
  'M. Starc',
  'J. Hazlewood',
  'A. Zampa',
];

function extractPlayerName(question: string): string | null {
  const lower = question.toLowerCase();
  for (const full of KNOWN_PLAYERS) {
    const surname = full.split(' ').pop()!.toLowerCase();
    if (lower.includes(full.toLowerCase()) || lower.includes(surname)) {
      return full;
    }
  }
  return null;
}

function extractInnings(question: string): number | undefined {
  const m = question.match(/innings?\s*([12])/i) || question.match(/([12])(?:st|nd)\s*innings?/i);
  return m ? Number(m[1]) : undefined;
}

/**
 * Deterministic code-first router: works even with zero LLM key and guarantees
 * outside questions (like "Who won IPL 2020?") are always refused.
 */
function routeByRules(question: string): IntentResult | null {
  const q = question.trim().toLowerCase();

  // Strictly refuse external / historical / off-topic questions first
  if (OUTSIDE_DATA_PATTERN.test(q)) {
    return { intent: 'unsupported', params: {} };
  }

  if (/\bwho will win|win prob|winning chance|odds|likely to win\b/.test(q)) {
    return { intent: 'win_prob', params: {} };
  }

  if (/\btarget|need to win|runs needed|balls left|balls remaining|required rate|rrr\b/.test(q)) {
    return { intent: 'target_need', params: {} };
  }

  if (/\bpartnership|stand\b/.test(q)) {
    return { intent: 'partnership', params: {} };
  }

  if (/\btop\s*scor|highest\s*scor|most\s*runs|leading\s*scor|best\s*bat/.test(q)) {
    return { intent: 'top_scorer', params: { innings: extractInnings(q) } };
  }

  if (/\bmost\s*wicket|top\s*wicket|leading\s*wicket|best\s*bowl|highest\s*wicket/.test(q)) {
    return { intent: 'top_wicket_taker', params: { innings: extractInnings(q) } };
  }

  if (/\bboundar|four|six|4s|6s\b/.test(q)) {
    return { intent: 'boundaries', params: { innings: extractInnings(q) } };
  }

  if (/\bextra|wide|no[- ]?ball\b/.test(q)) {
    return { intent: 'extras', params: { innings: extractInnings(q) } };
  }

  if (/\brun\s*rate|scoring\s*rate|crr\b/.test(q)) {
    return { intent: 'run_rate', params: { innings: extractInnings(q) } };
  }

  const lastBallsMatch = q.match(/last\s*(\d+)\s*balls?/);
  if (lastBallsMatch || /\brecent\s*balls\b/.test(q)) {
    const n = lastBallsMatch ? Math.min(12, Math.max(1, parseInt(lastBallsMatch[1], 10))) : 6;
    return { intent: 'last_n_balls', params: { n } };
  }

  const inningsNum = extractInnings(q);
  if (inningsNum && /\btotal|score\b/.test(q)) {
    return { intent: 'innings_total', params: { innings: inningsNum } };
  }

  if (/\bcurrent\s*score|what'?s?\s*the\s*score|match\s*score|score\b/.test(q)) {
    return { intent: 'current_score', params: {} };
  }

  const player = extractPlayerName(q);
  if (player) {
    if (/\bfigure|wicket|econ|bowled|bowling\b/.test(q)) {
      return { intent: 'bowler_figures', params: { bowler: player } };
    }
    return { intent: 'batter_runs', params: { batter: player } };
  }

  return null;
}

const INTENT_SYSTEM_PROMPT = `You are a query router for a cricket match app. Map the user's question to exactly one of these intents:

current_score, top_scorer, top_wicket_taker, batter_runs, bowler_figures, boundaries, extras, last_n_balls, run_rate, innings_total, partnership, target_need, win_prob, unsupported.

If the question asks about anything outside this live match (e.g., IPL, World Cup, career stats, other matches, opinions, news), return {"intent": "unsupported", "params": {}}.
Return ONLY valid JSON with "intent" and "params".`;

const PHRASE_SYSTEM_PROMPT = `Answer the user's question using ONLY the provided JSON facts. Do not invent or calculate any new numbers. If the answer is not in the facts, say you cannot answer from match data. Keep it concise (max 2 sentences).`;

async function routeIntent(question: string): Promise<IntentResult> {
  const ruleResult = routeByRules(question);
  if (ruleResult) return ruleResult;

  if (!hasActiveLlmKey()) {
    return { intent: 'unsupported', params: {} };
  }

  const result = await completeJson<IntentResult>({
    system: INTENT_SYSTEM_PROMPT,
    user: `Question: ${question}`,
    json: true,
    timeoutMs: 2000,
    temperature: 0,
  });

  if (!result) return { intent: 'unsupported', params: {} };

  const allowedIntents = [
    'current_score',
    'top_scorer',
    'top_wicket_taker',
    'batter_runs',
    'bowler_figures',
    'boundaries',
    'extras',
    'last_n_balls',
    'run_rate',
    'innings_total',
    'partnership',
    'target_need',
    'win_prob',
    'unsupported',
  ];

  return allowedIntents.includes(result.intent) ? result : { intent: 'unsupported', params: {} };
}

async function executeQuery(matchId: string, intent: string, params: Record<string, any>): Promise<any> {
  switch (intent) {
    case 'current_score':
    case 'target_need':
      return queries.getCurrentScore(matchId);
    case 'top_scorer':
      return queries.getTopScorer(matchId, params.innings);
    case 'top_wicket_taker':
      return queries.getTopWicketTaker(matchId, params.innings);
    case 'batter_runs':
      return queries.getBatterRuns(matchId, params.batter);
    case 'bowler_figures':
      return queries.getBowlerFigures(matchId, params.bowler);
    case 'boundaries':
      return queries.getBoundaries(matchId, params.innings);
    case 'extras':
      return queries.getExtras(matchId, params.innings);
    case 'partnership':
      return queries.getPartnership(matchId);
    case 'win_prob':
      return queries.getWinProbability(matchId);
    case 'last_n_balls':
      return queries.getLastNBalls(matchId, params.n || 6);
    case 'run_rate':
      return queries.getRunRate(matchId, params.innings);
    case 'innings_total':
      return queries.getInningsTotal(matchId, params.innings || 1);
    default:
      return null;
  }
}

// Numeric intents guaranteed directly from computed DB facts (zero hallucination risk)
const DIRECT_FACT_INTENTS = new Set([
  'current_score',
  'target_need',
  'top_scorer',
  'top_wicket_taker',
  'boundaries',
  'extras',
  'partnership',
  'win_prob',
  'run_rate',
  'innings_total',
  'batter_runs',
  'bowler_figures',
]);

export async function askMatch(matchId: string, question: string): Promise<string> {
  const { intent, params } = await routeIntent(question);

  if (intent === 'unsupported') {
    return REFUSAL_TEXT;
  }

  const facts = await executeQuery(matchId, intent, params);
  if (!facts) {
    return "I don't have that information for this match yet.";
  }

  // Always return deterministic verified answers for numeric/stat questions
  if (DIRECT_FACT_INTENTS.has(intent) || !hasActiveLlmKey()) {
    return buildTemplateAnswer(intent, facts);
  }

  const llmAnswer = await complete({
    system: PHRASE_SYSTEM_PROMPT,
    user: `Question: ${question}\n\nFacts: ${JSON.stringify(facts)}`,
    timeoutMs: 2000,
    temperature: 0.2,
  });

  if (!llmAnswer) {
    return buildTemplateAnswer(intent, facts);
  }

  const check = numericCheck(llmAnswer, facts);
  if (!check.allowed) {
    logger.info({ intent, question }, 'Numeric check failed, using template');
    return buildTemplateAnswer(intent, facts);
  }

  return llmAnswer.trim();
}
