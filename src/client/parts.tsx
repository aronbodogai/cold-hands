import qrcode from 'qrcode-generator';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { ROUNDS, type Color, type Lang, type RoundView } from '../engine';
import { makeT, rulesText, type T } from '../shared/i18n';
import type { RoomView } from '../shared/protocol';
import { useSecondsLeft } from './lib';

/** Blue circle = even, orange triangle = odd. The shape depends only on the colour, never on the number. */
export function Icon({ color }: { color: Color }) {
  return (
    <svg className="icon" viewBox="0 0 20 20" aria-hidden="true">
      {color === 'black' ? <circle cx="10" cy="10" r="8.5" fill="#5ba8ff" /> : <path d="M10 1.5 19 18H1Z" fill="#d95a00" />}
    </svg>
  );
}

export const parity = (t: T, color: Color): string => t(color === 'black' ? 'even' : 'odd');

export function Tile({ color, n, t, size = '' }: { color: Color; n?: number | null; t: T; size?: string }) {
  const known = n !== null && n !== undefined;
  return (
    <div className={`tile ${color} ${size}`} role="img" aria-label={known ? t('tileLabel', { n, parity: parity(t, color) }) : parity(t, color)}>
      {known && <span className="tile-n">{n}</span>}
      <Icon color={color} />
      {!size.startsWith('mini') && <span className="tile-label">{parity(t, color)}</span>}
    </div>
  );
}

export function Clock({ view, offset, t }: { view: RoomView; offset: number; t: T }) {
  const s = useSecondsLeft(view.deadline, offset);
  return (
    <span className={`clock ${s <= 5 && view.phase !== 'result' ? 'low' : ''}`} role="timer" aria-label={t('timeLeft', { n: s })}>
      {`0:${String(s).padStart(2, '0')}`}
    </span>
  );
}

export const roundTitle = (view: RoomView, t: T): string => t(view.game === 2 ? 'replayRound' : 'round', { round: view.round, total: ROUNDS });

export function Left({ black, white, t }: { black: number; white: number; t: T }) {
  return (
    <span className="left">
      <span role="img" aria-label={t('evenLeft', { n: black })}><span className="swatch black"><Icon color="black" /></span>{black}</span>
      <span role="img" aria-label={t('oddLeft', { n: white })}><span className="swatch white"><Icon color="white" /></span>{white}</span>
    </span>
  );
}

/** Colours of the finished rounds in the current game. `first` and `second` are seat ids. */
export function History({ view, first, second, t }: { view: RoomView; first: string; second: string; t: T }) {
  const nameOf = (id: string | null) => (id === null ? t('drawShort') : id === view.you?.seatId ? t('you') : (view.seats.find((x) => x.id === id)?.name ?? ''));
  const rounds = view.history.filter((r) => r.game === view.game);
  return (
    <ol className="history">
      {rounds.map((r) => (
        <li key={r.round}>
          <span className="muted">{t('roundShort', { n: r.round })}</span>
          <span className="pair">
            {[first, second].map((id) => {
              const p = r.plays[id];
              return p ? <Tile key={id} color={p.color} t={t} size="mini" /> : null;
            })}
          </span>
          <span className="who">{nameOf(r.winner)}</span>
        </li>
      ))}
    </ol>
  );
}

/** Every number, once the match is over. */
export function FinalTable({ view, first, second, t }: { view: RoomView; first: string; second: string; t: T }) {
  const nameOf = (id: string) => (id === view.you?.seatId ? t('you') : (view.seats.find((x) => x.id === id)?.name ?? ''));
  const label = (r: RoundView) => t(r.game === 2 ? 'replayShort' : 'roundShort', { n: r.round });
  return (
    <table className="final">
      <thead>
        <tr>
          <td />
          <th scope="col">{nameOf(first)}</th>
          <th scope="col">{nameOf(second)}</th>
        </tr>
      </thead>
      <tbody>
        {view.history.map((r) => (
          <tr key={`${r.game}-${r.round}`}>
            <th scope="row">{label(r)}</th>
            {[first, second].map((id) => {
              const p = r.plays[id];
              return (
                <td key={id}>
                  {p && (
                    <span className="cell">
                      <Tile color={p.color} n={p.n} t={t} size="mini wide" />
                      {r.winner === id && <span>{t('point')}</span>}
                    </span>
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function whyText(view: RoomView, t: T): string {
  switch (view.result?.reason) {
    case 'decided': return t('whyDecided');
    case 'draw': return t('whyDraw');
    case 'forfeit': return t('whyForfeit');
    case 'timeLimit': return t('whyTimeLimit');
    default: return t('whyPoints');
  }
}

export function Dialog({ open, onClose, label, children }: { open: boolean; onClose: () => void; label: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (open && !d?.open) d?.showModal();
    if (!open && d?.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} aria-label={label} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="dialog-body">{children}</div>
    </dialog>
  );
}

/** Written rules with one drawn round: Ada leads 6, Béla answers 7 (GAME_RULES §8). */
export function RulesDialog({ open, onClose, lang }: { open: boolean; onClose: () => void; lang: Lang }) {
  const t = makeT(lang);
  return (
    <Dialog open={open} onClose={onClose} label={t('howTo')}>
      <h2>{t('howTo')}</h2>
      <div className="demo">
        <Tile color="black" n={6} t={t} size="small" />
        <Tile color="white" n={7} t={t} size="small" />
      </div>
      {rulesText(lang).map((p) => <p key={p}>{p}</p>)}
      <button className="primary" onClick={onClose}>{t('close')}</button>
    </Dialog>
  );
}

export function Qr({ text, label }: { text: string; label: string }) {
  const { d, n } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    return { d, n };
  }, [text]);
  return (
    <svg className="qr" viewBox={`-3 -3 ${n + 6} ${n + 6}`} role="img" aria-label={label}>
      <path d={d} fill="#000" />
    </svg>
  );
}
