import { describe, it, expect } from 'vitest';
import { SeededRNG } from '../../src/sim/rng.js';

describe('SeededRNG', () => {
  it('produces deterministic sequence', () => {
    const rng1 = new SeededRNG(42);
    const rng2 = new SeededRNG(42);

    for (let i = 0; i < 100; i++) {
      expect(rng1.next()).toBe(rng2.next());
    }
  });

  it('produces different sequences for different seeds', () => {
    const rng1 = new SeededRNG(42);
    const rng2 = new SeededRNG(43);

    let same = true;
    for (let i = 0; i < 10; i++) {
      if (rng1.next() !== rng2.next()) {
        same = false;
        break;
      }
    }
    expect(same).toBe(false);
  });

  it('nextInt returns values in range', () => {
    const rng = new SeededRNG(123);
    for (let i = 0; i < 100; i++) {
      const val = rng.nextInt(10);
      expect(val).toBeGreaterThanOrEqual(0);
      expect(val).toBeLessThan(10);
    }
  });

  it('weightedChoice respects weights', () => {
    const rng = new SeededRNG(42);
    const items = [
      { weight: 100, value: 'a' },
      { weight: 1, value: 'b' },
    ];

    let aCount = 0;
    for (let i = 0; i < 1000; i++) {
      if (rng.weightedChoice(items) === 'a') aCount++;
    }
    // Should heavily favor 'a'
    expect(aCount).toBeGreaterThan(900);
  });
});