import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { checkRateLimit, clearRateLimits, setRateLimitForTest } from '../../src/chat/rateLimit.js';

describe('rateLimit', () => {
  beforeEach(() => {
    clearRateLimits();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    clearRateLimits();
  });

  it('allows first 5 messages', () => {
    for (let i = 0; i < 5; i++) {
      const result = checkRateLimit(1);
      expect(result.allowed).toBe(true);
    }
  });

  it('blocks 6th message within window', () => {
    for (let i = 0; i < 5; i++) {
      checkRateLimit(1);
    }
    const result = checkRateLimit(1);
    expect(result.allowed).toBe(false);
    expect(result.retryAfter).toBeGreaterThan(0);
  });

  it('allows after window expires', () => {
    for (let i = 0; i < 5; i++) {
      checkRateLimit(1);
    }
    expect(checkRateLimit(1).allowed).toBe(false);

    // Advance time past window
    vi.advanceTimersByTime(11_000);

    expect(checkRateLimit(1).allowed).toBe(true);
  });

  it('tracks per user separately', () => {
    for (let i = 0; i < 5; i++) {
      expect(checkRateLimit(1).allowed).toBe(true);
    }
    expect(checkRateLimit(1).allowed).toBe(false);
    expect(checkRateLimit(2).allowed).toBe(true);
  });

  it('works with fake clock for testing', () => {
    const now = Date.now();
    setRateLimitForTest(1, 3, now + 5000);

    expect(checkRateLimit(1).allowed).toBe(true); // 4th message
    expect(checkRateLimit(1).allowed).toBe(true); // 5th message
    expect(checkRateLimit(1).allowed).toBe(false); // 6th message
  });
});