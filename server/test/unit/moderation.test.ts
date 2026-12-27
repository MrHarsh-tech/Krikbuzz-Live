import { describe, it, expect } from 'vitest';
import { normalizeText, checkBlocklist, normalizeForBlocklist } from '../../src/chat/moderation.js';

describe('normalizeText', () => {
  it('lowercases text', () => {
    expect(normalizeText('HELLO')).toBe('hello');
  });

  it('replaces leetspeak', () => {
    expect(normalizeText('h3llo')).toBe('hello');
    expect(normalizeText('h@llo')).toBe('hallo');
    expect(normalizeText('h1llo')).toBe('hillo');
    expect(normalizeText('h0llo')).toBe('hollo');
    expect(normalizeText('h5llo')).toBe('hsllo');
    expect(normalizeText('h7llo')).toBe('htllo');
  });

  it('collapses repeated characters (3+ to 1)', () => {
    // 4 l's -> llll matches (greedy 3+), replaced with single l -> helo
    expect(normalizeText('hellllo')).toBe('helo');
    // 5 e's -> eeeee matches (greedy 3+), replaced with single e -> hello (ll stays as 2)
    expect(normalizeText('heeeello')).toBe('hello');
    // only 2 repeats, stays
    expect(normalizeText('helloo')).toBe('helloo');
  });

  it('removes symbols between letters', () => {
    expect(normalizeText('f.u.c.k')).toBe('fuck');
    expect(normalizeText('s-h-i-t')).toBe('shit');
  });

  it('removes non-alphanumeric except spaces', () => {
    // hello!@#$ world -> leetspeak: helloia#s world -> between: a#s -> as -> helloias world
    expect(normalizeText('hello!@#$ world')).toBe('helloias world');
  });
});

describe('normalizeForBlocklist', () => {
  it('collapses all repeated characters', () => {
    expect(normalizeForBlocklist('fuuuuck')).toBe('fuck');
    expect(normalizeForBlocklist('shiiiiit')).toBe('shit');
  });

  it('handles leetspeak + repeated', () => {
    // f@ck -> @ -> a -> fack
    expect(normalizeForBlocklist('f@ck')).toBe('fack');
    // f@uuuck -> f a u u u c k -> repeated: uuu -> u -> fauck
    expect(normalizeForBlocklist('f@uuuck')).toBe('fauck');
  });
});

describe('checkBlocklist', () => {
  it('detects blocked words', () => {
    const result = checkBlocklist('this is fuck bad');
    expect(result).not.toBeNull();
    expect(result?.blocked).toBe(true);
  });

  it('detects with repeated chars via aggressive normalization', () => {
    const result = checkBlocklist('fuuuuck');
    expect(result).not.toBeNull();
  });

  it('detects with symbols between letters', () => {
    const result = checkBlocklist('f.u.c.k');
    expect(result).not.toBeNull();
  });

  it('allows clean text', () => {
    const result = checkBlocklist('great match today');
    expect(result).toBeNull();
  });

  it('allows cricket terms', () => {
    const result = checkBlocklist('six four wicket boundary');
    expect(result).toBeNull();
  });

  it('allows cricket terms that sound like bad words', () => {
    // "cunt" is in blocklist but "count" is ok
    expect(checkBlocklist('count the runs')).toBeNull();
    // "dick" is in blocklist but "wicket" is ok
    expect(checkBlocklist('wicket fell')).toBeNull();
  });
});