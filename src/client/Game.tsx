import { useEffect, useMemo, useRef, useState } from 'react';
import { ROUNDS, type GameView, type Look, type Outcome, type You } from '../engine';
import { makeT, type T } from '../shared/i18n';
import type { Connection } from './connection';
import { clock, useFigure, useNow } from './hooks';
import { Icon } from './icons';
import { Finale, Secret, type Reveal } from './Secret';

type Card = { id: number; k: 'start' } | { id: number; k: 'role' } | { id: number; k: 'antidote'; n: number } | { id: number; k: 'touch'; what: Outcome; who: string | null };
type NewCard = Card extends infer C ? (C extends Card ? Omit<C, 'id'> : never) : never;

const nameOf = (v: GameView, id: string | null): string => v.seats.find((s) => s.id === id)?.name ?? '';

function cureText(t: T, you: You, now: number): string {
  if (you.original || you.cureUntil === null || you.cureUntil <= now) return '';
  return you.syringe ? t('sCureB', { time: clock(you.cureUntil - now) }) : t('noDose');
}
function roleReveal(t: T, you: You, now: number, first: boolean): Reveal {
  if (!you.zombie) return { act: 'human', zombie: false, head: t('sHuman'), body: t('sHumanB', { n: you.points }) };
  const cure = cureText(t, you, now);
  return { act: first && !you.original ? 'turn' : 'zombie', zombie: true, head: t('sZombie'), body: you.original ? t('sOrigB') : you.last?.what === 'missed' && cure ? `${t('oMissedB')} ${cure}` : cure || t('sTurnedB') };
}
function cardReveal(t: T, v: GameView, you: You, c: Card, now: number): Reveal {
  if (c.k === 'touch') {
    const who = nameOf(v, c.who);
    if (c.what === 'point') return { act: 'human', zombie: false, head: t('oPoint', { who }), body: t('oPointB') };
    if (c.what === 'infected') return { act: 'zombie', zombie: true, head: t('oInfected', { who }), body: t('oInfectedB') };
    if (c.what === 'gotInfected') return { act: 'turn', zombie: true, head: t('oGot', { who }), body: cureText(t, you, now) || t('sTurnedB') };
    return { act: 'zombie', zombie: true, head: t('oNothing', { who }), body: t('oNothingB') };
  }
  if (c.k === 'antidote') {
    if (you.last?.what === 'cured' && you.last.n > c.n) return { act: 'cure', zombie: false, head: t('oCured'), body: t('oCuredB') };
    return { act: you.zombie ? 'zombie' : 'human', zombie: you.zombie, head: t('oNoEffect'), body: t(you.zombie ? 'oNoEffectZ' : you.syringe ? 'oNoEffectB' : 'oNoEffectUsed') };
  }
  return roleReveal(t, you, now, false);
}

