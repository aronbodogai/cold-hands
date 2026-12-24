import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { LANGS, type Lang } from '../engine';
import { catalogs, errorText, rulesText } from '../shared/i18n';
import { ROOM_CODE, TOKEN, type RoomView } from '../shared/protocol';
import type { RoomError } from './room';
import { createRoom, mayJoin, roomStub } from './rooms';

type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean };

const json = (data: unknown): ToolResult => ({ content: [{ type: 'text', text: JSON.stringify(data, null, 1) }] });

const failure = (e: RoomError, lang: Lang): ToolResult => ({
  isError: true,
  content: [{ type: 'text', text: JSON.stringify({ ok: false, code: e.code, message: errorText(lang, e.code, e.params) }) }],
});

/** Agent-friendly view: names instead of ids, plus what to do next. Built only from the projected view. */
function agentView(view: RoomView): Record<string, unknown> {
  const h = catalogs[view.lang].hints;
  const nameOf = (id: string | null) => (id === null ? null : (view.seats.find((x) => x.id === id)?.name ?? id));
  const names = (ids: string[]) => ids.map(nameOf);
  const left = (until: number | null) => (until === null ? null : Math.max(0, Math.ceil((until - view.serverNow) / 1000)));
  const y = view.you;
  const curable = y !== null && y.zombie && !y.original && y.syringe && left(y.cureUntil);
  const next =
    view.phase === 'round' && y && !y.out ? (curable ? h.cure : y.askedBy.length ? h.asked : y.open.length ? h.round : h.wait) : view.phase === 'lull' && curable ? h.cure : view.phase === 'lobby' ? h.lobby : view.phase === 'over' ? h.over : h.wait;
  return {
    room: view.code,
    role: view.role,
    version: view.version,
    phase: view.phase,
    round: view.round,
    secondsLeft: left(view.deadline),
    next,
    you: y && {
      name: nameOf(y.seatId),
      zombie: y.zombie,
      zombieFromStart: y.original,
      points: y.points,
      antidoteLeft: y.syringe,
      antidoteWorksForSeconds: curable || 0,
      canStillTouch: names(y.open),
      waitingFor: nameOf(y.asking),
      askedBy: names(y.askedBy),
      last: y.last && { what: y.last.what, who: nameOf(y.last.who) },
    },
    seats: view.seats.map((x) => ({ seatId: x.id, name: x.name, kind: x.kind, left: x.out, touchedSomeoneThisRound: x.safe })),
    headCounts: view.reports,
    result: view.result && { reason: view.result.reason, winners: names(view.result.winners) },
    reveal: view.reveal && {
      players: Object.fromEntries(Object.entries(view.reveal.bodies).map(([id, b]) => [nameOf(id), { ...b, turned: b.turned && { round: b.turned.round, by: nameOf(b.turned.by) } }])),
      touches: view.reveal.contacts.map((c) => ({ round: c.round, between: [nameOf(c.a), nameOf(c.b)], infected: nameOf(c.infected) })),
    },
  };
}

const tokenArg = z.string().regex(TOKEN).describe('Your token from create_room, join_room or watch_room.');
const codeArg = z.string().regex(ROOM_CODE).describe('4-letter room code, e.g. "KTQM".');

