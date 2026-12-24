import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { LANGS, type Lang } from '../engine';
import { errorText, makeT } from '../shared/i18n';
import { ROOM_CODE, WS_PROTOCOL } from '../shared/protocol';
import { api, deviceLang, lastHosted, loadTokens, saveHosted, saveLang, saveTokens, useRoom, type ApiError } from './lib';
import { Clock, FinalTable, History, Left, Qr, roundTitle, RulesDialog, Tile, whyText } from './parts';
import { finalHead, LANG_NAMES, order, RoomPage, roundText } from './Room';
import './styles.css';

function App() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const on = () => setPath(location.pathname);
    addEventListener('popstate', on);
    return () => removeEventListener('popstate', on);
  }, []);
  const go = useCallback((p: string) => {
    history.pushState(null, '', p);
    setPath(p);
    scrollTo(0, 0);
  }, []);
  const m = path.toUpperCase().match(/^\/(R|TV)\/([A-HJ-NP-Z]{4})\/?$/);
  if (m?.[1] === 'R' && m[2]) return <RoomPage key={m[2]} code={m[2]} go={go} />;
  if (m?.[1] === 'TV' && m[2]) return <Tv key={m[2]} code={m[2]} go={go} />;
  if (/^\/tv\/?$/i.test(path)) return <TvWait go={go} />;
  const pair = path.match(/^\/pair\/([0-9a-f]{32})\/?$/);
  if (pair?.[1]) return <PairPage key={pair[1]} id={pair[1]} go={go} />;
  return <Home go={go} />;
}

function Home({ go, tv }: { go: (p: string) => void; tv?: string }) {
  const [lang, setLang] = useState<Lang>(deviceLang());
  const [code, setCode] = useState('');
  const [err, setErr] = useState<ApiError | null>(null);
  const [rules, setRules] = useState(false);
  const [busy, setBusy] = useState(false);
  const t = makeT(lang);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const create = async () => {
    setBusy(true);
    const r = await api.create();
    setBusy(false);
    if (!r.ok) return setErr(r);
    saveTokens(r.code, { host: r.hostToken });
    saveHosted(r.code);
    if (tv) await api.pair(tv, r.hostToken);
    go(`/r/${r.code}`);
  };
  return (
    <main className="shell home">
      <nav className="langs" aria-label={t('language')}>
        {LANGS.map((l) => (
          <button key={l} lang={l} className="plain" aria-pressed={l === lang} onClick={() => { saveLang(l); setLang(l); }}>{LANG_NAMES[l]}</button>
        ))}
      </nav>
      <div className="hero" aria-hidden="true">
        <Tile color="black" t={t} />
        <Tile color="white" t={t} />
      </div>
      <h1 className="title">Cold Hands</h1>
      <p className="pitch">{t('pitch')}</p>
      <div className="grow" />
      {tv && <p className="banner" role="status">{t('tvPending')}</p>}
      {err && <p role="alert">{errorText(lang, err.code, err.params)}</p>}
      <button className="primary" disabled={busy} onClick={() => void create()}>{t('newDuel')}</button>
      <form className="join" onSubmit={(e) => { e.preventDefault(); if (ROOM_CODE.test(code)) go(`/r/${code}`); else setErr({ ok: false, code: 'NO_ROOM' }); }}>
        <label>
          <span>{t('roomCode')}</span>
          <input value={code} maxLength={4} placeholder={t('codeExample')} autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} />
        </label>
        <button type="submit">{t('enter')}</button>
      </form>
      <div className="cols">
        <button className="plain" onClick={() => setRules(true)}>{t('howTo')}</button>
        <button className="plain" onClick={() => go('/tv')}>{t('useAsTv')}</button>
      </div>
      <RulesDialog open={rules} onClose={() => setRules(false)} lang={lang} />
    </main>
  );
}

/** The phone's own camera app opened the TV's link: send the TV to this phone's room, or to the next one it creates. */
function PairPage({ id, go }: { id: string; go: (p: string) => void }) {
  const [state, setState] = useState<'busy' | 'noRoom' | 'gone' | 'full'>('busy');
  const lang = deviceLang();
  const t = makeT(lang);
  useEffect(() => {
    const code = lastHosted();
    const token = code ? loadTokens(code).host : undefined;
    if (!token) return setState('noRoom');
    void api.pair(id, token).then((r) => {
      if (r.ok) go(`/r/${code}`);
      else setState(r.code === 'TV_GONE' ? 'gone' : r.code === 'TOO_MANY_VIEWERS' ? 'full' : 'noRoom');
    });
  }, [id, go]);
  if (state === 'noRoom') return <Home go={go} tv={id} />;
  return (
    <main className="shell">
      {state === 'busy' ? <p className="muted">{t('connecting')}</p> : <p role="alert">{errorText(lang, state === 'gone' ? 'TV_GONE' : 'TOO_MANY_VIEWERS')}</p>}
      <div className="grow" />
      {state !== 'busy' && <button className="primary" onClick={() => go('/')}>{t('home')}</button>}
    </main>
  );
}

