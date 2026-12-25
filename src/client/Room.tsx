import { useEffect, useRef, useState } from 'react';
import { ROUND_MINUTES, SEATS_MAX, SEATS_MIN, NAME_MAX, zombiesFor, type Look } from '../engine';
import { errorText, makeT, type T } from '../shared/i18n';
import { QUICK_SEATS, tvIdFrom, type RoomView } from '../shared/protocol';
import { Board } from './Board';
import { loadFigure } from './figure/host';
import { Game } from './Game';
import { clock, useNow } from './hooks';
import { Icon } from './icons';
import { api, deviceLang, loadTokens, savedLook, savedName, saveLook, saveName, saveTokens, useRoom, type ApiError, type RoomConnection, type RoomTokens } from './lib';
import { Camera, Dialog, HowTo, Langs, Looks, Qr } from './parts';

export const portrait = (l: Look): string => `/figure/${l}/portrait.jpg`;

/** Everything a phone sees in one room: joining, the lobby and the game. */
export function RoomPage({ code, contact, go }: { code: string; contact: string | null; go: (p: string) => void }) {
  const [tokens, setTokens] = useState<RoomTokens>(() => loadTokens(code));
  const [lost, setLost] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const keep = (x: RoomTokens) => {
    saveTokens(code, x);
    setTokens(x);
  };
  const me = useRoom(code, tokens.player ?? tokens.spectator);
  const host = useRoom(code, tokens.host);
  const view = me.view;
  const lang = view?.lang ?? host.view?.lang ?? deviceLang();
  const t = makeT(lang);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => {
    if (!me.gone && !host.gone) return;
    // Removed from the seat, or the room is gone: only what still works stays.
    const { host: h } = tokens;
    keep(!host.gone && h ? { host: h } : {});
    setLost(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.gone, host.gone]);
  // The phone's own camera app opened someone's contact code.
  const used = useRef(false);
  useEffect(() => {
    if (!contact || used.current || !view?.you) return;
    used.current = true;
    if (view.phase === 'round') me.send({ type: 'scan', code: contact });
    history.replaceState(null, '', `/r/${code}`);
  }, [contact, view, me, code]);

  if (!tokens.player && !tokens.spectator) return <Join code={code} t={t} lost={lost} done={(x) => { setLost(false); keep({ ...tokens, ...x }); }} go={go} />;
  if (!view) return <main className="wrap report"><p className="dim center" role="status">{t('connecting')}</p></main>;

  const error = me.error ?? host.error;
  const notice = !me.connected ? <p className="err toast" role="status">{t('reconnecting')}</p> : error ? (
    <p className="err toast" role="alert" onClick={() => { me.clearError(); host.clearError(); }}>{errorText(lang, error.code, error.params)}</p>
  ) : null;
  const leave = () => {
    if (view.you && view.phase !== 'over') me.send({ type: 'leave' });
    saveTokens(code, tokens.host ? { host: tokens.host } : {});
    go('/');
  };
  const isHost = tokens.host !== undefined;
  let page;
  if (view.phase === 'lobby') page = <Lobby view={view} t={t} host={isHost ? host : null} hostToken={tokens.host} me={me} leave={leave} />;
  else if (view.you && !view.you.out) {
    const look = view.seats.find((s) => s.id === view.you?.seatId)?.look ?? 'f';
    page = (
      <Game
        look={look}
        onQuit={() => (view.phase === 'over' ? leave() : setLeaving(true))}
        conn={{
          view,
          host: isHost,
          room: view.quick ? { code } : { code, scan: (c) => me.send({ type: 'scan', code: c }) },
          ...(view.quick ? { another: () => { leave(); go('/quick'); } } : {}),
          send: (m) => {
            const { t: type, ...rest } = m;
            const msg = { type, ...rest } as Parameters<typeof me.send>[0];
            if (type === 'endRound' || type === 'rematch' || type === 'kick') host.send(msg);
            else me.send(msg);
          },
        }}
      />
    );
  } else page = <Board view={view} t={t} note={t(view.you?.out ? 'left' : 'watching')} {...(isHost ? { again: () => host.send({ type: 'rematch' }) } : {})} home={leave} />;
  return (
    <>
      {page}
      <Dialog open={leaving} onClose={() => setLeaving(false)} label={t('leave')}>
        <h2>{t('leave')}</h2>
        <p>{t('leaveSure')}</p>
        <button className="primary" onClick={() => setLeaving(false)}>{t('stay')}</button>
        <button onClick={leave}>{t('leave')}</button>
      </Dialog>
      <Clears on={error} clear={() => { me.clearError(); host.clearError(); }} />
      {notice}
    </>
  );
}

