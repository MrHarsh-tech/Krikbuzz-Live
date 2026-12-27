import { logger } from '../logger.js';

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const userLimits = new Map<number, RateLimitEntry>();
const WINDOW_MS = 10_000; // 10 seconds
const MAX_MESSAGES = 5;

export function checkRateLimit(userId: number): { allowed: boolean; retryAfter?: number } {
  const now = Date.now();
  const entry = userLimits.get(userId);

  if (!entry || now > entry.resetAt) {
    userLimits.set(userId, { count: 1, resetAt: now + WINDOW_MS });
    return { allowed: true };
  }

  if (entry.count >= MAX_MESSAGES) {
    const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
    return { allowed: false, retryAfter };
  }

  entry.count++;
  return { allowed: true };
}

export function resetRateLimit(userId: number): void {
  userLimits.delete(userId);
}

// For testing with fake clock
export function setRateLimitForTest(userId: number, count: number, resetAt: number): void {
  userLimits.set(userId, { count, resetAt });
}

export function clearRateLimits(): void {
  userLimits.clear();
}