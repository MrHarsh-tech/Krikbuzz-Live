import { describe, it, expect } from 'vitest';
import { numericCheck, buildTemplateAnswer } from '../../src/ai/numericCheck.js';

describe('numericCheck', () => {
  it('allows numbers present in facts', () => {
    const facts = { runs: 150, wickets: 3, overs: '25.2', runRate: 5.9 };
    const answer = 'The score is 150/3 in 25.2 overs at 5.9 run rate';
    const result = numericCheck(answer, facts);
    expect(result.allowed).toBe(true);
  });

  it('rejects invented numbers', () => {
    const facts = { runs: 150, wickets: 3 };
    const answer = 'The score is 200/3'; // 200 not in facts
    const result = numericCheck(answer, facts);
    expect(result.allowed).toBe(false);
  });

  it('allows formatted numbers like 4.2', () => {
    const facts = { overs: '4.2', legalBalls: 26 };
    const answer = 'We are at 4.2 overs';
    const result = numericCheck(answer, facts);
    expect(result.allowed).toBe(true);
  });

  it('rejects numbers not in facts at all', () => {
    const facts = { runs: 100, wickets: 2 };
    const answer = 'The team needs 50 runs'; // 50 not in facts
    const result = numericCheck(answer, facts);
    expect(result.allowed).toBe(false);
  });

  it('handles multiple numbers', () => {
    const facts = { runs: 150, wickets: 3, overs: '25.2', runRate: 5.9 };
    const answer = 'Score: 150/3, Overs: 25.2, RR: 5.9';
    const result = numericCheck(answer, facts);
    expect(result.allowed).toBe(true);
  });
});

describe('buildTemplateAnswer', () => {
  it('generates current_score template', () => {
    const facts = { runs: 150, wickets: 3, overs: '25.2', runRate: 5.9, innings: 1, cycle: 1 };
    const answer = buildTemplateAnswer('current_score', facts);
    expect(answer).toContain('150/3');
    expect(answer).toContain('25.2');
    expect(answer).toContain('5.9');
  });

  it('generates top_scorer template', () => {
    const facts = { batter: 'V. Kohli', runs: 75, ballsFaced: 50, fours: 8, sixes: 2 };
    const answer = buildTemplateAnswer('top_scorer', facts);
    expect(answer).toContain('V. Kohli');
    expect(answer).toContain('75');
    expect(answer).toContain('50');
  });

  it('generates batter_runs template', () => {
    const facts = { batter: 'R. Sharma', runs: 45, ballsFaced: 30, fours: 5, sixes: 1, strikeRate: 150 };
    const answer = buildTemplateAnswer('batter_runs', facts);
    expect(answer).toContain('R. Sharma');
    expect(answer).toContain('45');
    expect(answer).toContain('30');
  });
});