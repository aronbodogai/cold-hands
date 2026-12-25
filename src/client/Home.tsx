import { useEffect, useState } from 'react';
import type { Lang } from '../engine';
import { errorText, makeT } from '../shared/i18n';
import { ROOM_CODE } from '../shared/protocol';
import { api, deviceLang, lastHosted, loadTokens, saveHosted, saveLang, saveTokens, type ApiError } from './lib';
import { HowTo, Langs } from './parts';

export function CodeForm({ lang, label, open }: { lang: Lang; label: string; open: (code: string) => void }) {
  const [code, setCode] = useState('');
  const [bad, setBad] = useState(false);
  const t = makeT(lang);
  return (
    <form className="join" onSubmit={(e) => { e.preventDefault(); if (ROOM_CODE.test(code)) open(code); else setBad(true); }}>
      <label className="field" htmlFor="code"><b>{label}</b>
        <input id="code" value={code} maxLength={4} placeholder={t('codeExample')} autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={(e) => { setBad(false); setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, '')); }} />
      </label>
      <button type="submit">{t('join')}</button>
      {bad && <p role="alert">{errorText(lang, 'NO_ROOM')}</p>}
    </form>
  );
}

export function Home({ go, tv }: { go: (p: string) => void; tv?: string }) {
  const [lang, setLang] = useState<Lang>(deviceLang());
  const [err, setErr] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const t = makeT(lang);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const create = async () => {
    setBusy(true);
    const r = await api.create(lang);
    setBusy(false);
    if (!r.ok) return setErr(r);
    saveTokens(r.code, { host: r.hostToken });
    saveHosted(r.code);
    if (tv) await api.pair(tv, r.hostToken);
    go(`/r/${r.code}`);
  };
  return (
    <main className="wrap home front">
      <Langs lang={lang} set={(l) => { saveLang(l); setLang(l); }} />
      <div className="push" />
      <h1 className="title">Cold Hands</h1>
      <p className="pitch">{t('pitch')}</p>
      {tv && <p className="asked" role="status">{t('tvPending')}</p>}
      {err && <p className="err" role="alert">{errorText(lang, err.code, err.params)}</p>}
      <button className="primary" disabled={busy} onClick={() => void create()}>{t('create')}</button>
      <button onClick={() => go('/quick')}>{t('quick')}</button>
      <CodeForm lang={lang} label={t('joinGame')} open={(c) => go(`/r/${c}`)} />
      <button onClick={() => go('/solo')}>{t('solo')}</button>
      <button className="plain" onClick={() => go('/tv')}>{t('useAsTv')}</button>
      <HowTo lang={lang} />
    </main>
  );
}

/** The phone's own camera app opened the TV's link: send the TV to this phone's game, or to the next one it creates. */
export function PairPage({ id, go }: { id: string; go: (p: string) => void }) {
  const [state, setState] = useState<'busy' | 'noRoom' | 'TV_GONE' | 'TOO_MANY_VIEWERS'>('busy');
  const lang = deviceLang();
  const t = makeT(lang);
  useEffect(() => {
    const code = lastHosted();
    const token = code ? loadTokens(code).host : undefined;
    if (!token) return setState('noRoom');
    void api.pair(id, token).then((r) => {
      if (r.ok) go(`/r/${code}`);
      else setState(r.code === 'TV_GONE' || r.code === 'TOO_MANY_VIEWERS' ? r.code : 'noRoom');
    });
  }, [id, go]);
  if (state === 'noRoom') return <Home go={go} tv={id} />;
  return (
    <main className="wrap report">
      {state === 'busy' ? <p className="center dim">{t('connecting')}</p> : <p className="center" role="alert">{errorText(lang, state)}</p>}
      {state !== 'busy' && <button className="primary" onClick={() => go('/')}>{t('goHome')}</button>}
    </main>
  );
}
