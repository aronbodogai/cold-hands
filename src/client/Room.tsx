import { useEffect, useState } from 'react';
import { colorOf, LANGS, TURN_MS, type Lang } from '../engine';
import { errorText, makeT, type T } from '../shared/i18n';
import type { RoomView } from '../shared/protocol';
import { api, deviceLang, loadTokens, savedName, saveName, saveTokens, useRoom, type ApiError, type RoomConnection, type RoomTokens } from './lib';
import { ScanTv } from './ScanTv';
import { Clock, Dialog, FinalTable, History, Icon, Left, parity, Qr, roundTitle, RulesDialog, Tile, whyText } from './parts';

type Go = (path: string) => void;

export function RoomPage({ code, go }: { code: string; go: Go }) {
  const [tokens, setTokens] = useState<RoomTokens>(() => loadTokens(code));
  const host = useRoom(code, tokens.host);
  const player = useRoom(code, tokens.player);
  const watcher = useRoom(code, tokens.player ? undefined : tokens.spectator);
  const main = tokens.player ? player : tokens.host ? host : watcher;
  const view = main.view;
  const lang: Lang = view?.lang ?? deviceLang();
  const t = makeT(lang);
  const update = (next: RoomTokens) => {
    saveTokens(code, next);
    setTokens(next);
  };
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  // The device language is the starting point for a new room; the host can change it in the lobby.
  const wanted = deviceLang();
  const fresh = host.view?.phase === 'lobby' && host.view.version === 0 && host.view.lang !== wanted;
  const hostSend = host.send;
  useEffect(() => {
    if (fresh) hostSend({ type: 'lang', lang: wanted });
  }, [fresh, wanted, hostSend]);
  // A seat that was removed or a closed room: forget the dead token and offer to join again.
  useEffect(() => {
    if (!main.gone) return;
    const { player: _p, spectator: _s, ...rest } = loadTokens(code);
    saveTokens(code, tokens.player || tokens.spectator ? rest : {});
  }, [main.gone, code, tokens]);

  if (main.gone)
    return (
      <main className="shell">
        <p role="alert">{errorText(lang, tokens.player && tokens.host && !host.gone ? 'BAD_TOKEN' : 'NO_ROOM')}</p>
        <div className="grow" />
        <button className="primary" onClick={() => go('/')}>{t('home')}</button>
      </main>
    );
  if (!tokens.host && !tokens.player && !tokens.spectator) return <Join code={code} t={t} lang={lang} tokens={tokens} update={update} canWatch />;
  if (!view) return <main className="shell"><p className="muted">{t('connecting')}</p></main>;

  const hostConn = tokens.host && host.view ? host : null;
  const error = main.error ?? host.error;
  return (
    <main className="shell">
      {!main.connected && <p className="banner" role="status">{t('reconnecting')}</p>}
      {view.phase === 'lobby' ? (
        <Lobby view={view} t={t} host={hostConn} tokens={tokens} update={update} main={main} go={go} />
      ) : view.phase === 'over' ? (
        <End view={view} t={t} host={hostConn} token={tokens.host} go={go} />
      ) : (
        <Duel view={view} t={t} conn={main} />
      )}
      {error && <Toast text={errorText(lang, error.code, error.params)} done={main.error ? main.clearError : host.clearError} />}
    </main>
  );
}

function Toast({ text, done }: { text: string; done: () => void }) {
  useEffect(() => {
    const id = setTimeout(done, 4000);
    return () => clearTimeout(id);
  }, [text, done]);
  return <div className="toast" role="alert">{text}</div>;
}

