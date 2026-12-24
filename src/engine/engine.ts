import { nextInt } from './rng';
import {
  LULL_MS,
  NAME_MAX,
  REPORT_MS,
  REQUEST_MS,
  ROUND_MINUTES,
  ROUNDS,
  SEATS_MAX,
  SEATS_MIN,
  WINDOW_SHARE,
  type Action,
  type ApplyResult,
  type Body,
  type ErrorCode,
  type GameResult,
  type GameState,
  type Outcome,
} from './types';

export function createGame(seed: number): GameState {
  return {
    v: 1, version: 0, seed: seed >>> 0, rng: seed >>> 0, phase: 'lobby', lang: 'en', agentSeatsAllowed: true, minutes: 5,
    seats: [], bodies: {}, round: 0, deadline: null, requests: [], contacts: [], cures: [], missed: [], reports: [], result: null,
  };
}

/** One zombie for 5 or 6 players, two from 7 (GAME_RULES §4.1). */
export const zombiesFor = (players: number): number => (players >= 7 ? 2 : 1);

const fail = (code: ErrorCode, params?: Record<string, string | number>): ApplyResult => ({ ok: false, code, ...(params ? { params } : {}) });
const done = (state: GameState): ApplyResult => ({ ok: true, state: { ...state, version: state.version + 1 }, changed: true });

function draw(s: GameState, min: number, max: number): number {
  const r = nextInt(s.rng, min, max);
  s.rng = r.state;
  return r.value;
}
const newCode = (s: GameState): string => Array.from({ length: 4 }, () => draw(s, 0, 0xffff).toString(16).padStart(4, '0')).join('');
const isBot = (s: GameState, id: string): boolean => s.seats.find((x) => x.id === id)?.kind === 'bot';
const active = (s: GameState): string[] => s.seats.map((x) => x.id).filter((id) => !s.bodies[id]?.out);

/** Seats this player may still touch. */
export function partners(s: GameState, id: string): string[] {
  const me = s.bodies[id];
  return me && !me.out ? active(s).filter((x) => x !== id && !me.touched.includes(x)) : [];
}

/** When the state next changes by itself. */
export function nextAt(s: GameState): number | null {
  if (s.deadline === null) return null;
  const times = [s.deadline];
  if (s.phase === 'round') times.push(...s.requests.map((r) => r.until));
  if (s.phase === 'round' || s.phase === 'lull') for (const id of active(s)) if (isBot(s, id)) times.push(s.bodies[id]?.botAt ?? Infinity);
  return Math.min(...times);
}

