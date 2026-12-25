import { z } from 'zod';
import { LANGS, LOOKS } from '../engine';
import { rulesText } from '../shared/i18n';
import { ROOM_CODE, TOKEN, TV_ID } from '../shared/protocol';
import { matchmaker } from './matchmaker';
import { handleMcp } from './mcp';
import { clientIp } from './limiter';
import { randomHex } from './tokens';
import { createRoom, mayJoin, roomStub } from './rooms';

export { Room } from './room';
export { Limiter } from './limiter';
export { Pairing } from './pairing';
export { Matchmaker } from './matchmaker';

const CreateBody = z.object({ lang: z.enum(LANGS).optional() });
const JoinBody = z.object({ name: z.string().min(1).max(20), look: z.enum(LOOKS).optional() });
const QuickBody = z.object({ name: z.string().min(1).max(20), look: z.enum(LOOKS), lang: z.enum(LANGS) });
const ExportBody = z.object({ token: z.string().max(64) });
const WatchBody = z.object({ as: z.enum(['spectator', 'tv']) });

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

async function body<T>(request: Request, schema: z.ZodType<T>): Promise<T | null> {
  try {
    const parsed = schema.safeParse(await request.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === '/mcp') return handleMcp(request, env);

    if (path === '/api/health') {
      return env.PUBLIC_ORIGIN ? new Response('Not found', { status: 404 }) : json({ ok: true });
    }

    if (path === '/api/rules' && request.method === 'GET') {
      const lang = z.enum(LANGS).catch('en').parse(url.searchParams.get('lang'));
      return json({ lang, paragraphs: rulesText(lang) });
    }

    if (path === '/api/rooms' && request.method === 'POST') {
      const b = await body(request, CreateBody);
      const r = await createRoom(env, clientIp(request), b?.lang);
      return json(r, r.ok ? 200 : 429);
    }

    if (path === '/api/quick' && request.method === 'POST') {
      const b = await body(request, QuickBody);
      if (!b) return json({ ok: false, code: 'BAD_MESSAGE' }, 400);
      if (!(await mayJoin(env, clientIp(request)))) return json({ ok: false, code: 'RATE_LIMITED' }, 429);
      try {
        const r = await matchmaker(env).joinOrCreate(b.name, b.look, b.lang);
        return json(r, r.ok ? 200 : 400);
      } catch (e) {
        console.error('quick game failed', e);
        return json({ ok: false, code: 'UNKNOWN', detail: String(e) }, 500);
      }
    }

    if (path === '/api/tv' && request.method === 'POST') {
      if (!(await mayJoin(env, clientIp(request)))) return json({ ok: false, code: 'RATE_LIMITED' }, 429);
      const id = randomHex(16);
      return json({ ok: true, id, ...(await env.PAIRING.get(env.PAIRING.idFromName(id)).init()) });
    }

    const tv = path.match(/^\/api\/tv\/([0-9a-f]{32})\/(ws|pair)$/);
    if (tv && TV_ID.test(tv[1] ?? '')) {
      const stub = env.PAIRING.get(env.PAIRING.idFromName(tv[1] as string));
      if (tv[2] === 'ws') return stub.fetch(request);
      if (request.method !== 'POST') return json({ ok: false, code: 'BAD_MESSAGE' }, 405);
      const b = await body(request, ExportBody);
      if (!b || !TOKEN.test(b.token)) return json({ ok: false, code: 'BAD_MESSAGE' }, 400);
      if (!(await stub.waiting())) return json({ ok: false, code: 'TV_GONE' }, 400);
      const code = b.token.slice(0, 4);
      const r = await (await roomStub(env, code)).addTv(b.token);
      if (!r.ok) return json(r, 400);
      return (await stub.deliver(code, r.token)) ? json({ ok: true }) : json({ ok: false, code: 'TV_GONE' }, 400);
    }

    const m = path.match(/^\/api\/rooms\/([A-Z]{4})\/(join|watch|ws|export)$/);
    if (m && ROOM_CODE.test(m[1] ?? '')) {
      const stub = await roomStub(env, m[1] as string);
      if (m[2] === 'ws') return stub.fetch(request);
      if (request.method !== 'POST') return json({ ok: false, code: 'BAD_MESSAGE' }, 405);
      if (m[2] === 'join') {
        const b = await body(request, JoinBody);
        if (!b) return json({ ok: false, code: 'BAD_MESSAGE' }, 400);
        if (!(await mayJoin(env, clientIp(request)))) return json({ ok: false, code: 'RATE_LIMITED' }, 429);
        const r = await stub.joinSeat(b.name, 'human', b.look);
        return json(r, r.ok ? 200 : 400);
      }
      if (m[2] === 'export') {
        const b = await body(request, ExportBody);
        if (!b) return json({ ok: false, code: 'BAD_MESSAGE' }, 400);
        const r = await stub.exportGame(b.token);
        return json(r, r.ok ? 200 : 400);
      }
      const b = await body(request, WatchBody);
      if (!b) return json({ ok: false, code: 'BAD_MESSAGE' }, 400);
      const r = await stub.watch(b.as);
      return json(r, r.ok ? 200 : 400);
    }

    return new Response('Not found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;
