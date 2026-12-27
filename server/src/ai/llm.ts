import { getConfig } from '../config.js';
import { logger } from '../logger.js';

const config = getConfig();

interface CompleteOptions {
  system: string;
  user: string;
  json?: boolean;
  timeoutMs?: number;
  temperature?: number;
}

interface CompleteResult {
  text: string;
  usage?: any;
}

async function callGemini(options: CompleteOptions): Promise<CompleteResult | null> {
  const apiKey = config.GEMINI_API_KEY;
  if (!apiKey) return null;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`;

  const body = {
    contents: [
      { role: 'user', parts: [{ text: options.system + '\n\n' + options.user }] },
    ],
    generationConfig: {
      temperature: options.temperature ?? 0.7,
      maxOutputTokens: 200,
      responseMimeType: options.json ? 'application/json' : 'text/plain',
    },
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs || 5000);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!response.ok) {
      logger.warn({ status: response.status }, 'Gemini API error');
      return null;
    }

    const data = await response.json() as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: any;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    return { text, usage: data.usageMetadata };
  } catch (err) {
    clearTimeout(timeout);
    if (err instanceof Error && err.name === 'AbortError') {
      logger.warn('Gemini request timeout');
    } else {
      logger.error({ err }, 'Gemini request failed');
    }
    return null;
  }
}

async function callGroq(options: CompleteOptions): Promise<CompleteResult | null> {
  const apiKey = config.GROQ_API_KEY;
  if (!apiKey) return null;

  const url = 'https://api.groq.com/openai/v1/chat/completions';

  const body = {
    model: 'llama-3.1-8b-instant',
    messages: [
      { role: 'system', content: options.system },
      { role: 'user', content: options.user },
    ],
    temperature: options.temperature ?? 0.7,
    max_tokens: 200,
    response_format: options.json ? { type: 'json_object' } : undefined,
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs || 5000);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!response.ok) {
      logger.warn({ status: response.status }, 'Groq API error');
      return null;
    }

    const data = await response.json() as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: any;
    };
    const text = data.choices?.[0]?.message?.content || '';
    return { text, usage: data.usage };
  } catch (err) {
    clearTimeout(timeout);
    if (err instanceof Error && err.name === 'AbortError') {
      logger.warn('Groq request timeout');
    } else {
      logger.error({ err }, 'Groq request failed');
    }
    return null;
  }
}

async function callOpenRouter(options: CompleteOptions): Promise<CompleteResult | null> {
  const apiKey = config.OPENROUTER_API_KEY;
  if (!apiKey) return null;

  const url = 'https://openrouter.ai/api/v1/chat/completions';

  const body = {
    model: 'google/gemini-flash-1.5',
    messages: [
      { role: 'system', content: options.system },
      { role: 'user', content: options.user },
    ],
    temperature: options.temperature ?? 0.7,
    max_tokens: 200,
    response_format: options.json ? { type: 'json_object' } : undefined,
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs || 5000);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
        'HTTP-Referer': 'https://krikbuzz.live',
        'X-Title': 'Krikbuzz Live',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!response.ok) {
      logger.warn({ status: response.status }, 'OpenRouter API error');
      return null;
    }

    const data = await response.json() as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: any;
    };
    const text = data.choices?.[0]?.message?.content || '';
    return { text, usage: data.usage };
  } catch (err) {
    clearTimeout(timeout);
    if (err instanceof Error && err.name === 'AbortError') {
      logger.warn('OpenRouter request timeout');
    } else {
      logger.error({ err }, 'OpenRouter request failed');
    }
    return null;
  }
}

const providers = {
  gemini: callGemini,
  groq: callGroq,
  openrouter: callOpenRouter,
};

export function hasActiveLlmKey(): boolean {
  if (config.LLM_PROVIDER === 'gemini') return Boolean(config.GEMINI_API_KEY);
  if (config.LLM_PROVIDER === 'groq') return Boolean(config.GROQ_API_KEY);
  if (config.LLM_PROVIDER === 'openrouter') return Boolean(config.OPENROUTER_API_KEY);
  return false;
}

export async function complete(options: CompleteOptions): Promise<string | null> {
  if (!hasActiveLlmKey()) {
    return null;
  }

  const provider = providers[config.LLM_PROVIDER];
  if (!provider) {
    logger.warn({ provider: config.LLM_PROVIDER }, 'Unknown LLM provider');
    return null;
  }

  // Try once, then retry once on failure
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await provider(options);
    if (result?.text) return result.text;
    if (attempt === 0) {
      logger.debug('LLM call failed, retrying...');
      await new Promise(r => setTimeout(r, 300));
    }
  }

  logger.warn('LLM call failed after retries');
  return null;
}

export async function completeJson<T>(options: CompleteOptions): Promise<T | null> {
  const text = await complete({ ...options, json: true });
  if (!text) return null;

  try {
    return JSON.parse(text) as T;
  } catch (err) {
    logger.error({ err, text }, 'Failed to parse JSON from LLM');
    return null;
  }
}