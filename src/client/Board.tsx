import { SEATS_MIN, ROUNDS } from '../engine';
import type { T } from '../shared/i18n';
import type { RoomView } from '../shared/protocol';
import { HeadCount, needText, Results } from './Game';
import { clock, useNow } from './hooks';
import { Icon } from './icons';
import { Qr } from './parts';

/** What everyone in the room may see: the TV, spectators and players who left. */
export function Board({ view: v, t, note, again, home }: { view: RoomView; t: T; note?: string; again?: () => void; home?: () => void }) {
  const now = useNow();
  const left = v.deadline === null ? '' : clock(v.deadline - now);
  const foot = (note || home) && <><p className="dim center small">{note}</p>{home && <button className="plain" onClick={home}>{t('leave')}</button>}</>;
  if (v.phase === 'lobby') {
    const n = v.seats.length;
    return (
      <main className="wrap tv-pair">
        <Qr text={`${location.origin}/r/${v.code}`} label={t('scanToJoin')} />
        <div className="stack">
          <h1 className="title">Cold Hands</h1>
          <p>{t('scanToJoin')}</p>
          <p className="code">{v.code}</p>
          <p className="dim">{n >= SEATS_MIN ? t('playersOf', { n }) : t(SEATS_MIN - n === 1 ? 'needMore1' : 'needMore', { n: SEATS_MIN - n })}</p>
          <ul className="chips">{v.seats.map((s) => <li key={s.id}>{s.name}</li>)}</ul>
        </div>
      </main>
    );
  }
  if (v.phase === 'over') return <Results v={v} t={t} {...(again ? { again } : {})} {...(home ? { home, homeText: t('leave') } : {})} />;
  if (v.phase === 'lull')
    return (
      <main className="wrap report">
        <p className="dim center">{t('warnEnd', { n: v.round })}</p>
        <h1 className="center">{t('tvLull')}</h1>
        <p className="center">{t('tvLullB')}</p>
        <div className="num center" role="timer">{left}</div>
        {foot}
      </main>
    );
  if (v.phase === 'report')
    return (
      <main className="wrap report">
        <p className="dim center">{t('afterRound', { n: v.round })}</p>
        <HeadCount t={t} {...(v.reports.at(-1) ?? { humans: 0, zombies: 0 })} />
        <p className="center" role="timer">{t('nextIn', { n: v.round + 1, time: left })}</p>
        {foot}
      </main>
    );
  return (
    <main className="wrap report">
      <p className="dim center">{t('roundOf', { n: v.round, of: ROUNDS })}</p>
      <h1 className="center">{t('tvRound')}</h1>
      <div className="num center" role="timer">{left}</div>
      <p className="center">{needText(v, t)}</p>
      <ul className="chips">
        {v.seats.filter((s) => !s.out).map((s) => <li key={s.id} className={s.safe ? 'on' : ''}><Icon name={s.safe ? 'ok' : 'hand'} />{s.name}<span className="dim">{t(s.safe ? 'safe' : 'needs')}</span></li>)}
      </ul>
      {foot}
    </main>
  );
}
