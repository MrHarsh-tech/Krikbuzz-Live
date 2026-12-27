import { complete } from './llm.js';
import { logger } from '../logger.js';

interface BallData {
  seq: number;
  batter: string;
  bowler: string;
  runs_bat: number;
  extra_type: string | null;
  extra_runs: number;
  wicket: boolean;
  wicket_kind: string | null;
  over: number;
  innings: number;
}

const COMMENTARY_SYSTEM_PROMPT = `You are a cricket commentator. Write exactly ONE line (max 20 words) about this delivery. Use ONLY the facts provided. Do not mention any player, number or event that is not in the data.`;

function buildCommentaryPrompt(ball: BallData): string {
  const totalRuns = ball.runs_bat + ball.extra_runs;
  let desc = '';

  if (ball.extra_type === 'wide') {
    desc = `Wide ball, ${ball.extra_runs} run${ball.extra_runs > 1 ? 's' : ''} extra`;
  } else if (ball.extra_type === 'noball') {
    desc = `No ball, ${ball.extra_runs} run${ball.extra_runs > 1 ? 's' : ''} extra`;
  } else if (ball.wicket) {
    desc = `Wicket! ${ball.batter} out ${ball.wicket_kind}, bowled ${ball.bowler}`;
  } else if (ball.runs_bat === 4) {
    desc = `FOUR! ${ball.batter} hits ${ball.bowler} for four`;
  } else if (ball.runs_bat === 6) {
    desc = `SIX! ${ball.batter} smashes ${ball.bowler} for six`;
  } else if (ball.runs_bat > 0) {
    desc = `${ball.runs_bat} run${ball.runs_bat > 1 ? 's' : ''} to ${ball.batter} off ${ball.bowler}`;
  } else {
    desc = `Dot ball from ${ball.bowler} to ${ball.batter}`;
  }

  return `Ball data: Over ${ball.over + 1}, Innings ${ball.innings}, Batter: ${ball.batter}, Bowler: ${ball.bowler}, Runs: ${totalRuns} (bat: ${ball.runs_bat}, extra: ${ball.extra_type || 'none'}${ball.extra_runs ? ` +${ball.extra_runs}` : ''}), Wicket: ${ball.wicket ? 'yes (' + ball.wicket_kind + ')' : 'no'}. Description: ${desc}. Write a one-line commentary (max 20 words).`;
}

export function fallbackCommentary(ball: BallData): string {
  const batterLast = ball.batter.split(' ').pop() || ball.batter;
  const bowlerLast = ball.bowler.split(' ').pop() || ball.bowler;

  if (ball.wicket) {
    if (ball.wicket_kind === 'run out') {
      return `${batterLast} is run out!`;
    }
    return `WICKET! ${batterLast} ${ball.wicket_kind} by ${bowlerLast}.`;
  }
  if (ball.extra_type === 'wide') {
    return `Wide ball from ${bowlerLast}, +${ball.extra_runs}.`;
  }
  if (ball.extra_type === 'noball') {
    return `No ball from ${bowlerLast}, +${ball.extra_runs}.`;
  }
  if (ball.runs_bat === 4) {
    return `${batterLast} drives ${bowlerLast} for four.`;
  }
  if (ball.runs_bat === 6) {
    return `${batterLast} launches ${bowlerLast} for six!`;
  }
  if (ball.runs_bat > 0) {
    return `${batterLast} takes +${ball.runs_bat} off ${bowlerLast}.`;
  }
  return `Dot ball from ${bowlerLast} to ${batterLast}.`;
}

export async function generateCommentary(ball: BallData): Promise<string | null> {
  const prompt = buildCommentaryPrompt(ball);

  const result = await complete({
    system: COMMENTARY_SYSTEM_PROMPT,
    user: prompt,
    timeoutMs: 2000,
    temperature: 0.7,
  });

  if (!result) {
    logger.debug({ seq: ball.seq }, 'Using fallback commentary');
    return fallbackCommentary(ball);
  }

  // Ensure it's not too long
  const words = result.trim().split(/\s+/);
  if (words.length > 25) {
    return fallbackCommentary(ball);
  }

  return result.trim();
}