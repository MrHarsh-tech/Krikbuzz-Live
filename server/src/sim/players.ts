export const TEAM_A_PLAYERS = [
  'A. Sharma', 'R. Singh', 'V. Kohli', 'S. Iyer', 'H. Pandya',
  'R. Jadeja', 'M. Dhoni', 'B. Kumar', 'M. Shami', 'J. Bumrah', 'Y. Chahal'
];

export const TEAM_B_PLAYERS = [
  'D. Warner', 'S. Smith', 'M. Labuschagne', 'T. Head', 'G. Maxwell',
  'M. Marsh', 'A. Carey', 'P. Cummins', 'M. Starc', 'J. Hazlewood', 'A. Zampa'
];

export function getBattingOrder(teamA: string[], teamB: string[], innings: number): string[] {
  return innings === 1 ? teamA : teamB;
}

export function getBowlingOrder(teamA: string[], teamB: string[], innings: number): string[] {
  return innings === 1 ? teamB : teamA;
}