/** An unconnected TV: a QR code for the host's phone, and the room code as a fallback. */
function TvWait({ go }: { go: (p: string) => void }) {
  const [id, setId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const lang = deviceLang();
  const t = makeT(lang);
  useEffect(() => {
    document.body.classList.add('tv');
    document.documentElement.lang = lang;
    return () => document.body.classList.remove('tv');
  }, [lang]);
  useEffect(() => {
    let stop = false;
    let ws: WebSocket | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let mine: { id: string; secret: string } | null = null;
    let fails = 0;
    const retry = () => {
      if (stop) return;
      fails += 1;
      // The waiting place may have expired: after a few failures ask for a new one.
      if (fails > 3) mine = null;
      timer = setTimeout(() => void run(), Math.min(1000 * 2 ** fails, 30_000));
    };
    const run = async () => {
      if (!mine) {
        const r = await api.tv();
        if (stop) return;
        if (!r.ok) {
          setErr(r.code);
          return retry();
        }
        mine = r;
        setErr(null);
        setId(r.id);
      }
      ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/tv/${mine.id}/ws`, [WS_PROTOCOL, mine.secret]);
      ws.onopen = () => (fails = 0);
      ws.onmessage = (ev) => {
        const room = JSON.parse(String(ev.data)) as { code: string; token: string };
        stop = true;
        saveTokens(room.code, { ...loadTokens(room.code), tv: room.token });
        go(`/tv/${room.code}`);
      };
      ws.onclose = (ev) => {
        if (ev.reason === 'expired') mine = null;
        retry();
      };
    };
    void run();
    return () => {
      stop = true;
      clearTimeout(timer);
      ws?.close();
    };
  }, [go]);
  return (
    <main className="tv-lobby">
      {id ? <Qr text={`${location.origin}/pair/${id}`} label={t('tvScan')} /> : <p>{err ? errorText(lang, err) : t('connecting')}</p>}
      <div className="stack">
        <h1 className="title">Cold Hands</h1>
        <p><strong>{t('tvScan')}</strong></p>
        <p className="muted">{t('tvScanHow')}</p>
        <form className="join" onSubmit={(e) => { e.preventDefault(); if (ROOM_CODE.test(code)) go(`/tv/${code}`); }}>
          <label>
            <span>{t('orCode')}</span>
            <input value={code} maxLength={4} placeholder={t('codeExample')} autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} />
          </label>
          <button type="submit">{t('enter')}</button>
        </form>
      </div>
    </main>
  );
}

/** The public board: only the TV projection, so no hidden number can appear here. */
function Tv({ code, go }: { code: string; go: (p: string) => void }) {
  const [token, setToken] = useState(() => loadTokens(code).tv);
  const [err, setErr] = useState<string | null>(null);
  const conn = useRoom(code, token);
  const view = conn.view;
  const lang = view?.lang ?? deviceLang();
  const t = makeT(lang);
  useEffect(() => {
    document.body.classList.add('tv');
    return () => document.body.classList.remove('tv');
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => {
    if (token) return;
    void api.watch(code, 'tv').then((r) => {
      if (!r.ok) return setErr(r.code);
      saveTokens(code, { ...loadTokens(code), tv: r.token });
      setToken(r.token);
    });
  }, [code, token]);
  // An old token for a reused code: drop it and ask for a new one once.
  useEffect(() => {
    if (!conn.gone) return;
    const { tv: _t, ...rest } = loadTokens(code);
    saveTokens(code, rest);
    setErr('NO_ROOM');
  }, [conn.gone, code]);

  if (err) return <main className="tv-wait"><div className="stack"><p role="alert">{errorText(lang, err)}</p><button className="primary" onClick={() => go('/tv')}>{t('backToTv')}</button></div></main>;
  if (!view) return <main className="tv-wait"><p>{t('connecting')}</p></main>;
  const [a, b] = order(view);
  const seat = (id: string) => view.seats.find((x) => x.id === id);

  if (view.phase === 'lobby') {
    const link = `${location.origin}/r/${code}`;
    return (
      <main className="tv-lobby">
        <Qr text={link} label={t('scan')} />
        <div className="stack">
          <h1 className="title">Cold Hands</h1>
          <p>{t('scan')}</p>
          <div className="code">{code}</div>
          {[0, 1].map((i) => <div key={i} className={`seat ${view.seats[i] ? '' : 'empty'}`}>{view.seats[i]?.name ?? t('freeSeat')}</div>)}
        </div>
      </main>
    );
  }
  if (view.phase === 'over')
    return (
      <main className="tv-end">
        <div className="outcome">
          <h1>{finalHead(view, t)}</h1>
          <div className="final-score">{`${seat(a)?.score}–${seat(b)?.score}`}</div>
          <p>{whyText(view, t)}</p>
        </div>
        <FinalTable view={view} first={a} second={b} t={t} />
      </main>
    );
  const side = (id: string) => {
    const p = view.table[id];
    const s = seat(id);
    return (
      <section className="tv-side" aria-label={s?.name}>
        <div className="tv-name"><span>{s?.name}</span><strong>{s?.score}</strong></div>
        {p ? <Tile color={p.color} n={p.n} t={t} /> : <div className="tile open">{view.turn === id ? t('choosing') : t('notYet')}</div>}
        <span className="tv-left"><Left black={s?.black ?? 0} white={s?.white ?? 0} t={t} /><span className="muted">{t('left')}</span></span>
      </section>
    );
  };
  const r = view.phase === 'result' ? roundText(view, t) : null;
  return (
    <main className="tv-board">
      {side(a)}
      <section className="tv-mid">
        <h1>{roundTitle(view, t)}</h1>
        <Clock view={view} offset={conn.offset} t={t} />
        <div className="tv-say" role="status">
          <strong>{r ? r.head : t('turnOf', { name: seat(view.turn ?? '')?.name ?? '' })}</strong>
          {r && <span className="muted">{r.next}</span>}
        </div>
        <History view={view} first={a} second={b} t={t} />
      </section>
      {side(b)}
    </main>
  );
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
