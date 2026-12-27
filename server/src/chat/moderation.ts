import { completeJson } from '../ai/llm.js';
import { logger } from '../logger.js';

const BLOCKLIST = [
  'fuck', 'shit', 'bitch', 'asshole', 'bastard', 'cunt', 'dick', 'pussy',
  'nigger', 'nigga', 'faggot', 'retard', 'spic', 'chink', 'kike', 'wetback',
  'suck my', 'kill yourself', 'kys', 'go die', 'stfu', 'gtfo',
];

const LEET_MAP: Record<string, string> = {
  '4': 'a', '@': 'a', '3': 'e', '1': 'i', '!': 'i', '0': 'o', '5': 's', '$': 's', '7': 't', '+': 't',
};

function normalizeText(text: string): string {
  let normalized = text.toLowerCase();

  // Replace leetspeak
  normalized = normalized.split('').map(c => LEET_MAP[c] || c).join('');

  // Remove repeated characters (more than 2 in a row) - collapse to single char
  normalized = normalized.replace(/(.)\1{2,}/g, '$1');

  // Remove non-alphanumeric between letters (e.g., "f.u.c.k" -> "fuck")
  normalized = normalized.replace(/([a-z])[^a-z0-9]+([a-z])/g, '$1$2');

  // Remove all non-alphanumeric except spaces
  normalized = normalized.replace(/[^a-z0-9\s]/g, '');

  return normalized;
}

// More aggressive normalization for blocklist checking
function normalizeForBlocklist(text: string): string {
  let normalized = text.toLowerCase();

  // Replace leetspeak
  normalized = normalized.split('').map(c => LEET_MAP[c] || c).join('');

  // Collapse ALL repeated characters to single (for blocklist matching)
  normalized = normalized.replace(/(.)\1+/g, '$1');

  // Remove non-alphanumeric between letters
  normalized = normalized.replace(/([a-z])[^a-z0-9]+([a-z])/g, '$1$2');

  // Remove all non-alphanumeric except spaces
  normalized = normalized.replace(/[^a-z0-9\s]/g, '');

  return normalized;
}

function checkBlocklist(text: string): { blocked: boolean; reason: string } | null {
  // Check with both normalizations
  const normalized = normalizeText(text);
  const aggressive = normalizeForBlocklist(text);

  for (const word of BLOCKLIST) {
    if (normalized.includes(word) || aggressive.includes(word)) {
      return { blocked: true, reason: `Blocked word detected: ${word}` };
    }
  }

  return null;
}

interface ModerationResult {
  allowed: boolean;
  reason: string;
}

async function llmModerate(text: string): Promise<ModerationResult | null> {
  const result = await completeJson<{ allowed: boolean; reason: string }>({
    system: 'You are a content moderator for a cricket fan chat. Return JSON with "allowed" (boolean) and "reason" (string). Block hate speech, harassment, threats, spam, and explicit content. Allow cricket banter and normal conversation.',
    user: `Message: "${text}"`,
    json: true,
    timeoutMs: 2000,
    temperature: 0,
  });

  if (!result) return null;
  return { allowed: result.allowed, reason: result.reason };
}

export async function moderateMessage(text: string): Promise<{ allowed: boolean; reason?: string }> {
  // Step 1: Local blocklist check (fast, deterministic)
  const blocklistResult = checkBlocklist(text);
  if (blocklistResult) {
    return { allowed: false, reason: blocklistResult.reason };
  }

  // Step 2: LLM moderation with timeout
  try {
    const llmResult = await llmModerate(text);
    if (llmResult && !llmResult.allowed) {
      return { allowed: false, reason: llmResult.reason };
    }
  } catch (err) {
    logger.warn({ err }, 'LLM moderation failed, relying on blocklist only');
  }

  return { allowed: true };
}

export { normalizeText, checkBlocklist, normalizeForBlocklist };