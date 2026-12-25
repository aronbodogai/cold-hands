import { z } from 'zod';
import { LANGS, LOOKS, type ErrorCode as EngineErrorCode, type GameView } from '../engine';

const seq = z.number().int().nonnegative();

const seat = z.string().min(1).max(32);
export const CONTACT = /^[0-9a-f]{16}$/;

/** Every client message, validated before it reaches the engine. */
export const ClientMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ask'), seq, to: seat }),
  z.object({ type: z.literal('cancel'), seq }),
  z.object({ type: z.literal('answer'), seq, from: seat, yes: z.boolean() }),
  z.object({ type: z.literal('scan'), seq, code: z.string().regex(CONTACT) }),
  z.object({ type: z.literal('inject'), seq }),
  z.object({ type: z.literal('look'), seq, look: z.enum(LOOKS) }),
  z.object({ type: z.literal('leave'), seq }),
  z.object({ type: z.literal('lang'), seq, lang: z.enum(LANGS) }),
  z.object({ type: z.literal('agents'), seq, allowed: z.boolean() }),
  z.object({ type: z.literal('minutes'), seq, minutes: z.number().int() }),
  z.object({ type: z.literal('addBot'), seq }),
  z.object({ type: z.literal('kick'), seq, seatId: seat }),
  z.object({ type: z.literal('start'), seq }),
  z.object({ type: z.literal('endRound'), seq }),
  z.object({ type: z.literal('rematch'), seq }),
]);
export type ClientMessage = z.infer<typeof ClientMessageSchema>;

export const PLAYER_ONLY: ReadonlySet<ClientMessage['type']> = new Set(['ask', 'cancel', 'answer', 'scan', 'inject', 'look', 'leave']);

export type ErrorCode =
  | EngineErrorCode
  | 'BAD_MESSAGE'
  | 'BAD_TOKEN'
  | 'NOT_ALLOWED'
  | 'RATE_LIMITED'
  | 'TOO_MANY_ROOMS'
  | 'TOO_MANY_VIEWERS'
  | 'NO_ROOM'
  | 'NOT_FINISHED'
  | 'TV_GONE';

export interface RoomView extends GameView {
  code: string;
  role: 'player' | 'host' | 'spectator' | 'tv';
  serverNow: number;
  /** Counts this viewer's own changes only: a shared counter would show that something secret happened. */
  version: number;
  /** A public game found by the quick finder: it has no host and starts by itself. Null in private games. */
  quick: { startsAt: number | null } | null;
}

export type ServerMessage =
  | { type: 'state'; view: RoomView }
  | { type: 'error'; code: ErrorCode; params?: Record<string, string | number> };

/** A public game waits this long for people, at least `QUICK_LAST_MS` after the latest one, then bots fill it up to `QUICK_SEATS`. */
export const QUICK_WAIT_MS = 60_000;
export const QUICK_LAST_MS = 15_000;
export const QUICK_FULL_MS = 5_000;
export const QUICK_SEATS = 6;
export const QUICK_MINUTES = 3;

export const ROOM_CODE = /^[A-HJ-NP-Z]{4}$/;
export const TOKEN = /^[A-HJ-NP-Z]{4}\.[0-9a-f]{32}$/;
/** Public name of a waiting TV: the only thing its QR code holds. */
export const TV_ID = /^[0-9a-f]{32}$/;
export const tvIdFrom = (scanned: string): string | null => scanned.match(/\/pair\/([0-9a-f]{32})\/?$/)?.[1] ?? null;
/** What a player's contact QR code holds: a link, so the phone's own camera app works too. */
export const contactUrl = (origin: string, room: string, code: string): string => `${origin}/r/${room}/t/${code}`;
export const contactFrom = (scanned: string, room: string): string | null => {
  const m = scanned.match(/\/r\/([A-Z]{4})\/t\/([0-9a-f]{16})\/?$/);
  return m?.[1] === room ? (m[2] ?? null) : null;
};
/** WebSocket subprotocol; the token travels beside it so it never appears in a URL. */
export const WS_PROTOCOL = 'cold-hands';