/** Messages go away by themselves. */
function Clears({ on, clear }: { on: unknown; clear: () => void }) {
  useEffect(() => {
    if (!on) return;
    const id = setTimeout(clear, 5000);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);
  return null;
}

/** Play with whoever is looking for a game now. */
export function QuickPage({ go }: { go: (p: string) => void }) {
  return <Join code={null} t={makeT(deviceLang())} lost={false} done={() => undefined} go={go} />;
}

function Join({ code, t, lost, done, go }: { code: string | null; t: T; lost: boolean; done: (x: RoomTokens) => void; go: (p: string) => void }) {
  const [name, setName] = useState(savedName());
  const [look, setLook] = useState<Look>(savedLook());
  const [err, setErr] = useState<ApiError | null>(lost ? { ok: false, code: 'BAD_TOKEN' } : null);
  const [busy, setBusy] = useState(false);
  const run = async (as: 'player' | 'spectator') => {
    setBusy(true);
    saveName(name.trim());
    saveLook(look);
    if (code === null) {
      const q = await api.quick(name.trim(), look, deviceLang());
      setBusy(false);
      if (!q.ok) return setErr(q);
      saveTokens(q.code, { player: q.token });
      return go(`/r/${q.code}`);
    }
    const r = as === 'player' ? await api.join(code, name.trim(), look) : await api.watch(code, 'spectator');
    setBusy(false);
    if (r.ok) done({ [as]: r.token });
    else setErr(r);
  };
  return (
    <main className="wrap">
      <h1>{code === null ? t('quick') : t('joinRoom', { code })}</h1>
      {code === null && <p className="dim">{t('quickNote')}</p>}
      <form style={{ display: 'contents' }} onSubmit={(e) => { e.preventDefault(); if (name.trim()) void run('player'); else setErr({ ok: false, code: 'BAD_NAME', params: { max: NAME_MAX } }); }}>
        <label className="field" htmlFor="name"><b>{t('yourName')}</b>
          <input id="name" value={name} maxLength={NAME_MAX} autoComplete="off" onChange={(e) => setName(e.target.value)} />
        </label>
        <Looks t={t} look={look} set={setLook} portrait={portrait} />
        <p className="asked small">{t('keepSecret')}</p>
        {err && <p className="err" role="alert">{errorText(deviceLang(), err.code, err.params)}</p>}
        <button className="primary" type="submit" disabled={busy}>{t(code === null ? busy ? 'finding' : 'find' : 'join')}</button>
      </form>
      <div className={code === null ? '' : 'two'}>
        {code !== null && <button className="plain" disabled={busy} onClick={() => void run('spectator')}>{t('watch')}</button>}
        <button className="plain wide" onClick={() => go('/')}>{t('goHome')}</button>
      </div>
    </main>
  );
}

function Lobby({ view: v, t, host, hostToken, me, leave }: { view: RoomView; t: T; host: RoomConnection | null; hostToken: string | undefined; me: RoomConnection; leave: () => void }) {
  const [tv, setTv] = useState(false);
  const n = v.seats.length;
  const mine = v.seats.find((s) => s.id === v.you?.seatId);
  const z = zombiesFor(n);
  // Loaded while people gather, so the first secret opens at once.
  useEffect(() => {
    if (mine) void loadFigure(mine.look);
  }, [mine?.look]);
  return (
    <main className="wrap">
      {host && <Langs lang={v.lang} set={(lang) => host.send({ type: 'lang', lang })} />}
      {v.quick && <QuickClock t={t} at={v.quick.startsAt} />}
      <div className="lobby-code">
        <Qr text={`${location.origin}/r/${v.code}`} label={t('scanToJoin')} />
        <div><p className="dim">{t('roomCode')}</p><p className="code">{v.code}</p><p className="dim small">{t('scanToJoin')}</p></div>
      </div>
      <header><h1>{t('playersOf', { n })}</h1><p className="dim">{t('upTo', { n: SEATS_MAX })}</p></header>
      <ul className="list seats">
        {v.seats.map((s) => (
          <li key={s.id}>
            <img src={portrait(s.look)} alt="" />
            <span>{s.name}<small>{s.id === mine?.id ? t('you') : s.kind === 'bot' ? t('bot') : s.kind === 'agent' ? t('agent') : ''}</small></span>
            {host && s.id !== mine?.id && <button aria-label={t('removeWho', { who: s.name })} onClick={() => host.send({ type: 'kick', seatId: s.id })}>{t('remove')}</button>}
          </li>
        ))}
      </ul>
      {host ? (
        <>
          <div className="two">
            <button disabled={n >= SEATS_MAX} onClick={() => host.send({ type: 'addBot' })}>{t('addBot')}</button>
            <button onClick={() => setTv(true)}><Icon name="tv" />{t('addTv')}</button>
          </div>
          <fieldset>
            <legend>{t('roundLength')}</legend>
            <div className="seg">{ROUND_MINUTES.map((m) => <button key={m} aria-pressed={m === v.minutes} onClick={() => host.send({ type: 'minutes', minutes: m })}>{t('min', { n: m })}</button>)}</div>
          </fieldset>
          <label className="check"><input type="checkbox" id="agents" checked={v.agentSeatsAllowed} onChange={(e) => host.send({ type: 'agents', allowed: e.target.checked })} />{t('agents')}</label>
          <p className="dim center">{n < SEATS_MIN ? t(SEATS_MIN - n === 1 ? 'needMore1' : 'needMore', { n: SEATS_MIN - n }) : t(z === 1 ? 'startZombies1' : 'startZombies', { n, z })}</p>
          <button className="primary" disabled={n < SEATS_MIN} onClick={() => host.send({ type: 'start' })}>{t('start')}</button>
          <Dialog open={tv} onClose={() => setTv(false)} label={t('addTv')}>{tv && <ScanTv code={v.code} token={hostToken ?? ''} view={v} t={t} close={() => setTv(false)} />}</Dialog>
        </>
      ) : (
        !v.quick && <p className="dim center" role="status">{t('waitHost')}</p>
      )}
      {mine && <Looks t={t} look={mine.look} set={(look) => { saveLook(look); me.send({ type: 'look', look }); }} portrait={portrait} />}
      <HowTo lang={v.lang} />
      <button className="plain" onClick={leave}>{t('leave')}</button>
    </main>
  );
}

function QuickClock({ t, at }: { t: T; at: number | null }) {
  const now = useNow();
  return (
    <section className="center">
      <p className="dim">{t('startsIn')}</p>
      <div className="num" role="timer">{at === null ? '' : clock(at - now)}</div>
      <p className="dim">{t('quickBots', { n: QUICK_SEATS })}</p>
    </section>
  );
}

function ScanTv({ code, token, view, t, close }: { code: string; token: string; view: RoomView; t: T; close: () => void }) {
  const [done, setDone] = useState(false);
  return (
    <>
      <h2>{t('addTv')}</h2>
      {done ? <p role="status">{t('tvAdded')}</p> : (
        <>
          <p>{t('tvOpenHint', { url: `${location.host}/tv` })}</p>
          <p className="dim">{t('scanTv')}</p>
          <Camera lang={view.lang} off={`${t('cameraOffTv')} ${code}`} onText={async (x) => {
            const id = tvIdFrom(x);
            if (!id) return 'NOT_A_CODE';
            const r = await api.pair(id, token);
            if (!r.ok) return r.code;
            setDone(true);
            return null;
          }} />
        </>
      )}
      <button className={done ? 'primary' : ''} onClick={close}>{t('close')}</button>
    </>
  );
}
