import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Home, PairPage } from './Home';
import { portrait, QuickPage, RoomPage } from './Room';
import { Solo } from './Solo';
import { Tv, TvWait } from './Tv';
import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-ext-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-ext-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow/latin-ext-600.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-ext-600.css';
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
  const room = path.match(/^\/r\/([a-z]{4})(?:\/t\/([0-9a-f]{16}))?\/?$/i);
  if (room?.[1]) return <RoomPage key={room[1].toUpperCase()} code={room[1].toUpperCase()} contact={room[2] ?? null} go={go} />;
  const tv = path.match(/^\/tv\/([a-z]{4})\/?$/i);
  if (tv?.[1]) return <Tv key={tv[1].toUpperCase()} code={tv[1].toUpperCase()} go={go} />;
  if (/^\/tv\/?$/i.test(path)) return <TvWait go={go} />;
  const pair = path.match(/^\/pair\/([0-9a-f]{32})\/?$/);
  if (pair?.[1]) return <PairPage key={pair[1]} id={pair[1]} go={go} />;
  if (/^\/quick\/?$/.test(path)) return <QuickPage go={go} />;
  if (/^\/solo\/?$/.test(path)) return <Solo portrait={portrait} onHome={() => go('/')} />;
  return <Home go={go} />;
}

createRoot(document.getElementById('root') as HTMLElement).render(<StrictMode><App /></StrictMode>);
