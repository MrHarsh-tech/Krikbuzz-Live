import { logger } from '../logger.js';

export interface NumericCheckResult {
  allowed: boolean;
  sanitized?: string;
}

function extractNumbers(text: string): number[] {
  const numbers: number[] = [];
  const regex = /\b\d+(?:\.\d+)?\b/g;
  let match;
  while ((match = regex.exec(text)) !== null) {
    const num = parseFloat(match[0]);
    if (!isNaN(num)) numbers.push(num);
  }
  return numbers;
}

function numberExistsInFacts(num: number, facts: any): boolean {
  const factStr = JSON.stringify(facts);
  const numStr = num.toString();
  if (factStr.includes(numStr)) return true;

  if (Number.isInteger(num) && factStr.includes(num + '.0')) return true;

  return false;
}

export function numericCheck(answer: string, facts: any): NumericCheckResult {
  const numbersInAnswer = extractNumbers(answer);

  for (const num of numbersInAnswer) {
    if (!numberExistsInFacts(num, facts)) {
      logger.warn({ answer, facts, invalidNumber: num }, 'Numeric check failed - invented number detected');
      return { allowed: false };
    }
  }

  return { allowed: true, sanitized: answer };
}

export function buildTemplateAnswer(intent: string, facts: any): string {
  switch (intent) {
    case 'current_score':
      return facts.target
        ? `Current score: ${facts.runs}/${facts.wickets} in ${facts.overs} overs (RR: ${facts.runRate}). Target: ${facts.target}, need ${facts.runsNeeded} off ${facts.ballsRemaining} balls (Req: ${facts.requiredRate}).`
        : `Current score: ${facts.runs}/${facts.wickets} in ${facts.overs} overs (RR: ${facts.runRate}).`;
    case 'target_need':
      return facts.target
        ? `Target is ${facts.target}. Need ${facts.runsNeeded} runs off ${facts.ballsRemaining} balls (Req rate: ${facts.requiredRate}).`
        : `This is Innings 1 (${facts.runs}/${facts.wickets} in ${facts.overs} overs), so no target has been set yet.`;
    case 'win_prob':
      return `Estimated win probability (from current match state only): ${facts.teamA} ${facts.teamAProb}% vs ${facts.teamB} ${facts.teamBProb}%.`;
    case 'partnership':
      return `Current partnership: ${facts.runs} runs off ${facts.balls} balls.`;
    case 'top_scorer':
      return `Top scorer: ${facts.batter} with ${facts.runs} ${facts.runs === 1 ? 'run' : 'runs'} off ${facts.ballsFaced} ${facts.ballsFaced === 1 ? 'ball' : 'balls'} (${facts.fours} ${facts.fours === 1 ? 'four' : 'fours'}, ${facts.sixes} ${facts.sixes === 1 ? 'six' : 'sixes'}).`;
    case 'top_wicket_taker':
      return `Top wicket-taker: ${facts.bowler} with ${facts.wickets} ${facts.wickets === 1 ? 'wicket' : 'wickets'} for ${facts.runsConceded} runs.`;
    case 'batter_runs':
      return `${facts.batter} has scored ${facts.runs} runs off ${facts.ballsFaced} balls (SR: ${facts.strikeRate}, ${facts.fours} fours, ${facts.sixes} sixes).`;
    case 'bowler_figures':
      return `${facts.bowler}: ${facts.overs} overs, ${facts.wickets} ${facts.wickets === 1 ? 'wicket' : 'wickets'}, ${facts.runsConceded} runs (Econ: ${facts.economy}).`;
    case 'boundaries':
      return `Boundaries this innings: ${facts.fours} fours and ${facts.sixes} sixes (${facts.fours + facts.sixes} total).`;
    case 'extras':
      return `Extras this innings: ${facts.wides} wides, ${facts.noBalls} no-balls (${facts.total} total extra runs).`;
    case 'last_n_balls':
      if (!facts.balls?.length) return 'No balls bowled yet.';
      return facts.balls
        .map((b: any) => {
          let desc = `${b.over}.${b.ballInOver} ${b.batter} vs ${b.bowler}: `;
          if (b.wicket) desc += `W (${b.wicketKind})`;
          else if (b.extraType) desc += `${b.extraType} +${b.runs}`;
          else desc += b.runs;
          return desc;
        })
        .join('; ');
    case 'run_rate':
      return `Run rate: ${facts.runRate} (${facts.runs} runs off ${facts.legalBalls} legal balls).`;
    case 'innings_total':
      return `Innings ${facts.innings} total: ${facts.runs}/${facts.wickets} in ${facts.overs} overs.`;
    default:
      return "I can only answer from this match's recorded data, so I can't answer that.";
  }
}
