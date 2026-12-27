import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { User, AuthState, Ball, Scoreboard, LeaderboardEntry, ChatMessage, Match, Prediction, Bucket } from './types.js';
import { normalizeBall } from './api.js';

interface AppState extends AuthState {
  // Auth actions
  setAuth: (user: User, token: string) => void;
  logout: () => void;

  // Match data
  currentMatch: Match | null;
  setCurrentMatch: (match: Match) => void;

  // Scoreboard
  scoreboard: Scoreboard | null;
  setScoreboard: (scoreboard: Scoreboard) => void;

  // Balls (stored newest-first)
  balls: Ball[];
  addBalls: (balls: Ball[]) => void;
  prependBalls: (balls: Ball[]) => void;
  updateBallCommentary: (seq: number, commentary: string) => void;
  clearBalls: () => void;

  // Predictions (plain Record so Zustand/JSON stays safe)
  userPredictions: Record<string, Prediction>;
  setUserPrediction: (key: string, prediction: Prediction) => void;
  getUserPrediction: (key: string) => Prediction | undefined;

  // Leaderboard
  leaderboard: LeaderboardEntry[];
  setLeaderboard: (leaderboard: LeaderboardEntry[]) => void;

  // Chat (stored oldest-first for natural bottom-scrolling chat)
  chatMessages: ChatMessage[];
  addChatMessage: (message: ChatMessage) => void;
  setChatHistory: (messages: ChatMessage[]) => void;

  // Connection
  connectionStatus: 'connecting' | 'live' | 'reconnecting' | 'offline';
  setConnectionStatus: (status: 'connecting' | 'live' | 'reconnecting' | 'offline') => void;

  // UI
  activeTab: 'live' | 'scorecard' | 'predict' | 'chat' | 'ask';
  setActiveTab: (tab: 'live' | 'scorecard' | 'predict' | 'chat' | 'ask') => void;

  // Ask
  askAnswer: string | null;
  setAskAnswer: (answer: string | null) => void;
  askLoading: boolean;
  setAskLoading: (loading: boolean) => void;

  // Prediction UI
  pendingPrediction: { innings: number; over: number; bucket: Bucket } | null;
  setPendingPrediction: (pred: { innings: number; over: number; bucket: Bucket } | null) => void;
}

function mergeBalls(existing: Ball[], incoming: Ball[]): Ball[] {
  const bySeq = new Map<number, Ball>();
  for (const b of existing) {
    bySeq.set(b.seq, b);
  }
  for (const raw of incoming) {
    const b = normalizeBall(raw);
    const prev = bySeq.get(b.seq);
    bySeq.set(b.seq, prev ? { ...prev, ...b, commentary: b.commentary ?? prev.commentary } : b);
  }
  return Array.from(bySeq.values()).sort((a, b) => b.seq - a.seq);
}

export function deriveScoreboardFromBalls(ballsNewestFirst: Ball[], match?: Match | null): Scoreboard | null {
  if (ballsNewestFirst.length === 0) return null;

  const latest = ballsNewestFirst[0];
  const cycle = latest.cycle;
  const innings = latest.innings;

  const currentInningsBalls = ballsNewestFirst
    .filter((b) => b.cycle === cycle && b.innings === innings)
    .sort((a, b) => a.seq - b.seq);

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let wides = 0;
  let noBalls = 0;

  for (const ball of currentInningsBalls) {
    runs += ball.runsBat + ball.extraRuns;
    if (ball.wicket) wickets++;
    if (ball.legal) legalBalls++;
    if (ball.extraType === 'wide') wides++;
    if (ball.extraType === 'noball') noBalls++;
  }

  const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
  const runRate = legalBalls > 0 ? Number((runs / (legalBalls / 6)).toFixed(2)) : 0;

  const latestOver = latest.over;
  const currentOver = currentInningsBalls
    .filter((b) => b.over === latestOver)
    .map((b) => ({
      ballInOver: b.ballInOver,
      runsBat: b.runsBat,
      extraType: b.extraType,
      extraRuns: b.extraRuns,
      wicket: b.wicket,
      wicketKind: b.wicketKind,
      batter: b.batter,
      bowler: b.bowler,
      legal: b.legal,
    }));

  let inningsComplete = false;
  if (match) {
    const maxLegal = match.overs_per_innings * 6;
    inningsComplete = legalBalls >= maxLegal || wickets >= 10;
    if (innings === 2 && !inningsComplete) {
      const firstInningsRuns = ballsNewestFirst
        .filter((b) => b.cycle === cycle && b.innings === 1)
        .reduce((acc, b) => acc + b.runsBat + b.extraRuns, 0);
      if (runs > firstInningsRuns) inningsComplete = true;
    }
  }

  return {
    runs,
    wickets,
    overs,
    runRate,
    currentOver,
    extras: {
      wides,
      noBalls,
      total: wides + noBalls,
    },
    inningsComplete,
    cycle,
    innings,
  };
}

export const useStore = create<AppState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      isAuthenticated: false,
      currentMatch: null,
      scoreboard: null,
      balls: [],
      userPredictions: {},
      leaderboard: [],
      chatMessages: [],
      connectionStatus: 'offline',
      activeTab: 'live',
      askAnswer: null,
      askLoading: false,
      pendingPrediction: null,

      setAuth: (user: User, token: string) => {
        localStorage.setItem('auth_token', token);
        set({ user, token, isAuthenticated: true });
      },

      logout: () => {
        localStorage.removeItem('auth_token');
        set({ user: null, token: null, isAuthenticated: false, userPredictions: {} });
      },

      setCurrentMatch: (match: Match) => set({ currentMatch: match }),

      setScoreboard: (scoreboard: Scoreboard) => set({ scoreboard }),

      addBalls: (newBalls: Ball[]) =>
        set((state) => {
          const merged = mergeBalls(state.balls, newBalls);
          const derived = deriveScoreboardFromBalls(merged, state.currentMatch);
          return {
            balls: merged,
            ...(derived ? { scoreboard: derived } : {}),
          };
        }),

      prependBalls: (oldBalls: Ball[]) =>
        set((state) => ({
          balls: mergeBalls(state.balls, oldBalls),
        })),

      updateBallCommentary: (seq: number, commentary: string) =>
        set((state) => ({
          balls: state.balls.map((b) => (b.seq === seq ? { ...b, commentary } : b)),
        })),

      clearBalls: () => set({ balls: [] }),

      setUserPrediction: (key: string, prediction: Prediction) =>
        set((state) => ({
          userPredictions: { ...state.userPredictions, [key]: prediction },
        })),

      getUserPrediction: (key: string) => get().userPredictions[key],

      setLeaderboard: (leaderboard: LeaderboardEntry[]) => set({ leaderboard }),

      addChatMessage: (message: ChatMessage) =>
        set((state) => {
          if (state.chatMessages.some((m) => m.id === message.id)) return state;
          return { chatMessages: [...state.chatMessages, message].slice(-100) };
        }),

      setChatHistory: (messages: ChatMessage[]) => set({ chatMessages: messages }),

      setConnectionStatus: (status) => set({ connectionStatus: status }),

      setActiveTab: (tab) => set({ activeTab: tab }),

      setAskAnswer: (answer) => set({ askAnswer: answer }),

      setAskLoading: (loading) => set({ askLoading: loading }),

      setPendingPrediction: (pred) => set({ pendingPrediction: pred }),
    }),
    {
      name: 'krikbuzz-store',
      partialize: (state) => ({
        user: state.user,
        token: state.token,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);
