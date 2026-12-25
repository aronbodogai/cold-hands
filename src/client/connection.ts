import type { GameView } from '../engine';

/** What a screen may do, without saying who does it: the connection adds the seat. */
export type Move =
  | { t: 'ask'; to: string }
  | { t: 'cancel' }
  | { t: 'answer'; from: string; yes: boolean }
  | { t: 'inject' }
  | { t: 'endRound' }
  | { t: 'rematch' }
  | { t: 'kick'; seatId: string };

/** The game screens talk only to this, so a game on this device and one on the server look the same. */
export interface Connection {
  view: GameView;
  send: (m: Move) => void;
  /** May end rounds and start again. */
  host: boolean;
  /** In a room; with `scan`, touching by QR code. Strangers far apart have no use for it. */
  room?: { code: string; scan?: (contact: string) => void };
  /** After a public game: look for the next one. */
  another?: () => void;
}
