import { useEffect, useState, useSyncExternalStore } from 'react';
import { LANGS, LOOKS, NAME_MAX, ROUND_MINUTES, SEATS_MAX, SEATS_MIN, zombiesFor, type Lang, type Look } from '../engine';
import { makeT, rulesText } from '../shared/i18n';
import { loadFigure } from './figure/host';
import { Game } from './Game';
import { useFigure } from './hooks';
import { LocalGame } from './local';

const LANG_NAMES: Record<Lang, string> = { en: 'English', hu: 'Magyar' };
const read = (k: string): string => { try { return localStorage.getItem(`ch:${k}`) ?? ''; } catch { return ''; } };
const write = (k: string, v: string): void => { try { localStorage.setItem(`ch:${k}`, v); } catch { /* private window */ } };

/** One person against bots, all on this device. */
export function Solo({ portrait }: { portrait: (l: Look) => string }) {
  const [game, setGame] = useState<LocalGame | null>(null);
  const [saved, setSaved] = useState<LocalGame | null>(() => {
    const g = LocalGame.resume();
    g?.pause();
    return g;
  });
  const quit = () => {
    game?.quit();
    setGame(null);
    setSaved(null);
    scrollTo(0, 0);
  };
  useEffect(() => {
    if (!game) return;
    const save = () => game.save();
    addEventListener('pagehide', save);
    return () => removeEventListener('pagehide', save);
  }, [game]);
  if (game) return <Play game={game} onQuit={quit} />;
  return <Home portrait={portrait} saved={saved} start={(g) => { setGame(g); scrollTo(0, 0); }} />;
}

function Play({ game, onQuit }: { game: LocalGame; onQuit: () => void }) {
  const view = useSyncExternalStore(game.subscribe, () => game.view);
  const look = view.seats.find((s) => s.id === view.you?.seatId)?.look ?? 'f';
  return <Game conn={{ view, send: game.send }} look={look} onQuit={onQuit} />;
}

function Home({ portrait, saved, start }: { portrait: (l: Look) => string; saved: LocalGame | null; start: (g: LocalGame) => void }) {
  const [lang, setLang] = useState<Lang>(() => {
    const s = read('lang') || navigator.language.slice(0, 2);
    return (LANGS as readonly string[]).includes(s) ? (s as Lang) : 'en';
  });
  const t = makeT(lang);
  const [name, setName] = useState(read('name'));
  const [look, setLook] = useState<Look>(read('look') === 'm' ? 'm' : 'f');
  const [players, setPlayers] = useState(Number(read('players')) || 8);
  const [minutes, setMinutes] = useState(Number(read('minutes')) || 3);
  const figure = useFigure(look);
  useEffect(() => {
    document.documentElement.lang = lang;
    write('lang', lang);
  }, [lang]);
  const zombies = zombiesFor(players);
  const go = () => {
    write('name', name);
    write('look', look);
    write('players', String(players));
    write('minutes', String(minutes));
    void loadFigure(look);
    start(LocalGame.start({ name: name.trim() || t('you'), look, players, minutes, lang }));
  };
  return (
    <main className="wrap home">
      <nav aria-label={t('language')}>
        {LANGS.map((l) => <button key={l} lang={l} className="plain" aria-pressed={l === lang} onClick={() => setLang(l)}>{LANG_NAMES[l]}</button>)}
      </nav>
      <h1 className="title">Cold Hands</h1>
      <p className="pitch">{t('pitch')}</p>
      <p className="dim">{t('solo')}</p>
      {saved && saved.view.phase !== 'over' && <button className="primary" onClick={() => { const g = LocalGame.resume(); if (g) start(g); }}>{t('resume')}</button>}
      <fieldset>
        <legend>{t('yourCharacter')}</legend>
        <div className="who">
          {[...LOOKS].reverse().map((l) => (
            <label key={l}>
              <input type="radio" name="look" id={`look-${l}`} checked={look === l} onChange={() => setLook(l)} />
              <img src={portrait(l)} alt="" /><span>{t(l === 'f' ? 'woman' : 'man')}</span>
            </label>
          ))}
        </div>
        <p className="dim small">{t('lookNote')}</p>
      </fieldset>
      <label className="field" htmlFor="name"><b>{t('yourName')}</b>
        <input id="name" value={name} maxLength={NAME_MAX} placeholder={t('you')} autoComplete="off" onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="field"><b>{t('players')}</b>
        <div className="step">
          <button aria-label={t('fewer')} disabled={players <= SEATS_MIN} onClick={() => setPlayers(players - 1)}>−</button>
          <output>{players}</output>
          <button aria-label={t('more')} disabled={players >= SEATS_MAX} onClick={() => setPlayers(players + 1)}>+</button>
        </div>
        <p className="dim small">{t(zombies === 1 ? 'playersNote1' : 'playersNote', { bots: players - 1, zombies })}</p>
      </div>
      <fieldset>
        <legend>{t('roundLength')}</legend>
        <div className="seg">{ROUND_MINUTES.map((m) => <button key={m} aria-pressed={m === minutes} onClick={() => setMinutes(m)}>{t('min', { n: m })}</button>)}</div>
      </fieldset>
      <button className="primary" disabled={figure === undefined} onClick={go}>{figure === undefined ? t('loading') : t('start')}</button>
      {figure === null && <p className="dim small" role="status">{t('noScene')}</p>}
      <details>
        <summary>{t('howTo')}</summary>
        <ol>{rulesText(lang).map((r) => <li key={r}>{r}</li>)}</ol>
      </details>
    </main>
  );
}