function Join({ code, t, lang, tokens, update, canWatch }: { code: string; t: T; lang: Lang; tokens: RoomTokens; update: (x: RoomTokens) => void; canWatch?: boolean }) {
  const [name, setName] = useState(savedName());
  const [err, setErr] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const join = async () => {
    setBusy(true);
    const r = await api.join(code, name.trim());
    setBusy(false);
    if (!r.ok) return setErr(r);
    saveName(name.trim());
    update({ ...tokens, player: r.token });
  };
  const watch = async () => {
    const r = await api.watch(code, 'spectator');
    if (!r.ok) return setErr(r);
    update({ ...tokens, spectator: r.token });
  };
  const form = (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); void join(); }}>
      <label>
        <span>{t('yourName')}</span>
        <input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} autoComplete="nickname" required />
      </label>
      {err && <p role="alert">{errorText(lang, err.code, err.params)}</p>}
      <button className="primary" type="submit" disabled={!name.trim() || busy}>{t('takeSeat')}</button>
      {canWatch && <button type="button" onClick={() => void watch()}>{t('watch')}</button>}
    </form>
  );
  if (!canWatch) return form;
  return (
    <main className="shell">
      <h1>{t('joinRoom', { code })}</h1>
      {form}
    </main>
  );
}

function Lobby({ view, t, host, tokens, update, main, go }: { view: RoomView; t: T; host: RoomConnection | null; tokens: RoomTokens; update: (x: RoomTokens) => void; main: RoomConnection; go: Go }) {
  const [qr, setQr] = useState(false);
  const [scan, setScan] = useState(false);
  const [rules, setRules] = useState(false);
  const [copied, setCopied] = useState(false);
  const link = `${location.origin}/r/${view.code}`;
  const share = async () => {
    try {
      if (navigator.share) return await navigator.share({ url: link });
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      // Sharing cancelled: the code and QR stay on screen.
    }
  };
  const seated = view.you !== null;
  const full = view.seats.length === 2;
  const leave = () => {
    main.send({ type: 'leave' });
    const { player: _p, ...rest } = tokens;
    update(rest);
    if (!tokens.host) go('/');
  };
  return (
    <>
      <div className="code-block">
        <span className="muted">{t('roomCode')}</span>
        <h1 className="code">{view.code}</h1>
      </div>
      <div className="cols">
        <button onClick={() => void share()}>{copied ? t('copied') : t('sendLink')}</button>
        <button onClick={() => setQr(true)}>{t('qr')}</button>
      </div>
      {host && tokens.host && (
        <button className="with-icon" onClick={() => setScan(true)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h3.5L9 4.5h6L16.5 7H20a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 20 19H4a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 4 7Z" /><circle cx="12" cy="13" r="3.6" /></svg>
          {t('addTv')}
        </button>
      )}
      <section className="stack tight">
        <h2 className="label">{t('players', { n: view.seats.length })}</h2>
        {view.seats.map((s) => (
          <div className="seat" key={s.id}>
            <strong>{s.name}</strong>
            {(!host || s.kind !== 'human' || s.id === view.you?.seatId) && (
              <span className="muted">{s.id === view.you?.seatId ? t('you') : s.kind === 'bot' ? t('bot') : s.kind === 'agent' ? t('agent') : t('joined')}</span>
            )}
            {host && s.id !== view.you?.seatId && <button className="small" onClick={() => host.send({ type: 'kick', seatId: s.id })}>{t('remove')}</button>}
          </div>
        ))}
        {!full && <div className="seat empty">{t('freeSeat')}</div>}
      </section>
      {!seated && !full && tokens.host && <Join code={view.code} t={t} lang={view.lang} tokens={tokens} update={update} />}
      {host && !full && seated && <button onClick={() => host.send({ type: 'addBot' })}>{t('addBot')}</button>}
      <dl className="facts">
        <div>
          <dt id="lang-label">{t('language')}</dt>
          <dd>
            {host ? (
              <select aria-labelledby="lang-label" value={view.lang} onChange={(e) => host.send({ type: 'lang', lang: e.target.value as Lang })}>
                {LANGS.map((l) => <option key={l} value={l}>{LANG_NAMES[l]}</option>)}
              </select>
            ) : LANG_NAMES[view.lang]}
          </dd>
        </div>
        {host && (
          <div>
            <dt id="agents-label">{t('agents')}</dt>
            <dd><input type="checkbox" aria-labelledby="agents-label" checked={view.agentSeatsAllowed} onChange={(e) => host.send({ type: 'agents', allowed: e.target.checked })} /></dd>
          </div>
        )}
        <div><dt>{t('turnTimer')}</dt><dd>{t('seconds', { n: TURN_MS / 1000 })}</dd></div>
        <div><dt>{t('firstToPlay')}</dt><dd>{t('random')}</dd></div>
      </dl>
      <button className="plain" onClick={() => setRules(true)}>{t('howTo')}</button>
      <div className="grow" />
      <p className="muted center">{host ? (full ? t('eachGet') : t('waitOpponent')) : t('waitHost')}</p>
      {host && <button className="primary" disabled={!full} onClick={() => host.send({ type: 'start' })}>{t('start')}</button>}
      {seated && !host && <button onClick={leave}>{t('leave')}</button>}
      <Dialog open={qr} onClose={() => setQr(false)} label={t('qr')}>
        <Qr text={link} label={t('scan')} />
        <p className="center wrap">{link}</p>
        <button className="primary" onClick={() => setQr(false)}>{t('close')}</button>
      </Dialog>
      {scan && tokens.host && <ScanTv code={view.code} token={tokens.host} lang={view.lang} onClose={() => setScan(false)} />}
      <RulesDialog open={rules} onClose={() => setRules(false)} lang={view.lang} />
    </>
  );
}

export const LANG_NAMES: Record<Lang, string> = { en: 'English', hu: 'Magyar' };

/** Seat order on screen: the viewer first, then the opponent. */
export function order(view: RoomView): [string, string] {
  const ids = view.seats.map((x) => x.id);
  if (view.you && ids[1] === view.you.seatId) ids.reverse();
  return [ids[0] ?? '', ids[1] ?? ''];
}

export function roundText(view: RoomView, t: T): { head: string; next: string } {
  const last = view.history.at(-1);
  const name = (id: string | null) => view.seats.find((x) => x.id === id)?.name ?? '';
  const me = view.you?.seatId;
  const head = !last || last.winner === null ? t('drawRound') : last.winner === me ? t('youWinRound') : t('theyWinRound', { name: name(last.winner) });
  const next = view.next === 'end' ? t('nextEnd') : view.next === 'replay' ? t('nextReplay') : view.leader === me ? t('youLead') : t('theyLead', { name: name(view.leader) });
  return { head, next };
}

function Duel({ view, t, conn }: { view: RoomView; t: T; conn: RoomConnection }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);
  const [first, second] = order(view);
  const me = view.you?.seatId ?? null;
  const seat = (id: string) => view.seats.find((x) => x.id === id);
  const myTurn = me !== null && view.turn === me;
  const them = seat(second)?.name ?? '';
  const hand = view.you?.hand ?? [];
  const choice = picked !== null && hand.includes(picked) ? picked : null;
  const theirs = view.table[second];
  const result = view.phase === 'result' ? roundText(view, t) : null;
  const label = (id: string) => (id === me ? t('yourTile') : (seat(id)?.name ?? ''));
  const slot = (id: string) => {
    const p = view.table[id];
    return (
      <div className="slot">
        <span className="muted">{label(id)}</span>
        {p ? <Tile color={p.color} n={p.n} t={t} /> : <div className="tile open">{view.turn === id ? (id === me ? t('yourTurn') : t('choosing')) : t('notYet')}</div>}
      </div>
    );
  };
  const prompt = myTurn
    ? view.phase === 'lead'
      ? t('promptLead')
      : t(theirs?.color === 'black' ? 'promptAnswerEven' : 'promptAnswerOdd', { name: them })
    : t('waitingFor', { name: seat(view.turn ?? '')?.name ?? '' });
  const score = (id: string) => (
    <div className="score">
      <span>{id === me ? t('you') : seat(id)?.name}</span>
      <strong>{seat(id)?.score}</strong>
    </div>
  );
  return (
    <>
      <header className="scores">
        {score(first)}
        <div className="middle">
          <h1>{roundTitle(view, t)}</h1>
          <Clock view={view} offset={conn.offset} t={t} />
        </div>
        {score(second)}
      </header>
      <div className="table">
        {slot(first)}
        {slot(second)}
      </div>
      {result ? (
        <div className="result" role="status">
          <h2>{result.head}</h2>
          <p>{result.next}</p>
          {me && view.table[me]?.auto && <p>{t('autoYou')}</p>}
          {Object.entries(view.table).filter(([id, p]) => id !== me && p.auto).map(([id]) => <p key={id}>{t('autoThey', { name: seat(id)?.name ?? '' })}</p>)}
          {me && <p>{t('onlyYou')}</p>}
        </div>
      ) : (
        <>
          <p className="prompt" role="status">{prompt}</p>
          {!myTurn && theirs?.auto && <p className="muted center">{t('autoThey', { name: them })}</p>}
          {me && view.table[me]?.auto && <p className="muted center">{t('autoYou')}</p>}
        </>
      )}
      {me && !result && (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); if (choice !== null && myTurn) { conn.send({ type: 'play', n: choice }); setPicked(null); } }}>
          <div className="hand" role="group" aria-label={t('yourHand')}>
            {hand.map((n) => (
              <button key={n} type="button" className={`hand-tile ${colorOf(n)}`} aria-pressed={choice === n} disabled={!myTurn} onClick={() => setPicked(n)} aria-label={t('tileLabel', { n, parity: parity(t, colorOf(n)) })}>
                <span>{n}</span>
                <Icon color={colorOf(n)} />
              </button>
            ))}
          </div>
          {myTurn && <button className="primary" type="submit" disabled={choice === null}>{choice === null ? t('pickFirst') : t('playTile', { n: choice })}</button>}
        </form>
      )}
      <div className="grow" />
      {!me && <p className="muted center">{t('watching')}</p>}
      <footer className="past">
        <History view={view} first={first} second={second} t={t} />
        <div className="opponent-left">
          {(me ? [second] : [first, second]).map((id) => (
            <div key={id}>
              <span className="muted">{t('hasLeft', { name: seat(id)?.name ?? '' })}</span>
              <Left black={seat(id)?.black ?? 0} white={seat(id)?.white ?? 0} t={t} />
            </div>
          ))}
        </div>
      </footer>
      {me && <button className="plain" onClick={() => setAsking(true)}>{t('leave')}</button>}
      <Dialog open={asking} onClose={() => setAsking(false)} label={t('leave')}>
        <p>{t('leaveAsk')}</p>
        <button className="primary" onClick={() => setAsking(false)}>{t('stay')}</button>
        <button onClick={() => { setAsking(false); conn.send({ type: 'leave' }); }}>{t('leave')}</button>
      </Dialog>
    </>
  );
}

