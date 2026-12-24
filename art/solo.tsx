import { createRoot } from 'react-dom/client';
import { source } from '../src/client/figure/host';
import { Solo } from '../src/client/Solo';
import '../src/client/styles.css';

// Single-page build: each person is one script of packed files, fetched when first picked.
const files = (globalThis as unknown as { FILES?: Record<string, string> });
const got = new Map<string, Promise<void>>();
source.locate = async (look) => {
  if (!got.has(look)) got.set(look, new Promise((ok, no) => { const s = document.createElement('script'); s.src = `figure-${look}.js`; s.onload = () => ok(); s.onerror = () => { got.delete(look); no(new Error(s.src)); }; document.body.append(s); }));
  await got.get(look);
  return (n) => files.FILES?.[n] ?? '';
};
createRoot(document.getElementById('root') as HTMLElement).render(<Solo portrait={(l) => `${l}.jpg`} />);
