import { z } from 'zod';
import { LANGS, type ErrorCode as EngineErrorCode, type GameView } from '../engine';

const seq = z.number().int().nonnegative();

/** Every client message, validated before it reaches the engine. */
export const ClientMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('play'), seq, n: z.number().int().min(0).max(8) }),
  z.object({ type: z.literal('leave'), seq }),
  z.object({ type: z.literal('lang'), seq, lang: z.enum(LANGS) }),
  z.object({ type: z.literal('agents'), seq, allowed: z.boolean() }),
  z.object({ type: z.literal('addBot'), seq }),
  z.object({ type: z.literal('kick'), seq, seatId: z.string().min(1).max(32) }),
  z.object({ type: z.literal('start'), seq }),
  z.object({ type: z.literal('rematch'), seq }),
]);
export type ClientMessage = z.infer<typeof ClientMessageSchema>;

export const HOST_ONLY: ReadonlySet<ClientMessage['type']> = new Set(['lang', 'agents', 'addBot', 'kick', 'start', 'rematch']);
export const PLAYER_ONLY: ReadonlySet<ClientMessage['type']> = new Set(['play', 'leave']);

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
}

export type ServerMessage =
  | { type: 'state'; view: RoomView }
  | { type: 'error'; code: ErrorCode; params?: Record<string, string | number> };

export const ROOM_CODE = /^[A-HJ-NP-Z]{4}$/;
export const TOKEN = /^[A-HJ-NP-Z]{4}\.[0-9a-f]{32}$/;
/** Public name of a waiting TV: the only thing its QR code holds. */
export const TV_ID = /^[0-9a-f]{32}$/;
export const tvIdFrom = (scanned: string): string | null => scanned.match(/\/pair\/([0-9a-f]{32})\/?$/)?.[1] ?? null;
/** WebSocket subprotocol; the token travels beside it so it never appears in a URL. */
export const WS_PROTOCOL = 'cold-hands';
