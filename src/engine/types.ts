export const SEATS_MIN = 5;
export const SEATS_MAX = 12;
export const ROUNDS = 3;
/** Host's choice of round length in minutes (GAME_RULES §3). */
export const ROUND_MINUTES = [3, 5, 10, 15] as const;
/** After each round: no contacts, but antidotes still work. Always this long, so it gives nothing away. */
export const LULL_MS = 25_000;
export const REPORT_MS = 15_000;
/** The antidote works for this share of a round after an infection. */
export const WINDOW_SHARE = 1 / 3;
export const REQUEST_MS = 30_000;
export const NAME_MAX = 20;
export const LANGS = ['en', 'hu'] as const;
export type Lang = (typeof LANGS)[number];
export type SeatKind = 'human' | 'bot' | 'agent';

/** The person a player sees in their own scenes. Free to pick; it says nothing about the role. */
export const LOOKS = ['m', 'f'] as const;
export type Look = (typeof LOOKS)[number];

export interface Seat {
  id: string;
  name: string;
  kind: SeatKind;
  look: Look;
}

export type Outcome = 'point' | 'infected' | 'gotInfected' | 'nothing' | 'missed' | 'cured';

export interface Body {
  zombie: boolean;
  /** One of the zombies the game started with: no antidote works. */
  original: boolean;
  /** How this player last became a zombie; `by` is null after a round without a contact. */
  turned: { round: number; by: string | null } | null;
  points: number;
  syringe: boolean;
  /** The antidote works until this time. Null when not freshly infected. */
  cureUntil: number | null;
  /** Left or removed after the start. */
  out: boolean;
  /** Seats touched in the whole game. */
  touched: string[];
  touchedThisRound: boolean;
  /** Secret behind this player's contact QR code; changes after every use. */
  code: string;
  /** What last happened to this player, private. */
  last: { what: Outcome; who: string | null; n: number } | null;
  /** Bots: when to act next. */
  botAt: number;
}

export interface Contact {
  round: number;
  a: string;
  b: string;
  /** Seat infected by this contact. */
  infected: string | null;
  /** Two humans: a point each. */
  point: boolean;
}
export interface Cure {
  round: number;
  id: string;
}

export type Phase = 'lobby' | 'round' | 'lull' | 'report' | 'over';
export interface GameResult {
  reason: 'humans' | 'zombies' | 'tooFew';
  winners: string[];
}
export interface Request {
  from: string;
  to: string;
  until: number;
}

export interface GameState {
  v: 1;
  version: number;
  seed: number;
  rng: number;
  phase: Phase;
  lang: Lang;
  agentSeatsAllowed: boolean;
  minutes: number;
  seats: Seat[];
  bodies: Record<string, Body>;
  round: number;
  deadline: number | null;
  requests: Request[];
  contacts: Contact[];
  cures: Cure[];
  missed: { round: number; id: string }[];
  /** Head count announced after each round. */
  reports: { humans: number; zombies: number }[];
  result: GameResult | null;
}

export type Action =
  | { t: 'join'; id: string; name: string; kind: SeatKind; look?: Look }
  | { t: 'look'; id: string; look: Look }
  | { t: 'leave'; id: string }
  | { t: 'lang'; lang: Lang }
  | { t: 'agents'; allowed: boolean }
  | { t: 'minutes'; minutes: number }
  | { t: 'start' }
  | { t: 'ask'; id: string; to: string }
  | { t: 'cancel'; id: string }
  | { t: 'answer'; id: string; from: string; yes: boolean }
  | { t: 'scan'; id: string; code: string }
  | { t: 'inject'; id: string }
  | { t: 'endRound' }
  | { t: 'tick' }
  | { t: 'rematch'; seed: number };

export type ErrorCode =
  | 'WRONG_PHASE'
  | 'ROOM_FULL'
  | 'NAME_TAKEN'
  | 'BAD_NAME'
  | 'NEED_PLAYERS'
  | 'NEED_HUMAN'
  | 'UNKNOWN_SEAT'
  | 'ALREADY_TOUCHED'
  | 'OLD_CODE'
  | 'NO_REQUEST'
  | 'YOU_ARE_OUT'
  | 'AGENTS_OFF';

export type ApplyResult =
  | { ok: true; state: GameState; changed: boolean }
  | { ok: false; code: ErrorCode; params?: Record<string, string | number> };
