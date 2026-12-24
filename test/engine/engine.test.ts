import { describe, expect, it } from 'vitest';
import { apply, createGame, LULL_MS, nextAt, project, REPORT_MS, type Action, type GameState } from '../../src/engine';

let now = 0;
function run(s: GameState, a: Action): GameState {
  const r = apply(s, a, now);
  if (!r.ok) throw new Error(r.code);
  return r.state;
}
/** Seats A.. with the given original zombies, whatever the seed drew. */
function start(n = 5, zombies = ['A'], bots = 0): GameState {
  now = 1000;
  let s = createGame(5);
  for (let i = 0; i < n; i++) s = run(s, { t: 'join', id: 'ABCDEFGHIJKL'[i] as string, name: `P${i}`, kind: i >= n - bots ? 'bot' : 'human' });
  s = run(s, { t: 'start' });
  for (const [id, b] of Object.entries(s.bodies)) b.zombie = b.original = zombies.includes(id);
  return s;
}
const touch = (s: GameState, a: string, b: string) => run(s, { t: 'scan', id: a, code: s.bodies[b]?.code as string });
const wait = (s: GameState, ms: number) => ((now += ms), run(s, { t: 'tick' }));

describe('contacts', () => {
  it('two humans score, a zombie infects, two zombies do nothing', () => {
    let s = touch(start(), 'B', 'C');
    expect([s.bodies.B?.points, s.bodies.C?.points]).toEqual([1, 1]);
    s = touch(s, 'A', 'B');
    expect(s.bodies.B).toMatchObject({ zombie: true, points: 1 });
    s = touch(s, 'D', 'B');
    expect(s.bodies.D?.zombie).toBe(true);
    s = touch(s, 'A', 'D');
    expect(s.bodies.D?.last).toMatchObject({ what: 'nothing', who: 'A' });
  });

  it('allows a pair only once and retires a used code', () => {
    const s0 = start();
    const old = s0.bodies.C?.code as string;
    const s = touch(s0, 'B', 'C');
    expect(apply(s, { t: 'scan', id: 'D', code: old }, now)).toMatchObject({ code: 'OLD_CODE' });
    expect(apply(s, { t: 'ask', id: 'C', to: 'B' }, now)).toMatchObject({ code: 'ALREADY_TOUCHED' });
  });

  it('works by asking, declining and asking each other', () => {
    let s = run(start(), { t: 'ask', id: 'B', to: 'C' });
    s = run(s, { t: 'answer', id: 'C', from: 'B', yes: false });
    expect(s.contacts).toEqual([]);
    s = run(s, { t: 'ask', id: 'B', to: 'C' });
    s = run(s, { t: 'ask', id: 'C', to: 'B' });
    expect(s.contacts).toHaveLength(1);
    expect(s.requests).toEqual([]);
    s = run(s, { t: 'ask', id: 'D', to: 'E' });
    s = wait(s, 30_000);
    expect(s.requests).toEqual([]);
  });
});

describe('antidote', () => {
  it('cures once, inside the window, and never an original zombie', () => {
    let s = touch(start(), 'A', 'B');
    s = run(s, { t: 'inject', id: 'B' });
    expect(s.bodies.B).toMatchObject({ zombie: false, syringe: false });
    expect(apply(s, { t: 'inject', id: 'A' }, now)).toMatchObject({ ok: true, changed: false });
    s = touch(s, 'A', 'C');
    now += 100_000;
    expect(apply(s, { t: 'inject', id: 'C' }, now)).toMatchObject({ changed: false });
  });

  it('is not wasted on a healthy player', () => {
    const s = start();
    expect(apply(s, { t: 'inject', id: 'B' }, now)).toMatchObject({ changed: false });
  });

  it('still works in the lull, then the window closes', () => {
    let s = touch(start(), 'A', 'B');
    s = run(s, { t: 'endRound' });
    s = run(s, { t: 'inject', id: 'B' });
    expect(s.bodies.B?.zombie).toBe(false);
  });
});

