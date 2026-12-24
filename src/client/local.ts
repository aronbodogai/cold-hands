import { apply, createGame, nextAt, project, type Action, type GameState, type GameView, type Lang, type Look } from '../engine';
import type { Move } from './connection';

const BOTS = ['Bence', 'Dóri', 'Márk', 'Zsófi', 'Ádám', 'Luca', 'Tomi', 'Réka', 'Gergő', 'Nóri', 'Máté', 'Eszter'];
const KEY = 'ch:solo';
export const ME = 'me';

export interface Store {
  get: () => string | null;
  set: (v: string | null) => void;
}
const device: Store = {
  get: () => { try { return localStorage.getItem(KEY); } catch { return null; } },
  set: (v) => { try { if (v === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, v); } catch { /* private window */ } },
};

export interface Setup {
  name: string;
  look: Look;
  players: number;
  minutes: number;
  lang: Lang;
}

const newSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0] as number;

/** A whole game on this device: the same rules as the server, one person and bots. */
export class LocalGame {
  view: GameView;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private listeners = new Set<() => void>();
  private constructor(private state: GameState, private store: Store) {
    this.view = this.look();
    this.plan();
  }

  static start(o: Setup, store: Store = device, seed = newSeed()): LocalGame {
    let s = createGame(seed);
    const name = o.name.trim().slice(0, 20);
    const run = (a: Action) => {
      const r = apply(s, a, Date.now());
      if (!r.ok) throw new Error(r.code);
      s = r.state;
    };
    run({ t: 'join', id: ME, name, kind: 'human', look: o.look });
    const names = BOTS.filter((x) => x.toLowerCase() !== name.toLowerCase());
    for (let i = 0; i < o.players - 1; i++) run({ t: 'join', id: `b${i}`, name: names[i] as string, kind: 'bot' });
    run({ t: 'lang', lang: o.lang });
    run({ t: 'minutes', minutes: o.minutes });
    run({ t: 'start' });
    const g = new LocalGame(s, store);
    g.save();
    return g;
  }

  /** Continues the game a reload interrupted; the time away does not count. */
  static resume(store: Store = device): LocalGame | null {
    try {
      const raw = store.get();
      if (!raw) return null;
      const { at, state } = JSON.parse(raw) as { at: number; state: GameState };
      if (state.v !== 1) return null;
      const away = Math.max(0, Date.now() - at);
      if (state.deadline !== null) state.deadline += away;
      for (const r of state.requests) r.until += away;
      for (const b of Object.values(state.bodies)) {
        if (b.cureUntil !== null) b.cureUntil += away;
        // Infinity (nothing planned) turns into null in JSON.
        b.botAt = b.botAt === null ? Infinity : b.botAt + away;
      }
      return new LocalGame(state, store);
    } catch {
      return null;
    }
  }

  subscribe = (f: () => void): (() => void) => {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  };

  send = (m: Move): void => {
    this.run(m.t === 'rematch' ? { t: 'rematch', seed: newSeed() } : m.t === 'endRound' ? m : { ...m, id: ME });
    if (m.t === 'rematch') this.run({ t: 'start' });
  };

  /** Keeps the clock honest when the page goes away. */
  save(): void {
    this.store.set(JSON.stringify({ at: Date.now(), state: this.state }));
  }
  quit(): void {
    clearTimeout(this.timer);
    this.store.set(null);
  }
  /** Stops the clock without forgetting the game. */
  pause(): void {
    clearTimeout(this.timer);
    this.save();
  }

  private look(): GameView {
    return project(this.state, { role: 'player', seatId: ME });
  }
  private run(a: Action): void {
    const r = apply(this.state, a, Date.now());
    if (!r.ok || !r.changed) return;
    this.state = r.state;
    this.view = this.look();
    this.save();
    this.plan();
    for (const f of this.listeners) f();
  }
  private plan(): void {
    clearTimeout(this.timer);
    const at = nextAt(this.state);
    if (at === null) return;
    this.timer = setTimeout(() => {
      this.run({ t: 'tick' });
      this.plan();
    }, Math.max(0, at - Date.now()) + 5);
  }
}
