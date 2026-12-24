import { useEffect, useState } from 'react';
import { errorText, makeT } from '../shared/i18n';
import { WS_PROTOCOL } from '../shared/protocol';
import { Board } from './Board';
import { api, deviceLang, loadTokens, saveTokens, useRoom } from './lib';
import { CodeForm } from './Home';
import { Qr } from './parts';

function useTvBody(lang: string) {
  useEffect(() => {
    document.body.classList.add('tv');
    document.documentElement.lang = lang;
    return () => document.body.classList.remove('tv');
  }, [lang]);
}

/** An unconnected TV: a QR code for the host's phone, and the game code as a fallback. */
export function TvWait({ go }: { go: (p: string) => void }) {
  const [id, setId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const lang = deviceLang();
  const t = makeT(lang);
  useTvBody(lang);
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
    <main className="wrap tv-pair">
      {id ? <Qr text={`${location.origin}/pair/${id}`} label={t('tvScan')} /> : <p>{err ? errorText(lang, err) : t('connecting')}</p>}
      <div className="stack">
        <h1 className="title">Cold Hands</h1>
        <p><b>{t('tvScan')}</b></p>
        <p className="dim">{t('tvScanHow')}</p>
        <CodeForm lang={lang} label={t('orCode')} open={(c) => go(`/tv/${c}`)} />
      </div>
    </main>
  );
}

/** The public board: only the TV projection, so no secret can appear here. */
export function Tv({ code, go }: { code: string; go: (p: string) => void }) {
  const [token, setToken] = useState(() => loadTokens(code).tv);
  const [err, setErr] = useState<string | null>(null);
  const conn = useRoom(code, token);
  const lang = conn.view?.lang ?? deviceLang();
  const t = makeT(lang);
  useTvBody(lang);
  useEffect(() => {
    if (token) return;
    void api.watch(code, 'tv').then((r) => {
      if (!r.ok) return setErr(r.code);
      saveTokens(code, { ...loadTokens(code), tv: r.token });
      setToken(r.token);
    });
  }, [code, token]);
  useEffect(() => {
    if (!conn.gone) return;
    const { tv: _t, ...rest } = loadTokens(code);
    saveTokens(code, rest);
    setErr('NO_ROOM');
  }, [conn.gone, code]);
  if (err)
    return (
      <main className="wrap report">
        <p className="center" role="alert">{errorText(lang, err)}</p>
        <button className="primary" onClick={() => go('/tv')}>{t('back')}</button>
      </main>
    );
  if (!conn.view) return <main className="wrap report"><p className="center dim">{t('connecting')}</p></main>;
  return (
    <>
      <Board view={conn.view} t={t} />
      {!conn.connected && <p className="err toast" role="status">{t('reconnecting')}</p>}
    </>
  );
}