export function buildServer(env: Env, ip: string): McpServer {
  const server = new McpServer(
    { name: 'cold-hands', version: '0.1.0' },
    {
      instructions:
'Cold Hands: a hidden-role party game for 5 to 12 players and 3 rounds. Touch at least one other player each round or you turn into a zombie. Two humans get a point each; a zombie turns the human it touches. Call get_rules first, then create_room (host) or join_room (player), and loop: wait_for_change, then request_contact, answer_request or use_antidote. Never share your token.',
    },
  );
  const withRoom = (token: string) => roomStub(env, token.slice(0, 4));

  server.registerTool('get_rules', { description: 'Read the rules of Cold Hands.', inputSchema: { lang: z.enum(LANGS).optional() } }, async ({ lang }) => ({
    content: [{ type: 'text', text: rulesText(lang ?? 'en').join('\n\n') }],
  }));

  server.registerTool('create_room', { description: 'Create a room. Returns the room code and a host token. The host has no seat; call join_room too to play.', inputSchema: {} }, async () => {
    const r = await createRoom(env, ip);
    return r.ok ? json({ ok: true, roomCode: r.code, hostToken: r.hostToken }) : failure({ ok: false, code: r.code }, 'en');
  });

  server.registerTool('join_room', { description: 'Take a seat in a lobby. Returns your player token. Others see you as an AI player.', inputSchema: { roomCode: codeArg, name: z.string().min(1).max(20) } }, async ({ roomCode, name }) => {
    if (!(await mayJoin(env, ip))) return failure({ ok: false, code: 'RATE_LIMITED' }, 'en');
    const r = await (await roomStub(env, roomCode)).joinSeat(name, 'agent');
    return r.ok ? json({ ok: true, playerToken: r.token, seatId: r.seatId, state: agentView(r.view) }) : failure(r, 'en');
  });

  server.registerTool('watch_room', { description: 'Watch a room as a spectator.', inputSchema: { roomCode: codeArg } }, async ({ roomCode }) => {
    const r = await (await roomStub(env, roomCode)).watch('spectator');
    return r.ok ? json({ ok: true, spectatorToken: r.token, state: agentView(r.view) }) : failure(r, 'en');
  });

  server.registerTool('get_state', { description: 'Your current view: phase, seconds left, your own role and points, who still needs a touch, head counts, result and a "next" hint.', inputSchema: { token: tokenArg } }, async ({ token }) => {
    const r = await (await withRoom(token)).getView(token);
    return r.ok ? json(agentView(r.view)) : failure(r, 'en');
  });

  server.registerTool('wait_for_change', { description: 'Block until the room changes after `sinceVersion` (the `version` from your last state), or 30 s pass.', inputSchema: { token: tokenArg, sinceVersion: z.number().int().min(0) } }, async ({ token, sinceVersion }) => {
    const r = await (await withRoom(token)).waitForChange(token, sinceVersion);
    return r.ok ? json({ changed: r.changed, ...agentView(r.view) }) : failure(r, 'en');
  });

  const act = (name: string, description: string, shape: z.ZodRawShape, toMessage: (args: Record<string, unknown>) => Record<string, unknown> | Promise<Record<string, unknown>>) =>
    server.registerTool(name, { description, inputSchema: { token: tokenArg, ...shape } }, async (args: Record<string, unknown>) => {
      const token = args.token as string;
      const stub = await withRoom(token);
      const r = await stub.act(token, await toMessage(args));
      if (r.ok) return json({ ok: true, ...agentView(r.view) });
      const v = await stub.getView(token);
      return failure(r, v.ok ? v.view.lang : 'en');
    });

  /** Tools take a player's name; the room knows only seat ids. */
  const seatOf = async (token: string, who: string): Promise<string> => {
    const v = await (await withRoom(token)).getView(token);
    return (v.ok && v.view.seats.find((x) => x.name.toLowerCase() === who.trim().toLowerCase() || x.id === who)?.id) || who;
  };
  const player = z.string().min(1).max(32).describe('A player\'s name.');

  act('request_contact', 'Ask someone to touch you. They have 30 seconds to agree. If they have asked you already, you touch at once.', { player }, async (a) => ({ type: 'ask', to: await seatOf(a.token as string, a.player as string) }));
  act('cancel_request', 'Take back your open request.', {}, () => ({ type: 'cancel' }));
  act('answer_request', 'Agree to or refuse a touch someone asked you for.', { player, accept: z.boolean() }, async (a) => ({ type: 'answer', from: await seatOf(a.token as string, a.player as string), yes: a.accept }));
  act('use_antidote', 'Use your antidote. It works only soon after an infection; pressing it at any other time costs nothing.', {}, () => ({ type: 'inject' }));
  act('leave_room', 'Leave the room. Mid-game you no longer count.', {}, () => ({ type: 'leave' }));
  act('end_round', 'Host only: end the round now. Everyone without a touch turns.', {}, () => ({ type: 'endRound' }));
  act('set_minutes', 'Host only, lobby only: round length.', { minutes: z.union([z.literal(3), z.literal(5), z.literal(10), z.literal(15)]) }, (a) => ({ type: 'minutes', minutes: a.minutes }));
  act('add_bot', 'Host only, lobby only: fill a seat with a bot.', {}, () => ({ type: 'addBot' }));
  act('kick_seat', 'Host only: remove a seat. Mid-game that player no longer counts.', { seatId: z.string().min(1).max(32) }, (a) => ({ type: 'kick', seatId: a.seatId }));
  act('set_language', 'Host only, lobby only: the game language.', { lang: z.enum(LANGS) }, (a) => ({ type: 'lang', lang: a.lang }));
  act('set_agent_seats', 'Host only, lobby only: allow or refuse AI players.', { allowed: z.boolean() }, (a) => ({ type: 'agents', allowed: a.allowed }));
  act('start_game', 'Host only: start the game with at least 5 players.', {}, () => ({ type: 'start' }));
  act('rematch', 'Host only, after the game: back to the lobby with the same seats.', {}, () => ({ type: 'rematch' }));

  server.registerTool('export_game', { description: 'Host only, after the game: the seed and actions that replay it exactly.', inputSchema: { token: tokenArg } }, async ({ token }) => {
    const r = await (await withRoom(token)).exportGame(token);
    return r.ok ? json(r.data) : failure(r, 'en');
  });

  return server;
}

/** Stateless Streamable HTTP at /mcp (NFR-MCP-1). Locally open with MCP_DEV_LOGIN=1; Access login is stage 2. */
export async function handleMcp(request: Request, env: Env): Promise<Response> {
  if ((env.MCP_DEV_LOGIN as string) !== '1') {
    return new Response(JSON.stringify({ error: 'MCP login is not configured on this deployment yet.' }), {
      status: 401,
      headers: { 'content-type': 'application/json' },
    });
  }
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  const server = buildServer(env, request.headers.get('CF-Connecting-IP') ?? 'local');
  await server.connect(transport);
  return transport.handleRequest(request);
}

