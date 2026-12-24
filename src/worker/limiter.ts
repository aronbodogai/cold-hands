import { DurableObject } from 'cloudflare:workers';

/** Exact rolling limits per IP (NFR-SEC-7): ≤ 10 rooms per hour, ≤ 10 joins per minute, ≤ 3 open rooms. */
export const LIMITS = {
  createPerHour: 10,
  joinPerMinute: 10,
  openRooms: 3,
} as const;

/** Safety net: an open-room entry older than the longest possible room life no longer counts. */
const OPEN_TTL_MS = 4 * 60 * 60 * 1000;

export type CreateCheck = 'ok' | 'RATE_LIMITED' | 'TOO_MANY_ROOMS';

interface LimiterState {
  creates: number[];
  joins: number[];
  /** Rooms this IP created whose game has not finished yet. */
  open: { code: string; at: number }[];
}

export class Limiter extends DurableObject<Env> {
  private async load(): Promise<LimiterState> {
    const s = (await this.ctx.storage.get<LimiterState>('s')) ?? { creates: [], joins: [], open: [] };
    // Entries stored before the open list carried a time count from now.
    s.open = s.open.map((o) => (typeof o === 'string' ? { code: o, at: Date.now() } : o));
    return s;
  }

  private async save(s: LimiterState): Promise<void> {
    await this.ctx.storage.put('s', s);
  }

  async tryCreate(now: number): Promise<CreateCheck> {
    const s = await this.load();
    s.creates = s.creates.filter((t) => now - t < 3_600_000);
    s.open = s.open.filter((o) => now - o.at < OPEN_TTL_MS);
    if (s.open.length >= LIMITS.openRooms) {
      await this.save(s);
      return 'TOO_MANY_ROOMS';
    }
    if (s.creates.length >= LIMITS.createPerHour) return 'RATE_LIMITED';
    s.creates.push(now);
    await this.save(s);
    return 'ok';
  }

  /** A room counts as open from creation until its game ends or the room closes. */
  async opened(code: string, now = Date.now()): Promise<void> {
    const s = await this.load();
    if (!s.open.some((o) => o.code === code)) s.open.push({ code, at: now });
    await this.save(s);
  }

  async closed(code: string): Promise<void> {
    const s = await this.load();
    s.open = s.open.filter((o) => o.code !== code);
    await this.save(s);
  }

  async tryJoin(now: number): Promise<boolean> {
    const s = await this.load();
    s.joins = s.joins.filter((t) => now - t < 60_000);
    if (s.joins.length >= LIMITS.joinPerMinute) return false;
    s.joins.push(now);
    await this.save(s);
    return true;
  }
}

export function clientIp(request: Request): string {
  return request.headers.get('CF-Connecting-IP') ?? 'local';
}

export function limiterFor(env: Env, ip: string) {
  return env.LIMITER.get(env.LIMITER.idFromName(ip));
}
