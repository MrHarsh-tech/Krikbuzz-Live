export interface BallRow {
  match_id: string;
  seq: number;
  cycle: number;
  innings: number;
  over: number;
  ball_in_over: number;
  legal: boolean;
  batter: string;
  bowler: string;
  runs_bat: number;
  extra_type: string | null;
  extra_runs: number;
  wicket: boolean;
  wicket_kind: string | null;
  commentary: string | null;
  ts: Date;
}

export interface Scoreboard {
  runs: number;
  wickets: number;
  legalBalls: number;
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