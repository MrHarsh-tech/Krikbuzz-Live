export interface User {
  id: number;
  email: string;
  name: string;
  role: 'fan' | 'admin';
}

export interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
}

export interface Ball {
  type: 'ball';
  seq: number;
  matchId: string;
  cycle: number;
  innings: number;
  over: number;
  ballInOver: number;
  legal: boolean;
  batter: string;
  bowler: string;
  runsBat: number;
  extraType: string | null;
  extraRuns: number;
  wicket: boolean;
  wicketKind: string | null;
  commentary: string | null;
  ts: string;
  scoreboard?: {
    runs: number;
    wickets: number;
    overs: string;
    runRate: number;
  };
}

export interface CommentaryMessage {
  type: 'commentary';
  seq: number;
  text: string;
}

export interface ChatMessage {
  type: 'chat';
  id: number;
  userName: string;
  text: string;
  ts: string;
}

export interface LeaderboardMessage {
  type: 'leaderboard';
  leaderboard: LeaderboardEntry[];
}

export interface LeaderboardEntry {
  rank: number;
  userId: number;
  name: string;
  points: number;
}

export interface SummaryMessage {
  type: 'summary';
  innings: number;
  cycle: number;
  highlights: string[];
}

export interface ReplayDoneMessage {
  type: 'replay_done';
  lastSeq: number;
}

export interface ResyncMessage {
  type: 'resync';
}

export type WSMessage =
  | Ball
  | CommentaryMessage
  | ChatMessage
  | LeaderboardMessage
  | SummaryMessage
  | ReplayDoneMessage
  | ResyncMessage;

export interface Scoreboard {
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
  currentOver: BallSummary[];
  extras: ExtrasSummary;
  inningsComplete?: boolean;
  cycle?: number;
  innings?: number;
}

export interface BallSummary {
  ballInOver: number;
  runsBat: number;
  extraType: string | null;
  extraRuns: number;
  wicket: boolean;
  wicketKind: string | null;
  batter: string;
  bowler: string;
  legal: boolean;
}

export interface ExtrasSummary {
  wides: number;
  noBalls: number;
  total: number;
}

export interface Match {
  id: string;
  name: string;
  team_a: string;
  team_b: string;
  overs_per_innings: number;
  status: string;
  streamUrl?: string | null;
}

export interface Prediction {
  id: number;
  user_id: number;
  match_id: string;
  cycle: number;
  innings: number;
  over: number;
  bucket: '0-5' | '6-10' | '11+';
  points: number | null;
  scored_at: string | null;
  created_at: string;
}

export type Bucket = '0-5' | '6-10' | '11+';

export interface ConnectionState {
  status: 'connecting' | 'live' | 'reconnecting' | 'offline';
  lastSeq: number;
}

export type Tab = 'live' | 'scorecard' | 'predict' | 'chat' | 'ask';