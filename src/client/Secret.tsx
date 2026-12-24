import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { T } from '../shared/i18n';
import type { Act, Figure } from './figure/host';
import { Icon } from './icons';

export interface Reveal {
  /** The scene to play the first time. */
  act: Act;
  /** What it settles on. */
  zombie: boolean;
  head: string;
  body: string;
}

/** Every outcome takes equally long the first time, so how long someone holds says nothing. */
const FIRST_MS = 7100;
const AGAIN_MS = 500;

function Scene({ figure, children }: { figure: Figure | null | undefined; children?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const b = box.current;
    if (figure && b) b.insertBefore(figure.canvas, b.firstChild as Node | null);
  }, [figure]);
  return <div className="scene" ref={box}>{children}</div>;
}

/**
 * The one way a secret is shown. The covered side is a warning that looks the same whatever is behind it;
 * the secret itself is small, grey and only there while the button is held.
 */
export function Secret({ t, figure, title, body, reveal, onDone, onShown, children }: { t: T; figure: Figure | null | undefined; title: string; body: string; reveal: Reveal; onDone?: () => void; onShown?: () => void; children?: ReactNode }) {
  const [state, setState] = useState<'covered' | 'playing' | 'shown'>('covered');
  const seen = useRef(false);
  const since = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hold = useRef<HTMLButtonElement>(null);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rest: Act = reveal.zombie ? 'zombie' : 'human';

  const show = () => {
    if (state !== 'covered') return;
    setState('playing');
    since.current = performance.now();
    figure?.stage.quiet(true);
    if (still) figure?.stage.still(rest, 6);
    else figure?.stage.play(seen.current ? rest : reveal.act);
    const quick = seen.current || (reveal.act === rest && !onShown);
    timer.current = setTimeout(() => {
      seen.current = true;
      setState('shown');
      onShown?.();
    }, quick ? AGAIN_MS : FIRST_MS);
  };
  const cover = () => {
    clearTimeout(timer.current);
    figure?.stage.stop();
    setState('covered');
  };
  useEffect(() => {
    hold.current?.focus({ preventScroll: true });
    const hide = () => cover();
    addEventListener('blur', hide);
    document.addEventListener('visibilitychange', hide);
    return () => {
      removeEventListener('blur', hide);
      document.removeEventListener('visibilitychange', hide);
      cover();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section className="secret" role="dialog" aria-modal="true" aria-labelledby="secret-title">
      <div className={`stagebox ${state === 'covered' ? '' : 'open'}`}>
        <Scene figure={figure}>{figure === null && state !== 'covered' && <Icon name={state === 'shown' && reveal.zombie ? 'zombie' : 'human'} />}</Scene>
        <div className="lid"><Icon name="eye" /></div>
      </div>
      <div className="msg" aria-live="polite">
        <h1 id="secret-title">{state === 'covered' ? title : state === 'playing' ? t('holding') : reveal.head}</h1>
        <p>{state === 'covered' ? body : state === 'playing' ? ' ' : reveal.body}</p>
      </div>
      <button
        ref={hold}
        className="hold"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); show(); }}
        onPointerUp={cover}
        onPointerCancel={cover}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); show(); } }}
        onKeyUp={cover}
        onBlur={cover}
      >
        <Icon name="eye" />{t('hold')}
      </button>
      {children}
      {onDone && <button className="plain" onClick={onDone}>{t('done')}</button>}
    </section>
  );
}

/** The end of the game: nothing is secret any more, so the scene fills the screen in full colour. */
export function Finale({ figure, act, title, children }: { figure: Figure | null | undefined; act: Act; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!figure) return;
    figure.stage.quiet(false);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) figure.stage.still(act === 'turn' ? 'zombie' : act, 6);
    else figure.stage.play(act);
    return () => figure.stage.stop();
  }, [figure, act]);
  return (
    <section className="finale">
      <Scene figure={figure} />
      <div className="msg"><h1>{title}</h1></div>
      {children}
    </section>
  );
}
