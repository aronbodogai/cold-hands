import { DurableObject } from 'cloudflare:workers';
import type { Lang, Look } from '../engine';
import { SEATS_MAX } from '../engine';
import { Query, type IRoomCache } from './colyseus/Query';
import { roomStub } from './rooms';
import { randomCode } from './tokens';

const RETRIES = 5;

export type QuickResult = { ok: true; code: string; token: string } | { ok: false; code: 'RATE_LIMITED' | 'BAD_NAME'; params?: Record<string, string | number> };

/**
 * Finds strangers a public game. The flow is Colyseus' `joinOrCreate` (MatchMaker.ts, MIT, see colyseus/LICENSE):
 * find an unlocked public room by filter, else create one while others wait, then reserve a seat, and retry when the room filled up meanwhile.
 * Its process-wide lock is a queue here, because one Durable Object sees every request.
 * Calls go one way only, from here to a room. Rooms that called back made Cloudflare refuse busy moments with "Subrequest depth limit exceeded".
 */
export class Matchmaker extends DurableObject<Env> {
  private queue: Promise<unknown> = Promise.resolve();

  async joinOrCreate(name: string, look: Look, lang: Lang): Promise<QuickResult> {
    const run = this.queue.then(() => this.find(name, look, lang));
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** Games that haven't started. A listing ends with its countdown, so rooms never have to report back. */
  private async rooms(): Promise<IRoomCache[]> {
    const all = [...(await this.ctx.storage.list<IRoomCache>()).values()];
    const open = all.filter((r) => (r.startsAt ?? 0) > Date.now());
    for (const r of all) if (!open.includes(r)) await this.ctx.storage.delete(r.roomId);
    return open;
  }

  private async find(name: string, look: Look, lang: Lang): Promise<QuickResult> {
    for (let i = 0; i < RETRIES; i++) {
      const filter = { name: 'cold-hands', locked: false, private: false, lang };
      // The fullest room first, so people meet instead of spreading out.
      const listed = new Query<IRoomCache>(await this.rooms(), filter).sort({ clients: 'desc', createdAt: 'asc' }).filter(filter)[0];
      const room = listed ?? (await this.create(lang));
      if (!room) break;
      const code = room.roomId;
      const seat = await this.reserve(code, name, look);
      if (seat.ok) {
        const clients = seat.view.seats.length;
        await this.ctx.storage.put(code, { ...room, clients, locked: clients >= room.maxClients, startsAt: seat.view.quick?.startsAt ?? 0 });
        return { ok: true, code, token: seat.token };
      }
      if (seat.code === 'BAD_NAME') return { ok: false, code: 'BAD_NAME', ...(seat.params ? { params: seat.params } : {}) };
      // Full, started or gone since it was listed.
      await this.ctx.storage.delete(code);
    }
    return { ok: false, code: 'RATE_LIMITED' };
  }

  private async create(lang: Lang): Promise<IRoomCache | null> {
    for (let i = 0; i < 10; i++) {
      const code = randomCode();
      if (!(await (await roomStub(this.env, code)).init(code, '', lang, true))) continue;
      return { name: 'cold-hands', roomId: code, clients: 0, maxClients: SEATS_MAX, locked: false, private: false, metadata: { lang }, createdAt: Date.now() };
    }
    return null;
  }

  /** Strangers may share a name; the later one gets a number. */
  private async reserve(code: string, name: string, look: Look) {
    const room = await roomStub(this.env, code);
    let r = await room.joinSeat(name, 'human', look);
    for (let n = 2; !r.ok && r.code === 'NAME_TAKEN' && n <= SEATS_MAX; n++) r = await room.joinSeat(`${name.trim().slice(0, 17)} ${n}`, 'human', look);
    return r;
  }
}

export const matchmaker = (env: Env) => env.MATCHMAKER.get(env.MATCHMAKER.idFromName('main'));
