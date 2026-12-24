import { DurableObject } from 'cloudflare:workers';
import {
  apply,
  createGame,
  MAX_GAME_MS,
  project,
  type Action,
  type GameState,
  type Viewer,
} from '../engine';
import { catalogs } from '../shared/i18n';
import {
  ClientMessageSchema,
  HOST_ONLY,
  PLAYER_ONLY,
  type ErrorCode,
  type RoomView,
  type ServerMessage,
  TOKEN,
  WS_PROTOCOL,
} from '../shared/protocol';
import { limiterFor } from './limiter';
import { hashToken, newToken, randomHex, randomSeed } from './tokens';

export type Identity =
  | { role: 'host' }
  | { role: 'player'; seatId: string }
  | { role: 'spectator' }
  | { role: 'tv' };

interface TokenRecord {
  identity: Identity;
  lastSeq: number;
}

export interface GameExport {
  format: 'cold-hands-game-v1';
  code: string;
  seed: number;
  actions: { at: number; action: Action }[];
}

export type RoomError = { ok: false; code: ErrorCode; params?: Record<string, string | number> };
export type RoomResult<T> = ({ ok: true } & T) | RoomError;

const LOBBY_IDLE_MS = 30 * 60 * 1000;
const FINISHED_KEEP_MS = 60 * 60 * 1000;
const WAIT_MAX_MS = 30_000;
const RATE_PER_SECOND = 20;
/** Connected viewers per room (GAME_RULES §2). */
const VIEWERS = { spectator: 8, tv: 4 } as const;
/** Viewer tokens kept for reconnecting; the oldest unused ones go first. */
const VIEWER_TOKENS = 40;

const err = (code: ErrorCode, params?: Record<string, string | number>): RoomError => ({
  ok: false,
  code,
  ...(params ? { params } : {}),
});

