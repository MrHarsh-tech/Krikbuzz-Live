import type { User, Match, Ball, Scoreboard, Prediction, LeaderboardEntry, ChatMessage } from './types.js';

const API_BASE = '/api';

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function normalizeBall(raw: any): Ball {
  return {
    type: 'ball',
    seq: Number(raw.seq ?? 0),
    matchId: raw.matchId ?? raw.match_id ?? 'demo',
    cycle: Number(raw.cycle ?? 1),
    innings: Number(raw.innings ?? 1),
    over: Number(raw.over ?? 0),
    ballInOver: Number(raw.ballInOver ?? raw.ball_in_over ?? 1),
    legal: Boolean(raw.legal ?? true),
    batter: raw.batter ?? 'Batter',
    bowler: raw.bowler ?? 'Bowler',
    runsBat: Number(raw.runsBat ?? raw.runs_bat ?? 0),
    extraType: raw.extraType ?? raw.extra_type ?? null,
    extraRuns: Number(raw.extraRuns ?? raw.extra_runs ?? 0),
    wicket: Boolean(raw.wicket ?? false),
    wicketKind: raw.wicketKind ?? raw.wicket_kind ?? null,
    commentary: raw.commentary ?? null,
    ts: raw.ts ?? new Date().toISOString(),
    ...(raw.scoreboard ? { scoreboard: raw.scoreboard } : {}),
  };
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem('auth_token');
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...options.headers,
  };

  if (token) {
    (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: 'Request failed' }));
    const message = body.reason || body.error || `HTTP ${response.status}`;
    throw new ApiError(message, response.status, body.error);
  }

  if (response.status === 204) {
    return {} as T;
  }

  return response.json();
}

export const api = {
  auth: {
    signup: (email: string, password: string, name: string) =>
      request<{ token: string; user: User }>('/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ email, password, name }),
      }),

    login: (email: string, password: string) =>
      request<{ token: string; user: User }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),

    google: (credential: string) =>
      request<{ token: string; user: User }>('/auth/google', {
        method: 'POST',
        body: JSON.stringify({ credential }),
      }),

    me: () => request<{ user: User }>('/auth/me'),
  },

  matches: {
    list: () => request<{ matches: Match[] }>('/matches'),

    balls: async (matchId: string, since: number) => {
      const res = await request<{ balls: any[] }>(`/matches/${matchId}/balls?since=${since}`);
      return { balls: res.balls.map(normalizeBall) };
    },

    scoreboard: (matchId: string) =>
      request<Scoreboard>(`/matches/${matchId}/scoreboard`),
  },

  predictions: {
    create: (matchId: string, innings: number, over: number, bucket: string) =>
      request<{ prediction: Prediction }>(`/matches/${matchId}/predictions`, {
        method: 'POST',
        body: JSON.stringify({ innings, over, bucket }),
      }),

    leaderboard: (matchId: string) =>
      request<{ leaderboard: LeaderboardEntry[] }>(`/matches/${matchId}/leaderboard`),
  },

  chat: {
    post: (matchId: string, text: string) =>
      request<{ message: any }>(`/matches/${matchId}/chat`, {
        method: 'POST',
        body: JSON.stringify({ text }),
      }),

    history: async (matchId: string, limit = 50) => {
      const res = await request<{ messages: ChatMessage[] }>(`/matches/${matchId}/chat?limit=${limit}`);
      return { messages: res.messages };
    },
  },

  ask: {
    ask: (matchId: string, question: string) =>
      request<{ answer: string }>(`/matches/${matchId}/ask`, {
        method: 'POST',
        body: JSON.stringify({ question }),
      }),
  },
};