export function Game({ conn, look, onQuit }: { conn: Connection; look: Look; onQuit: () => void }) {
  const { view: v, send } = conn;
  const you = v.you as You;
  const t = makeT(v.lang);
  const now = useNow();
  const figure = useFigure(look);
  const [cards, setCards] = useState<Card[]>(() => (v.phase === 'round' && v.round === 1 && !you.last ? [{ id: 0, k: 'start' }] : []));
  const [ending, setEnding] = useState(false);
  const [finale, setFinale] = useState(true);
  const seen = useRef(you.last?.n ?? 0);
  const nextId = useRef(1);
  const knowsZombie = useRef(you.zombie);
  const push = (c: NewCard) => setCards((x) => [...x, { ...c, id: nextId.current++ } as Card]);

  // Every contact brings up the same covered card, whatever happened.
  useEffect(() => {
    const l = you.last;
    if (!l || l.n <= seen.current) return;
    seen.current = l.n;
    if (l.what !== 'missed' && l.what !== 'cured') push({ k: 'touch', what: l.what, who: l.who });
  });
  // The end of a round replaces anything still open: everyone gets the same warning together.
  useEffect(() => {
    if (v.phase !== 'round') setCards([]);
    setEnding(false);
    if (v.phase !== 'over') setFinale(true);
    if (v.phase === 'round' && v.round === 1) {
      knowsZombie.current = you.zombie;
      seen.current = you.last?.n ?? 0;
      if (!you.last) setCards((x) => (x.some((c) => c.k === 'start') ? x : [{ id: nextId.current++, k: 'start' }]));
    }
    scrollTo(0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.phase, v.round]);
  const lullAct = useMemo(() => you.zombie && !knowsZombie.current, [v.phase, v.round, you.zombie]);

  const left = v.deadline === null ? '' : clock(v.deadline - now);
  const inject = () => {
    push({ k: 'antidote', n: you.last?.n ?? 0 });
    send({ t: 'inject' });
  };
  const antidote = (
    <button className="cure" onClick={inject}>
      <Icon name="syringe" /><span>{t('antidote')}<small>{t('antidoteSub')}</small></span>
    </button>
  );
  const mySecret = (
    <button className="role" onClick={() => push({ k: 'role' })}>
      <Icon name="eye" /><span><b>{t('secret')}</b><small>{t('secretSub')}</small></span>
    </button>
  );
  const card = cards[0];
  const overlay = card && (v.phase === 'round' || v.phase === 'lull' || v.phase === 'report') && (
    <Secret
      key={card.id}
      t={t}
      figure={figure}
      title={card.k === 'touch' ? t('warnTouched', { who: nameOf(v, card.who) }) : card.k === 'antidote' ? t('warnAntidote') : card.k === 'start' ? t('warnStart') : t('warnTitle')}
      body={t('warnBody')}
      reveal={cardReveal(t, v, you, card, now)}
      {...(card.k === 'role' ? {} : { onShown: () => { knowsZombie.current = you.zombie; } })}
      onDone={() => setCards((x) => x.filter((c) => c.id !== card.id))}
    />
  );

  if (v.phase === 'over') {
    const won = v.result?.winners.includes(you.seatId) ?? false;
    if (finale)
      return (
        <Finale figure={figure} act={you.zombie ? 'turn' : 'human'} title={t(won ? 'youWon' : you.zombie ? 'youZombie' : 'youHuman')}>
          <button className="primary" onClick={() => setFinale(false)}>{t('results')}</button>
        </Finale>
      );
    return <Results v={v} t={t} again={() => send({ t: 'rematch' })} home={onQuit} />;
  }

  if (v.phase === 'lull')
    return (
      <>
        <Secret key={`lull${v.round}`} t={t} figure={figure} title={t('warnEnd', { n: v.round })} body={t('warnEndBody')} reveal={roleReveal(t, you, now, lullAct)} onShown={() => { knowsZombie.current = you.zombie; }}>
          {antidote}
          <p className="dim center" role="timer">{t('handsOff', { time: left })}</p>
        </Secret>
        {overlay}
      </>
    );

  if (v.phase === 'report') {
    const r = v.reports.at(-1) ?? { humans: 0, zombies: 0 };
    return (
      <main className="wrap report">
        <p className="dim center">{t('afterRound', { n: v.round })}</p>
        <div className="count">
          <div><b>{r.humans}</b>{t('humans')}</div>
          <div className="z"><b>{r.zombies}</b>{t('zombies')}</div>
        </div>
        <div className="heads" aria-hidden="true">
          {Array.from({ length: r.humans }, (_, i) => <Icon key={`h${i}`} name="human" />)}
          {Array.from({ length: r.zombies }, (_, i) => <Icon key={`z${i}`} name="zombie" className="z" />)}
        </div>
        <p className="center" role="timer">{t('nextIn', { n: v.round + 1, time: left })}</p>
        {mySecret}
        {overlay}
      </main>
    );
  }

  const need = v.seats.filter((s) => !s.out && !s.safe).length;
  return (
    <main className="wrap">
      <header>
        <div>
          <h1>{t('roundOf', { n: v.round, of: ROUNDS })}</h1>
          <p className="dim">{need === 0 ? t('allSafe') : need === 1 ? t('needTouch1') : t('needTouch', { n: need })}</p>
        </div>
        <div className="num" role="timer">{left}</div>
      </header>
      {you.askedBy.map((id) => (
        <div className="asked" key={id} role="alert">
          <b><Icon name="hand" />{t('wants', { who: nameOf(v, id) })}</b>
          <div className="two">
            <button className="primary" onClick={() => send({ t: 'answer', from: id, yes: true })}>{t('touch')}</button>
            <button onClick={() => send({ t: 'answer', from: id, yes: false })}>{t('notNow')}</button>
          </div>
        </div>
      ))}
      {mySecret}
      {antidote}
      <ul className="list">
        {v.seats.filter((s) => s.id !== you.seatId && !s.out).map((s) => (
          <li key={s.id}>
            <Icon name="hand" />
            <span>{s.name}<small>{you.asking === s.id ? t('waiting') : s.safe ? t('safe') : t('needs')}{s.safe && you.asking !== s.id && <Icon name="ok" />}</small></span>
            {you.asking === s.id ? <button onClick={() => send({ t: 'cancel' })}>{t('asking')}</button> : you.open.includes(s.id) ? <button aria-label={`${t('ask')}, ${s.name}`} onClick={() => send({ t: 'ask', to: s.id })}>{t('ask')}</button> : <em>{t('met')}</em>}
          </li>
        ))}
      </ul>
      {ending ? (
        <div className="asked">
          <b>{t('endRoundSure')}</b>
          <div className="two">
            <button className="primary" onClick={() => send({ t: 'endRound' })}>{t('endYes')}</button>
            <button onClick={() => setEnding(false)}>{t('back')}</button>
          </div>
        </div>
      ) : (
        <div className="two">
          <button className="plain" onClick={() => setEnding(true)}>{t('endRound')}</button>
          <button className="plain" onClick={onQuit}>{t('quit')}</button>
        </div>
      )}
      {overlay}
    </main>
  );
}

/** Why someone is what they are at the end. */
export function fate(v: GameView, id: string, t: T): string {
  const r = v.reveal;
  const b = r?.bodies[id];
  if (!r || !b) return '';
  if (b.original) return t('fromStart');
  if (!b.zombie) {
    const cure = r.cures.findLast((c) => c.id === id);
    return cure ? t('curedR', { n: cure.round }) : t('survived');
  }
  return b.turned?.by ? t('infBy', { who: nameOf(v, b.turned.by) }) : t('missedR', { n: b.turned?.round ?? v.round });
}

function Results({ v, t, again, home }: { v: GameView; t: T; again: () => void; home: () => void }) {
  const r = v.reveal;
  if (!r || !v.result) return null;
  const win = v.result.winners;
  const names = win.map((id) => nameOf(v, id));
  const who = names.length > 1 ? `${names.slice(0, -1).join(', ')} ${t('and')} ${names.at(-1)}` : names[0];
  const humans = v.seats.filter((s) => !s.out && !r.bodies[s.id]?.zombie).length;
  const rank = (id: string) => (win.includes(id) ? 1000 : 0) + (r.bodies[id]?.zombie ? 0 : 100) + (r.bodies[id]?.points ?? 0);
  return (
    <main className="wrap">
      <h1 className="big">{names.length === 0 ? t('noWinner') : t(names.length > 1 ? 'winMany' : 'winOne', { who: who ?? '' })}</h1>
      <p className="dim">{v.result.reason === 'humans' ? humans === 1 ? t('overHumans1') : t('overHumans', { n: humans }) : t(v.result.reason === 'zombies' ? 'overZombies' : 'overFew')}</p>
      <ul className="list res">
        {[...v.seats].sort((a, b) => rank(b.id) - rank(a.id)).map((s) => {
          const z = r.bodies[s.id]?.zombie ?? false;
          return (
            <li key={s.id} className={s.id === v.you?.seatId ? 'me' : ''}>
              <Icon name={z ? 'zombie' : 'human'} className={z ? 'z' : ''} />
              <span>{s.name}<small>{fate(v, s.id, t)}</small></span>
              {win.includes(s.id) && <em><Icon name="cup" />{t('wins')}</em>}
              <b className="pts" aria-label={`${t('points')}: ${r.bodies[s.id]?.points ?? 0}`}>{r.bodies[s.id]?.points ?? 0}</b>
            </li>
          );
        })}
      </ul>
      <button className="primary" onClick={again}>{t('again')}</button>
      <button onClick={home}>{t('home')}</button>
      <details>
        <summary>{t('log')}</summary>
        {Array.from({ length: v.round }, (_, i) => i + 1).map((n) => (
          <section key={n}>
            <h2>{t('logRound', { n })}</h2>
            <ul>
              {r.contacts.filter((c) => c.round === n).map((c) => <li key={c.a + c.b}>{nameOf(v, c.a)} · {nameOf(v, c.b)}: {c.infected ? t('logInf', { who: nameOf(v, c.infected) }) : t(c.point ? 'logPoint' : 'logNothing')}</li>)}
              {r.cures.filter((c) => c.round === n).map((c) => <li key={`c${c.id}`}>{t('logCure', { who: nameOf(v, c.id) })}</li>)}
              {r.missed.filter((c) => c.round === n).map((c) => <li key={`m${c.id}`}>{t('logMiss', { who: nameOf(v, c.id) })}</li>)}
            </ul>
          </section>
        ))}
      </details>
    </main>
  );
}
