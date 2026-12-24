import type { Action, GameView } from '../engine';

/** What a screen may do, without saying who does it: the connection adds the seat. */
export type Move =
  | { t: 'ask'; to: string }
  | { t: 'cancel' }
  | { t: 'answer'; from: string; yes: boolean }
  | { t: 'inject' }
  | { t: 'endRound' }
  | { t: 'rematch' };

/** The game screens talk only to this, so a game on this device and one on the server look the same. */
export interface Connection {
  view: GameView;
  send: (m: Move) => void;
}
export type { Action };
