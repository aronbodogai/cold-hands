import { createStage, SECONDS, type Act, type Look } from '../src/client/figure/stage';

type Figure = Awaited<ReturnType<typeof createStage>>;
declare const FILES: Record<string, string>;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const icon = (n: string) => `<svg aria-hidden="true"><use href="#${n}"/></svg>`;
const SCENES: { act: Act; rest: Act; icon: string; name: string; head: string; title: string; text: string }[] = [
  { act: 'human', rest: 'human', icon: 'human', name: 'Embert érintesz', head: 'Bence érintése', title: 'Ember. +1 pont', text: 'Mindketten kaptok egy pontot.' },
  { act: 'turn', rest: 'zombie', icon: 'zombie', name: 'Zombit érintesz', head: 'Dóri érintése', title: 'Megfertőződtél', text: '1 perc 40 másodperced van beadni az ellenszert.' },
  { act: 'cure', rest: 'human', icon: 'syringe', name: 'Ellenszert kapsz', head: 'Ellenszer', title: 'Újra ember vagy', text: 'Az adagod elfogyott. Többször nem menekülsz meg.' },
];
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const over = $('over');
let fig: Figure | null = null;
let scene = SCENES[1]!;
let seen = false;
let timer = 0;
let back: HTMLElement | null = null;

$('tries').innerHTML = SCENES.map((s, i) => `<button id="try${i}" disabled>${icon(s.icon)}${s.name}</button>`).join('');
$('people').innerHTML = [['Bence', 1], ['Dóri', 0], ['Márk', 0], ['Zsófi', 1], ['Peti', 0], ['Lili', 0]]
  .map(([n, t]) => `<li>${icon('hand')}<span>${n}</span>${t ? `<em>${icon('ok')}Már érintetted</em>` : '<button>Érintés kérése</button>'}</li>`).join('');
const covered = () => { $('role').innerHTML = `${icon('eye')}<span><b>A szereped</b><span class="dim">Tartsd nyomva, hogy lásd</span></span>`; };
covered();

let since = 0;
function cover(): void {
  clearTimeout(timer);
  fig?.stop();
  // Whoever lets go halfway sees the outcome at once the next time.
  if (since && performance.now() - since > 1500) seen = true;
  since = 0;
  over.classList.remove('show');
  $('title').textContent = scene.head;
  $('text').textContent = 'Takard el a kijelzőt a többiek elől.';
}
function reveal(): void {
  if (over.classList.contains('show')) return;
  over.classList.add('show');
  since = performance.now();
  $('title').textContent = '';
  $('text').textContent = '';
  if (still) fig?.still(scene.rest, 6);
  else fig?.play(seen ? scene.rest : scene.act);
  timer = window.setTimeout(() => {
    seen = true;
    $('title').textContent = scene.title;
    $('text').textContent = scene.text;
  }, still || seen ? 0 : SECONDS[scene.act] * 1000);
}
function open(i: number): void {
  scene = SCENES[i]!;
  seen = false;
  back = document.activeElement as HTMLElement;
  over.hidden = false;
  cover();
  $('hold').focus();
}
function holdable(el: HTMLElement, down: () => void, up: () => void): void {
  el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); down(); });
  for (const n of ['pointerup', 'pointercancel', 'blur']) el.addEventListener(n, up);
  el.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); down(); } });
  el.addEventListener('keyup', up);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}
holdable($('hold'), reveal, cover);
holdable($('role'), () => { $('role').innerHTML = `${icon('human')}<span><b>Ember, 2 pont</b><span class="dim">Utoljára: Bence is ember volt</span></span>`; }, covered);
const close = () => { cover(); over.hidden = true; fig?.stop(); back?.focus(); };
$('close').onclick = close;
over.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') close();
  if (e.key === 'Tab') { e.preventDefault(); $(document.activeElement === $('hold') ? 'close' : 'hold').focus(); }
});
$('cure').onclick = () => fig && open(2);
SCENES.forEach((_, i) => { $(`try${i}`).onclick = () => open(i); });

let left = 222;
setInterval(() => { left = left > 0 ? left - 1 : 300; $('clock').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`; }, 1000);

// Each person is a separate file, fetched when first picked.
const loaded = new Map<Look, Promise<void>>();
const fetchLook = (look: Look): Promise<void> => {
  let p = loaded.get(look);
  if (!p) {
    p = new Promise<void>((ok, no) => { const s = document.createElement('script'); s.src = `figure-${look}.js`; s.onload = () => ok(); s.onerror = () => { loaded.delete(look); no(new Error(s.src)); }; document.body.append(s); });
    loaded.set(look, p);
  }
  return p;
};
let turnstile = 0;
async function pick(look: Look): Promise<void> {
  const mine = ++turnstile;
  const ready = (on: boolean) => SCENES.forEach((_, i) => { $<HTMLButtonElement>(`try${i}`).disabled = !on; });
  ready(false);
  $('load').hidden = false;
  $('load').textContent = 'A karakter betöltése…';
  try { localStorage.setItem('ch:look', look); } catch { /* private window */ }
  try {
    await fetchLook(look);
    if (mine !== turnstile) return;
    fig?.dispose();
    fig = null;
    const old = $<HTMLCanvasElement>('c');
    const canvas = old.cloneNode() as HTMLCanvasElement;
    old.replaceWith(canvas);
    const next = await createStage(canvas, look, (n) => FILES[n]!);
    if (mine !== turnstile) return next.dispose();
    fig = next;
    (window as unknown as { fig: Figure }).fig = next;
    $('load').hidden = true;
    ready(true);
  } catch (e) {
    console.error(e);
    if (mine === turnstile) $('load').textContent = 'A karakter nem töltődött be. Ehhez WebGL kell a böngészőben.';
  }
}
let first: Look = 'f';
try { if (localStorage.getItem('ch:look') === 'm') first = 'm'; } catch { /* private window */ }
for (const k of ['f', 'm'] as const) $<HTMLInputElement>(`look-${k}`).onchange = () => void pick(k);
$<HTMLInputElement>(`look-${first}`).checked = true;
// Let the page paint before the heavy work.
requestAnimationFrame(() => setTimeout(() => void pick(first), 50));