export function finalHead(view: RoomView, t: T): string {
  const w = view.result?.winner ?? null;
  if (w === null) return t('matchDraw');
  return w === view.you?.seatId ? t('youWon') : t('youLost', { name: view.seats.find((x) => x.id === w)?.name ?? '' });
}

function End({ view, t, host, token, go }: { view: RoomView; t: T; host: RoomConnection | null; token: string | undefined; go: Go }) {
  const [first, second] = order(view);
  const score = (id: string) => view.seats.find((x) => x.id === id)?.score ?? 0;
  const download = async () => {
    if (!token) return;
    const r = await api.exportGame(view.code, token);
    if (!r.ok) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(r.data, null, 2)], { type: 'application/json' }));
    a.download = `cold-hands-${view.code}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <>
      <div className="outcome">
        <h1>{finalHead(view, t)}</h1>
        <div className="final-score">{`${score(first)}–${score(second)}`}</div>
        <p className="muted">{whyText(view, t)}</p>
      </div>
      <FinalTable view={view} first={first} second={second} t={t} />
      <div className="grow" />
      {host ? <button className="primary" onClick={() => host.send({ type: 'rematch' })}>{t('rematch')}</button> : <p className="muted center">{t('rematchWait')}</p>}
      {host && <button onClick={() => void download()}>{t('download')}</button>}
      <button onClick={() => go('/')}>{t('home')}</button>
    </>
  );
}