/** Pure transition: same state + action + now always gives the same result. */
export function apply(prev: GameState, action: Action, now: number): ApplyResult {
  const s = structuredClone(prev);
  const lobbyOnly = action.t === 'join' || action.t === 'look' || action.t === 'lang' || action.t === 'agents' || action.t === 'minutes' || action.t === 'start';
  if (lobbyOnly && s.phase !== 'lobby') return fail('WRONG_PHASE');
  const inRound = action.t === 'ask' || action.t === 'cancel' || action.t === 'answer' || action.t === 'scan' || action.t === 'endRound';
  // Only contacts received strictly before the deadline count.
  if (inRound && (s.phase !== 'round' || (s.deadline !== null && now >= s.deadline))) return fail('WRONG_PHASE');
  if ('id' in action && !lobbyOnly) {
    if (!s.seats.some((x) => x.id === action.id)) return fail('UNKNOWN_SEAT');
    if (s.bodies[action.id]?.out) return fail('YOU_ARE_OUT');
  }

  switch (action.t) {
    case 'join': {
      if (action.kind === 'agent' && !s.agentSeatsAllowed) return fail('AGENTS_OFF');
      if (s.seats.length >= SEATS_MAX) return fail('ROOM_FULL');
      const name = action.name.trim().replace(/\s+/g, ' ');
      if (name.length < 1 || name.length > NAME_MAX) return fail('BAD_NAME', { max: NAME_MAX });
      if (s.seats.some((x) => x.id === action.id || x.name.toLowerCase() === name.toLowerCase())) return fail('NAME_TAKEN');
      s.seats.push({ id: action.id, name, kind: action.kind, look: action.look ?? (s.seats.length % 2 ? 'f' : 'm') });
      return done(s);
    }
    case 'look': {
      const seat = s.seats.find((x) => x.id === action.id);
      if (!seat) return fail('UNKNOWN_SEAT');
      seat.look = action.look;
      return done(s);
    }
    case 'lang':
      s.lang = action.lang;
      return done(s);
    case 'agents':
      s.agentSeatsAllowed = action.allowed;
      return done(s);
    case 'minutes':
      if (!(ROUND_MINUTES as readonly number[]).includes(action.minutes)) return fail('WRONG_PHASE');
      s.minutes = action.minutes;
      return done(s);
    case 'start': {
      if (s.seats.length < SEATS_MIN) return fail('NEED_PLAYERS', { min: SEATS_MIN });
      if (s.seats.every((x) => x.kind === 'bot')) return fail('NEED_HUMAN');
      const ids = s.seats.map((x) => x.id);
      const originals = new Set<string>();
      while (originals.size < zombiesFor(ids.length)) originals.add(ids[draw(s, 0, ids.length - 1)] as string);
      s.bodies = Object.fromEntries(
        ids.map((id): [string, Body] => [
          id,
          { zombie: originals.has(id), original: originals.has(id), turned: null, points: 0, syringe: true, cureUntil: null, out: false, touched: [], touchedThisRound: false, code: newCode(s), last: null, botAt: 0 },
        ]),
      );
      startRound(s, now);
      return done(s);
    }
    case 'leave': {
      if (s.phase === 'over') return fail('WRONG_PHASE');
      if (s.phase === 'lobby') s.seats = s.seats.filter((x) => x.id !== action.id);
      else {
        (s.bodies[action.id] as Body).out = true;
        s.requests = s.requests.filter((r) => r.from !== action.id && r.to !== action.id);
        if (active(s).length < 3) finish(s, { reason: 'tooFew', winners: [] });
      }
      return done(s);
    }
    case 'ask': {
      if (!partners(s, action.id).includes(action.to)) return fail('ALREADY_TOUCHED');
      // Two players asking each other is an agreement.
      if (s.requests.some((r) => r.from === action.to && r.to === action.id)) contact(s, action.id, action.to, now);
      else {
        s.requests = s.requests.filter((r) => r.from !== action.id);
        s.requests.push({ from: action.id, to: action.to, until: now + REQUEST_MS });
        const b = s.bodies[action.to] as Body;
        if (isBot(s, action.to)) b.botAt = Math.min(b.botAt, now + draw(s, 1500, 4000));
      }
      return done(s);
    }
    case 'cancel':
      s.requests = s.requests.filter((r) => r.from !== action.id);
      return done(s);
    case 'answer': {
      if (!s.requests.some((r) => r.from === action.from && r.to === action.id)) return fail('NO_REQUEST');
      if (action.yes) contact(s, action.from, action.id, now);
      else s.requests = s.requests.filter((r) => !(r.from === action.from && r.to === action.id));
      return done(s);
    }
    case 'scan': {
      const to = active(s).find((id) => id !== action.id && s.bodies[id]?.code === action.code);
      if (!to) return fail('OLD_CODE');
      if (!partners(s, action.id).includes(to)) return fail('ALREADY_TOUCHED');
      contact(s, action.id, to, now);
      return done(s);
    }
    case 'inject': {
      if (s.phase !== 'round' && s.phase !== 'lull') return fail('WRONG_PHASE');
      // Pressing it when it can't work changes nothing: the syringe is never wasted, and nobody learns why.
      if (!inject(s, action.id, now)) return { ok: true, state: prev, changed: false };
      return done(s);
    }
    case 'endRound':
      startLull(s, now);
      return done(s);
    case 'tick': {
      const at = nextAt(s);
      if (at === null || now < at) return { ok: true, state: prev, changed: false };
      if (now >= (s.deadline as number)) {
        if (s.phase === 'round') startLull(s, now);
        else if (s.phase === 'lull') report(s, now);
        else if (s.phase === 'report') startRound(s, now);
        return done(s);
      }
      s.requests = s.requests.filter((r) => r.until > now);
      for (const id of active(s)) if (isBot(s, id) && (s.bodies[id] as Body).botAt <= now) botTurn(s, id, now);
      return done(s);
    }
    case 'rematch': {
      if (s.phase !== 'over') return fail('WRONG_PHASE');
      // A fresh seed: the last one may have been exported.
      return done({ ...createGame(action.seed), version: s.version, lang: s.lang, agentSeatsAllowed: s.agentSeatsAllowed, minutes: s.minutes, seats: s.seats.filter((x) => !s.bodies[x.id]?.out) });
    }
  }
}

function note(b: Body, what: Outcome, who: string | null): void {
  b.last = { what, who, n: (b.last?.n ?? 0) + 1 };
}

function infect(s: GameState, id: string, by: string | null, now: number): void {
  const b = s.bodies[id] as Body;
  b.zombie = true;
  b.turned = { round: s.round, by };
  b.cureUntil = now + s.minutes * 60_000 * WINDOW_SHARE;
  if (isBot(s, id)) b.botAt = Math.min(b.botAt, now + draw(s, 4000, 9000));
}