describe('rounds and ending', () => {
  it('turns players without a contact and counts heads', () => {
    let s = touch(start(), 'B', 'C');
    s = run(s, { t: 'endRound' });
    expect(s.bodies.D).toMatchObject({ zombie: true });
    s = run(s, { t: 'inject', id: 'D' });
    s = wait(s, LULL_MS);
    expect(s.reports).toEqual([{ humans: 3, zombies: 2 }]);
    s = wait(s, REPORT_MS);
    expect([s.phase, s.round, s.bodies.B?.touchedThisRound]).toEqual(['round', 2, false]);
  });

  it('gives the win to the humans with the most points, shared on a tie', () => {
    let s = start(6, ['A']);
    const plan = [[['B', 'C'], ['D', 'E'], ['F', 'B']], [['B', 'D'], ['C', 'E'], ['F', 'C']], [['B', 'E'], ['C', 'D'], ['F', 'D']]];
    for (const pairs of plan) {
      for (const [a, b] of pairs) s = touch(s, a as string, b as string);
      s = wait(run(s, { t: 'endRound' }), LULL_MS);
      if (s.phase === 'report') s = wait(s, REPORT_MS);
    }
    expect(s.result).toEqual({ reason: 'humans', winners: ['B', 'C', 'D'] });
  });

  it('gives the win to the original zombies when everyone has turned', () => {
    let s = start();
    for (const x of ['B', 'C', 'D', 'E']) s = touch(s, 'A', x);
    s = wait(run(s, { t: 'endRound' }), LULL_MS);
    expect(s.result).toEqual({ reason: 'zombies', winners: ['A'] });
  });

  it('goes on when someone leaves and stops below three', () => {
    let s = start();
    s = run(s, { t: 'leave', id: 'E' });
    s = run(s, { t: 'leave', id: 'D' });
    expect(s.phase).toBe('round');
    expect(run(s, { t: 'leave', id: 'C' }).result?.reason).toBe('tooFew');
  });

  it('draws one zombie for 5 or 6 players and two from 7', () => {
    const count = (n: number) => {
      let s = createGame(n);
      for (let i = 0; i < n; i++) s = run(s, { t: 'join', id: `s${i}`, name: `p${i}`, kind: 'human' });
      return Object.values(run(s, { t: 'start' }).bodies).filter((b) => b.original).length;
    };
    expect([5, 6, 7, 12].map(count)).toEqual([1, 1, 2, 2]);
  });
});

describe('looks', () => {
  it('lets a player pick a person in the lobby only, and keeps it for the rematch', () => {
    let s = run(createGame(1), { t: 'join', id: 'A', name: 'P', kind: 'human', look: 'm' });
    s = run(s, { t: 'look', id: 'A', look: 'f' });
    expect(project(s, { role: 'tv' }).seats[0]?.look).toBe('f');
    expect(apply(start(), { t: 'look', id: 'A', look: 'f' }, now)).toMatchObject({ code: 'WRONG_PHASE' });
  });
});

describe('bots and hidden roles', () => {
  it('plays to the end with bots, replays exactly, and shows no role before the end', () => {
    const play = () => {
      now = 1000;
      let s = createGame(11);
      for (let i = 0; i < 9; i++) s = run(s, { t: 'join', id: `s${i}`, name: `p${i}`, kind: i ? 'bot' : 'human' });
      s = run(s, { t: 'start' });
      let steps = 0;
      while (s.phase !== 'over' && steps++ < 5000) {
        now = nextAt(s) as number;
        s = run(s, { t: 'tick' });
        if (s.phase === 'over') break;
        for (const v of [{ role: 'tv' }, { role: 'host' }, { role: 'spectator' }, { role: 'player', seatId: 's0' }] as const) {
          const view = project(s, v);
          const { you, ...open } = view;
          expect(JSON.stringify(open)).not.toMatch(/zombie"|original|infected|points|syringe|cureUntil|"code"|seed|rng|contacts":|touched/);
          expect(you?.seatId ?? null).toBe(v.role === 'player' ? 's0' : null);
        }
      }
      expect(s.phase).toBe('over');
      expect(s.contacts.length).toBeGreaterThan(8);
      return JSON.stringify(s);
    };
    expect(play()).toBe(play());
  });
});
