import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LocalGame, ME, type Store } from '../../src/client/local';

const memory = (): Store & { v: string | null } => ({ v: null, get() { return this.v; }, set(x) { this.v = x; } });
const setup = { name: 'Dóri', look: 'f' as const, players: 8, minutes: 3, lang: 'en' as const };

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('plays whole games against bots by the clock alone', () => {
  const reasons = new Set<string>();
  for (let seed = 1; seed <= 60; seed++) {
    const g = LocalGame.start({ ...setup, players: 5 + (seed % 8) }, memory(), seed);
    for (let i = 0; i < 800 && g.view.phase !== 'over'; i++) {
      const y = g.view.you;
      if (g.view.phase === 'round' && y?.askedBy[0]) g.send({ t: 'answer', from: y.askedBy[0], yes: seed % 3 !== 0 });
      else if (g.view.phase === 'round' && y && !y.asking && y.open[0] && seed % 2) g.send({ t: 'ask', to: y.open[0] });
      expect(g.view.reveal).toBeNull();
      vi.advanceTimersByTime(1000);
    }
    expect(g.view.phase, `seed ${seed}`).toBe('over');
    reasons.add(g.view.result?.reason ?? '');
    const r = g.view.reveal;
    for (const [id, b] of Object.entries(r?.bodies ?? {})) if (b.zombie && !b.original) expect(b.turned, `${seed} ${id}`).not.toBeNull();
    g.quit();
  }
  expect(reasons.has('humans')).toBe(true);
});

it('a reload continues the game, and the time away does not count', () => {
  const store = memory();
  const g = LocalGame.start(setup, store, 7);
  vi.advanceTimersByTime(30_000);
  g.pause();
  const left = (g.view.deadline ?? 0) - Date.now();
  vi.advanceTimersByTime(3_600_000);
  const back = LocalGame.resume(store);
  expect(back?.view.phase).toBe('round');
  expect((back?.view.deadline ?? 0) - Date.now()).toBe(left);
  expect(back?.view.you?.seatId).toBe(ME);
  back?.quit();
  expect(LocalGame.resume(store)).toBeNull();
});
