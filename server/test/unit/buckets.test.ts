import { describe, it, expect } from 'vitest';
import { bucketOf, pointsFor, isValidBucket } from '../../src/predictions/buckets.js';

describe('bucketOf', () => {
  it('returns 0-5 for 0-5 runs', () => {
    for (let i = 0; i <= 5; i++) {
      expect(bucketOf(i)).toBe('0-5');
    }
  });

  it('returns 6-10 for 6-10 runs', () => {
    for (let i = 6; i <= 10; i++) {
      expect(bucketOf(i)).toBe('6-10');
    }
  });

  it('returns 11+ for 11+ runs', () => {
    for (let i = 11; i <= 50; i++) {
      expect(bucketOf(i)).toBe('11+');
    }
  });
});

describe('pointsFor', () => {
  it('exact match = 10 points', () => {
    expect(pointsFor('0-5', '0-5')).toBe(10);
    expect(pointsFor('6-10', '6-10')).toBe(10);
    expect(pointsFor('11+', '11+')).toBe(10);
  });

  it('adjacent buckets = 3 points', () => {
    expect(pointsFor('0-5', '6-10')).toBe(3);
    expect(pointsFor('6-10', '0-5')).toBe(3);
    expect(pointsFor('6-10', '11+')).toBe(3);
    expect(pointsFor('11+', '6-10')).toBe(3);
  });

  it('non-adjacent = 0 points', () => {
    expect(pointsFor('0-5', '11+')).toBe(0);
    expect(pointsFor('11+', '0-5')).toBe(0);
  });
});

describe('isValidBucket', () => {
  it('validates correct buckets', () => {
    expect(isValidBucket('0-5')).toBe(true);
    expect(isValidBucket('6-10')).toBe(true);
    expect(isValidBucket('11+')).toBe(true);
  });

  it('rejects invalid buckets', () => {
    expect(isValidBucket('0-4')).toBe(false);
    expect(isValidBucket('5-10')).toBe(false);
    expect(isValidBucket('10+')).toBe(false);
    expect(isValidBucket('')).toBe(false);
  });
});