/** One room: a SQLite-backed Durable Object holding the snapshot and an append-only action log. */
export class Room extends DurableObject<Env> {
  private code = '';
  private creatorIp = '';
  private state: GameState | null = null;
  private tokens = new Map<string, TokenRecord>();
  private lastActivity = 0;
  private waiters = new Set<() => void>();
  private rate = new Map<string, number[]>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(
        'CREATE TABLE IF NOT EXISTS log (n INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, action TEXT NOT NULL)',
      );
      this.code = (await this.ctx.storage.get<string>('code')) ?? '';
      this.creatorIp = (await this.ctx.storage.get<string>('creatorIp')) ?? '';
      this.state = (await this.ctx.storage.get<GameState>('state')) ?? null;
      this.tokens = new Map(Object.entries((await this.ctx.storage.get<Record<string, TokenRecord>>('tokens')) ?? {}));
      this.lastActivity = (await this.ctx.storage.get<number>('lastActivity')) ?? Date.now();
    });
  }

  // ---- RPC used by the Worker (HTTP API and /mcp) ----

  async init(code: string, creatorIp: string): Promise<{ hostToken: string } | null> {
    if (this.state) return null;
    this.code = code;
    this.creatorIp = creatorIp;
    await this.ctx.storage.put('creatorIp', creatorIp);
    this.state = createGame(randomSeed());
    const hostToken = newToken(code);
    this.tokens.set(await hashToken(hostToken), { identity: { role: 'host' }, lastSeq: 0 });
    await this.persist(null);
    return { hostToken };
  }

  async joinSeat(name: string, kind: 'human' | 'agent'): Promise<RoomResult<{ token: string; seatId: string; view: RoomView }>> {
    if (!this.state) return err('NO_ROOM');
    const seatId = `S${randomHex(3)}`;
    const r = await this.commit({ t: 'join', id: seatId, name, kind });
    if (!r.ok) return r;
    const token = newToken(this.code);
    const identity: Identity = { role: 'player', seatId };
    this.tokens.set(await hashToken(token), { identity, lastSeq: 0 });
    await this.ctx.storage.put('tokens', Object.fromEntries(this.tokens));
    return { ok: true, token, seatId, view: this.view(identity) };
  }

  async watch(role: 'spectator' | 'tv'): Promise<RoomResult<{ token: string; view: RoomView }>> {
    if (!this.state) return err('NO_ROOM');
    const live = new Set(this.ctx.getWebSockets().map((ws) => (ws.deserializeAttachment() as { hash: string }).hash));
    const viewers = [...this.tokens].filter(([, r]) => r.identity.role === 'spectator' || r.identity.role === 'tv');
    if (viewers.filter(([h, r]) => r.identity.role === role && live.has(h)).length >= VIEWERS[role]) return err('TOO_MANY_VIEWERS');
    for (const [h] of viewers.filter(([h]) => !live.has(h)).slice(0, Math.max(0, viewers.length - VIEWER_TOKENS + 1))) this.tokens.delete(h);
    const token = newToken(this.code);
    const identity: Identity = { role };
    this.tokens.set(await hashToken(token), { identity, lastSeq: 0 });
    await this.ctx.storage.put('tokens', Object.fromEntries(this.tokens));
    return { ok: true, token, view: this.view(identity) };
  }

  /** The host lets a scanned TV in (NFR-UX-13). */
  async addTv(token: string): Promise<RoomResult<{ token: string }>> {
    const id = await this.identify(token);
    if (!id) return err('BAD_TOKEN');
    if (id.record.identity.role !== 'host') return err('NOT_ALLOWED');
    const r = await this.watch('tv');
    return r.ok ? { ok: true, token: r.token } : r;
  }

  async getView(token: string): Promise<RoomResult<{ view: RoomView }>> {
    const id = await this.identify(token);
    if (!id) return err('BAD_TOKEN');
    return { ok: true, view: this.view(id.record.identity) };
  }

  /** Same validation, limits and projection as the WebSocket path (NFR-MCP-3). */
  async act(token: string, message: unknown): Promise<RoomResult<{ view: RoomView }>> {
    const id = await this.identify(token);
    if (!id) return err('BAD_TOKEN');
    const r = await this.handle(id.hash, id.record, message);
    if (!r.ok) return r;
    return { ok: true, view: this.view(id.record.identity) };
  }

  /** Returns as soon as the viewer's state version passes `since`, or after 30 s (NFR-MCP-4). */
  async waitForChange(token: string, since: number, timeoutMs = WAIT_MAX_MS, untilPhaseChange = false): Promise<RoomResult<{ view: RoomView; changed: boolean }>> {
    const id = await this.identify(token);
    if (!id || !this.state) return err('BAD_TOKEN');
    const start = `${this.state.phase}:${this.state.game}:${this.state.round}`;
    const end = Date.now() + Math.min(Math.max(timeoutMs, 0), WAIT_MAX_MS);
    const ready = () => this.state !== null && this.state.version > since && (!untilPhaseChange || `${this.state.phase}:${this.state.game}:${this.state.round}` !== start);
    while (!ready() && Date.now() < end) {
      await new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timer);
          this.waiters.delete(done);
          resolve();
        };
        const timer = setTimeout(done, Math.max(end - Date.now(), 0));
        this.waiters.add(done);
      });
    }
    const view = this.view(id.record.identity);
    return { ok: true, view, changed: view.version > since };
  }

  /** Seed + ordered actions of a finished game, for bug reports (NFR-OBS-2). */
  async exportGame(token: string): Promise<RoomResult<{ data: GameExport }>> {
    const id = await this.identify(token);
    if (!id) return err('BAD_TOKEN');
    if (id.record.identity.role !== 'host') return err('NOT_ALLOWED', { role: 'host' });
    if (!this.state || this.state.phase !== 'over') return err('NOT_FINISHED');
    const actions = this.ctx.storage.sql
      .exec<{ at: number; action: string }>('SELECT at, action FROM log ORDER BY n')
      .toArray()
      .map((row) => ({ at: row.at, action: JSON.parse(row.action) as Action }));
    return {
      ok: true,
      data: { format: 'cold-hands-game-v1' as const, code: this.code, seed: this.state.seed, actions },
    };
  }

  // ---- WebSocket (browser clients) ----

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected WebSocket', { status: 426 });
    // The client sends its token as a WebSocket subprotocol so it never appears in URLs or logs.
    const protocols = (request.headers.get('Sec-WebSocket-Protocol') ?? '').split(',').map((x) => x.trim());
    const token = protocols.find((x) => TOKEN.test(x)) ?? '';
    const id = await this.identify(token);
    if (!id) return new Response('Bad token', { status: 401 });
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ hash: id.hash });
    this.send(server, { type: 'state', view: this.view(id.record.identity) });
    return new Response(null, { status: 101, webSocket: client, headers: { 'Sec-WebSocket-Protocol': WS_PROTOCOL } });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const { hash } = ws.deserializeAttachment() as { hash: string };
    const record = this.tokens.get(hash);
    if (!record) return this.send(ws, { type: 'error', code: 'BAD_TOKEN' });
    let message: unknown;
    try {
      message = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw));
    } catch {
      return this.send(ws, { type: 'error', code: 'BAD_MESSAGE' });
    }
    const r = await this.handle(hash, record, message);
    if (!r.ok) this.send(ws, { type: 'error', code: r.code, ...(r.params ? { params: r.params } : {}) });
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code, 'closed');
    } catch {
      // already closed
    }
  }

  // ---- Timers ----

  override async alarm(): Promise<void> {
    if (!this.state) return;
    const now = Date.now();
    if (this.state.phase === 'lobby' && now >= this.lastActivity + LOBBY_IDLE_MS) return this.close();
    if (this.state.phase === 'over' && now >= this.lastActivity + FINISHED_KEEP_MS) return this.close();
    const r = apply(this.state, { t: 'tick' }, now);
    if (r.ok && r.changed) await this.persistAndBroadcast(r.state, { t: 'tick' }, now);
    else await this.schedule();
  }

  // ---- Internals ----

  private async identify(token: string): Promise<{ hash: string; record: TokenRecord } | null> {
    if (!this.state || typeof token !== 'string' || !token.startsWith(`${this.code}.`)) return null;
    const hash = await hashToken(token);
    const record = this.tokens.get(hash);
    return record ? { hash, record } : null;
  }

  private limited(hash: string): boolean {
    const now = Date.now();
    const recent = (this.rate.get(hash) ?? []).filter((t) => now - t < 1000);
    recent.push(now);
    this.rate.set(hash, recent);
    return recent.length > RATE_PER_SECOND;
  }

  private async handle(hash: string, record: TokenRecord, input: unknown): Promise<RoomResult<object>> {
    if (!this.state) return err('NO_ROOM');
    if (this.limited(hash)) return err('RATE_LIMITED');
    const withSeq =
      input && typeof input === 'object' && !('seq' in input) ? { ...input, seq: record.lastSeq + 1 } : input;
    const parsed = ClientMessageSchema.safeParse(withSeq);
    if (!parsed.success) return err('BAD_MESSAGE');
    const msg = parsed.data;
    // Retries apply once: ignore any seq at or below the last applied one (inherited decision).
    if (msg.seq <= record.lastSeq) return { ok: true };
    const identity = record.identity;
    if (HOST_ONLY.has(msg.type) && identity.role !== 'host') return err('NOT_ALLOWED', { role: 'host' });
    if (PLAYER_ONLY.has(msg.type) && identity.role !== 'player') return err('NOT_ALLOWED', { role: 'player' });
    const seatId = identity.role === 'player' ? identity.seatId : '';

    let action: Action;
    switch (msg.type) {
      case 'play':
        action = { t: 'play', id: seatId, n: msg.n };
        break;
      case 'leave':
        action = { t: 'leave', id: seatId };
        break;
      case 'lang':
        action = { t: 'lang', lang: msg.lang };
        break;
      case 'agents':
        action = { t: 'agents', allowed: msg.allowed };
        break;
      case 'addBot': {
        const base = catalogs[this.state.lang].ui.botName;
        const taken = this.state.seats.some((x) => x.name.toLowerCase() === base.toLowerCase());
        action = { t: 'join', id: `B${randomHex(3)}`, name: taken ? `${base} 2` : base, kind: 'bot' };
        break;
      }
      case 'kick':
        action = { t: 'leave', id: msg.seatId };
        break;
      case 'start':
        action = { t: 'start' };
        break;
      case 'rematch':
        action = { t: 'rematch', seed: randomSeed() };
        break;
    }

    const r = await this.commit(action);
    if (!r.ok) return r;
    record.lastSeq = msg.seq;
    if (msg.type === 'kick' || msg.type === 'leave') {
      // A seat removed in the lobby loses its tokens; a frozen seat keeps them to watch.
      const target = msg.type === 'kick' ? msg.seatId : seatId;
      if (!this.state.seats.some((x) => x.id === target)) {
        for (const [h, rec] of this.tokens) if (rec.identity.role === 'player' && rec.identity.seatId === target) this.tokens.delete(h);
      }
    }
    await this.ctx.storage.put('tokens', Object.fromEntries(this.tokens));
    return { ok: true };
  }

  private async commit(action: Action): Promise<RoomResult<object>> {
    if (!this.state) return err('NO_ROOM');
    const now = Date.now();
    const r = apply(this.state, action, now);
    if (!r.ok) return err(r.code, r.params);
    if (r.changed) await this.persistAndBroadcast(r.state, action, now);
    return { ok: true };
  }

  private async persistAndBroadcast(next: GameState, action: Action, now: number): Promise<void> {
    const before = this.state?.phase;
    this.state = next;
    this.lastActivity = now;
    await this.persist({ action, now });
    for (const ws of this.ctx.getWebSockets()) {
      const { hash } = ws.deserializeAttachment() as { hash: string };
      const record = this.tokens.get(hash);
      if (record) this.send(ws, { type: 'state', view: this.view(record.identity) });
    }
    for (const wake of [...this.waiters]) wake();
    // A finished game frees its slot in the creator's open-room limit; a rematch takes it again.
    if (this.creatorIp && before !== next.phase && (before === 'over' || next.phase === 'over')) {
      const limiter = limiterFor(this.env, this.creatorIp);
      await (next.phase === 'over' ? limiter.closed(this.code) : limiter.opened(this.code));
    }
    console.log(JSON.stringify({ room: this.code, round: next.round, phase: next.phase, action: action.t, v: next.version }));
  }

  /** Every accepted action is stored before it is acknowledged (NFR-REL-4). */
  private async persist(entry: { action: Action; now: number } | null): Promise<void> {
    if (entry) this.ctx.storage.sql.exec('INSERT INTO log (at, action) VALUES (?, ?)', entry.now, JSON.stringify(entry.action));
    await this.ctx.storage.put({
      code: this.code,
      state: this.state,
      tokens: Object.fromEntries(this.tokens),
      lastActivity: this.lastActivity,
    });
    await this.schedule();
  }

  private async schedule(): Promise<void> {
    const s = this.state;
    if (!s) return;
    let at: number;
    if (s.phase !== 'lobby' && s.phase !== 'over') {
      at = Math.min(s.deadline ?? Infinity, (s.startedAt ?? 0) + MAX_GAME_MS);
    } else {
      at = this.lastActivity + (s.phase === 'lobby' ? LOBBY_IDLE_MS : FINISHED_KEEP_MS);
    }
    await this.ctx.storage.setAlarm(at);
  }

  private async close(): Promise<void> {
    for (const ws of this.ctx.getWebSockets()) ws.close(1000, 'room closed');
    this.state = null;
    this.tokens.clear();
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    if (this.creatorIp) await limiterFor(this.env, this.creatorIp).closed(this.code);
  }

  private view(identity: Identity): RoomView {
    const state = this.state as GameState;
    const viewer: Viewer = identity;
    const now = Date.now();
    return {
      ...project(state, viewer),
      code: this.code,
      role: identity.role,
      serverNow: now,
    };
  }

  private send(ws: WebSocket, message: ServerMessage): void {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // socket gone; it will be cleaned up on close
    }
  }
}