function contact(s: GameState, a: string, b: string, now: number): void {
  const x = s.bodies[a] as Body;
  const y = s.bodies[b] as Body;
  x.touched.push(b);
  y.touched.push(a);
  x.touchedThisRound = y.touchedThisRound = true;
  x.code = newCode(s);
  y.code = newCode(s);
  s.requests = s.requests.filter((r) => !(r.from === a || (r.from === b && r.to === a)));
  let infected: string | null = null;
  if (!x.zombie && !y.zombie) {
    x.points += 1;
    y.points += 1;
    note(x, 'point', b);
    note(y, 'point', a);
  } else if (x.zombie && y.zombie) {
    note(x, 'nothing', b);
    note(y, 'nothing', a);
  } else {
    const [victim, biter] = x.zombie ? [b, a] : [a, b];
    infected = victim;
    note(s.bodies[victim] as Body, 'gotInfected', biter);
    note(s.bodies[biter] as Body, 'infected', victim);
    infect(s, victim, biter, now);
  }
  s.contacts.push({ round: s.round, a, b, infected, point: !x.zombie && !y.zombie });
}

function inject(s: GameState, id: string, now: number): boolean {
  const b = s.bodies[id] as Body;
  if (!b.syringe || !b.zombie || b.original || b.cureUntil === null || now >= b.cureUntil) return false;
  b.syringe = false;
  b.zombie = false;
  b.turned = null;
  b.cureUntil = null;
  note(b, 'cured', null);
  s.cures.push({ round: s.round, id });
  return true;
}

function startRound(s: GameState, now: number): void {
  s.round += 1;
  s.phase = 'round';
  s.deadline = now + s.minutes * 60_000;
  s.requests = [];
  for (const id of active(s)) {
    const b = s.bodies[id] as Body;
    b.touchedThisRound = false;
    b.botAt = now + draw(s, 6000, 20_000);
  }
}

function startLull(s: GameState, now: number): void {
  s.requests = [];
  for (const id of active(s)) {
    const b = s.bodies[id] as Body;
    if (!b.touchedThisRound) {
      s.missed.push({ round: s.round, id });
      if (b.zombie) note(b, 'missed', null);
      else {
        infect(s, id, null, now);
        note(b, 'missed', null);
      }
    }
    // Every open window closes with the lull.
    if (b.cureUntil !== null) b.cureUntil = Math.min(Math.max(b.cureUntil, now), now + LULL_MS);
    if (isBot(s, id)) b.botAt = b.cureUntil !== null ? now + draw(s, 4000, 12_000) : Infinity;
  }
  s.phase = 'lull';
  s.deadline = now + LULL_MS;
}

function report(s: GameState, now: number): void {
  const ids = active(s);
  for (const id of ids) (s.bodies[id] as Body).cureUntil = null;
  const zombies = ids.filter((id) => s.bodies[id]?.zombie).length;
  const humans = ids.length - zombies;
  s.reports.push({ humans, zombies });
  if (humans === 0) return finish(s, { reason: 'zombies', winners: s.seats.map((x) => x.id).filter((id) => s.bodies[id]?.original && !s.bodies[id]?.out) });
  if (s.round >= ROUNDS) {
    const alive = ids.filter((id) => !s.bodies[id]?.zombie);
    const top = Math.max(...alive.map((id) => s.bodies[id]?.points ?? 0));
    return finish(s, { reason: 'humans', winners: alive.filter((id) => s.bodies[id]?.points === top) });
  }
  s.phase = 'report';
  s.deadline = now + REPORT_MS;
}

function finish(s: GameState, result: GameResult): void {
  s.phase = 'over';
  s.deadline = null;
  s.requests = [];
  s.result = result;
}

/** Bots see only what a player in that seat would see: their own body and the requests sent to them. */
function botTurn(s: GameState, id: string, now: number): void {
  const b = s.bodies[id] as Body;
  b.botAt = now + draw(s, 8000, 25_000);
  if (b.zombie && b.cureUntil !== null && b.syringe && draw(s, 1, 100) <= 75) inject(s, id, now);
  if (s.phase !== 'round') {
    b.botAt = Infinity;
    return;
  }
  const incoming = s.requests.find((r) => r.to === id);
  if (incoming) {
    if (!b.touchedThisRound || b.zombie || draw(s, 1, 100) <= 65) contact(s, incoming.from, id, now);
    else s.requests = s.requests.filter((r) => r !== incoming);
    return;
  }
  const open = partners(s, id);
  if (!open.length || s.requests.some((r) => r.from === id)) return;
  // One contact is needed each round; zombies go looking for more.
  if (b.touchedThisRound && draw(s, 1, 100) > (b.zombie ? 45 : 15)) return;
  const to = open[draw(s, 0, open.length - 1)] as string;
  s.requests.push({ from: id, to, until: now + REQUEST_MS });
  if (isBot(s, to)) (s.bodies[to] as Body).botAt = Math.min((s.bodies[to] as Body).botAt, now + draw(s, 2000, 6000));
}
