import type { Lang } from '../engine';
import { limiterFor } from './limiter';
import { randomCode } from './tokens';

export async function roomStub(env: Env, code: string) {
  return env.ROOM.get(env.ROOM.idFromName(code));
}

export type CreateResult = { ok: true; code: string; hostToken: string } | { ok: false; code: 'RATE_LIMITED' | 'TOO_MANY_ROOMS' };

/** New room with a fresh code; retries on collision. Counts against the caller's per-IP limits. */
export async function createRoom(env: Env, ip: string, lang: Lang = 'en'): Promise<CreateResult> {
  const limiter = limiterFor(env, ip);
  const check = await limiter.tryCreate(Date.now());
  if (check !== 'ok') return { ok: false, code: check };
  for (let i = 0; i < 10; i++) {
    const code = randomCode();
    const r = await (await roomStub(env, code)).init(code, ip, lang);
    if (r) {
      await limiter.opened(code);
      return { ok: true, code, hostToken: r.hostToken };
    }
  }
  return { ok: false, code: 'RATE_LIMITED' };
}

export async function mayJoin(env: Env, ip: string): Promise<boolean> {
  return limiterFor(env, ip).tryJoin(Date.now());
}
