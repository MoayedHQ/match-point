export interface Profile {
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  kills: number;
  deaths: number;
  matches: number;
  placement: number;
  streak?: number;
  bestStreak?: number;
  tier: string;
  color: string;
  nextTier?: string;
  nextMin?: number;
  progress: number;
}
export interface Member {
  src: number;
  name: string;
  rating: number;
  tier: string;
  leader: boolean;
  self: boolean;
  avatar?: string;
}
export interface Mode {
  key: string;
  label: string;
  size: number;
  objective?: string;
  tag?: string;
  featured?: boolean;
}
export interface Tier {
  name: string;
  min: number;
  color: string;
}
export interface View {
  profile: Profile;
  party: { leader: boolean; members: Member[] };
  search?: { mode: string; elapsed: number } | null;
  banSeconds: number;
  modes: Mode[];
  tiers?: Tier[];
}
export interface Friend {
  id: number;
  name: string;
  status: 'accepted' | 'incoming' | 'outgoing';
  rating: number;
  tier: string;
  online: boolean;
  busy: boolean;
  avatar?: string | null;
}
export interface Ranked {
  id: number;
  name: string;
  rating: number;
  wins: number;
  losses: number;
  avatar?: string | null;
  kills?: number;
  deaths?: number;
  matches?: number;
  streak?: number;
  best?: number;
}
export type BoardKey = 'rating' | 'streak' | 'kd' | 'kills' | 'wins';
export interface Rostered {
  name: string;
  rating: number;
  tier: string;
  color: string;
  streak?: number;
}
export interface MapPreview {
  w: number;
  h: number;
  a?: [number, number][];
  b?: [number, number][];
  f?: [number, number][];
  l?: [number, number][];
}
export interface VoteChoice {
  key: string;
  name: string;
  preview?: MapPreview;
}
export interface Found {
  mode: string;
  map?: string;
  seconds: number;
  team: 'A' | 'B';
  teamA: Rostered[];
  teamB: Rostered[];
  vote?: {
    choices: VoteChoice[];
    seconds: number;
    counts?: Record<string, number> | unknown[];
    resolved?: boolean;
    voters?: number;
    chosen?: string;
  };
}
export interface MapChosen {
  key: string;
  map: string;
  seconds: number;
  counts?: Record<string, number> | unknown[];
}
export interface Result {
  coins?: number;
  won: boolean;
  draw: boolean;
  delta: number;
  rating: number;
  tier: string;
  color: string;
  kills: number;
  deaths: number;
  scoreA: number;
  scoreB: number;
  team: 'A' | 'B';
  before?: number;
  fromTier?: string;
  tierMin?: number;
  nextTier?: string;
  nextMin?: number;
}
export interface ScorePlayer {
  name: string;
  alive: boolean;
  left: boolean;
  kills?: number;
  deaths?: number;
  ping?: number;
  tier?: string;
  color?: string;
  label?: string;
  avatar?: string;
  streak?: number;
}
export interface Kill {
  id: number;
  at: number;
  killer?: string;
  victim: string;
  killerTeam?: 'A' | 'B';
  victimTeam: 'A' | 'B';
  count?: number;
}
export interface MatchView {
  phase: string;
  round: number;
  scoreA: number;
  scoreB: number;
  roundsToWin: number;
  team: 'A' | 'B';
  roundEndsIn?: number;
  prepSeconds?: number;
  roundWinner?: 'A' | 'B' | null;
  teamA: ScorePlayer[];
  teamB: ScorePlayer[];
  delivery?: { holdSeconds: number } | null;
  objective?: Objective | null;
  respawnIn?: number;
}
export interface Objective {
  state: 'center' | 'carried' | 'dropped' | 'planted';
  name?: string;
  team?: 'A' | 'B';
  held: number;
  total: number;
  contested?: boolean;
  steal?: number;
  stealTotal: number;
  returnIn?: number;
  overtime?: boolean;
}
export interface ProfileMate {
  id: number;
  name: string;
  team: 'A' | 'B';
  kills: number;
  deaths: number;
  tier: string;
}
export interface ProfileMatch {
  id: number;
  mode: string;
  arena: string;
  outcome: 'W' | 'L' | 'D';
  left: boolean;
  at: number;
  score: number;
  against: number;
  kills: number;
  deaths: number;
  delta: number;
  rating: number;
  allies: ProfileMate[];
  enemies: ProfileMate[];
}
export interface ProfileRival {
  id: number;
  name: string;
  kills: number;
}
export interface ProfileMode {
  key: string;
  label: string;
  games: number;
  wins: number;
  kills: number;
  deaths: number;
}
export interface ProfileArena {
  key: string;
  name: string;
  games: number;
  wins: number;
}
export interface PlayerProfile {
  id: number;
  name: string;
  avatar?: string | null;
  rating: number;
  tier: string;
  color: string;
  nextTier?: string;
  nextMin?: number;
  tierMin: number;
  position?: number | null;
  wins: number;
  losses: number;
  draws: number;
  kills: number;
  deaths: number;
  matches: number;
  peak: number;
  bestKills: number;
  leftEarly: number;
  bestStreak: number;
  streak: number;
  streakKind?: 'W' | 'L' | null;
  trend: number[];
  form: { kills: number; deaths: number; delta: number; games: number };
  modes: ProfileMode[];
  arenas: ProfileArena[];
  recent: ProfileMatch[];
  victims: ProfileRival[];
  nemeses: ProfileRival[];
  now: number;
}
