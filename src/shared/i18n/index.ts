import type { Lang } from '../../engine';
import en from './en.json';
import hu from './hu.json';

export type Catalog = typeof en;
// Type check: Hungarian has every English key. test/i18n.test.ts checks both directions and the placeholders.
const huCatalog: Catalog = hu;

export const catalogs: Record<Lang, Catalog> = { en, hu: huCatalog };

export function format(template: string, params: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => (k in params ? String(params[k]) : `{${k}}`));
}

export type UiKey = keyof Catalog['ui'];
export type T = (key: UiKey, params?: Record<string, string | number>) => string;

export const makeT =
  (lang: Lang): T =>
  (key, params) =>
    format(catalogs[lang].ui[key], params);

export const rulesText = (lang: Lang): string[] => catalogs[lang].rules;

export function errorText(lang: Lang, code: string, params: Record<string, string | number> = {}): string {
  const errors = catalogs[lang].errors as Record<string, string>;
  return format(errors[code] ?? (errors.UNKNOWN as string), params);
}
