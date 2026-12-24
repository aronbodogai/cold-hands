import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import en from '../src/shared/i18n/en.json';
import hu from '../src/shared/i18n/hu.json';

const flat = (o: object, p = ''): [string, string][] =>
  Object.entries(o).flatMap(([k, v]) => (typeof v === 'string' ? [[p + k, v] as [string, string]] : flat(v as object, `${p}${k}.`)));

it('both languages have the same keys, no empty text and the same placeholders', () => {
  const a = new Map(flat(en));
  const b = new Map(flat(hu));
  expect([...b.keys()].sort()).toEqual([...a.keys()].sort());
  const holes = (s = '') => (s.match(/\{\w+\}/g) ?? []).sort();
  for (const [k, v] of a) {
    expect(v.trim() && b.get(k)?.trim(), k).toBeTruthy();
    expect(holes(b.get(k)), k).toEqual(holes(v));
  }
});

it('components contain no hard-coded text', () => {
  const dir = new URL('../src/client/', import.meta.url);
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.tsx'))) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    const text = [...src.matchAll(/(?<=[a-z"}/])>\s*([^<>{}()=;]*\p{L}{2,}[^<>{}()=;]*)<\//gu)].map((m) => m[1]?.trim());
    const attrs = [...src.matchAll(/(?:aria-label|placeholder|title|alt)="([^"]+)"/g)].map((m) => m[1]);
    expect([...text, ...attrs].filter((x) => x !== 'Cold Hands'), f).toEqual([]);
  }
});
