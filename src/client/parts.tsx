import qrcode from 'qrcode-generator';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { LANGS, LOOKS, type Lang, type Look } from '../engine';
import { errorText, makeT, rulesText, type T } from '../shared/i18n';

const LANG_NAMES: Record<Lang, string> = { en: 'English', hu: 'Magyar' };

export function Langs({ lang, set }: { lang: Lang; set: (l: Lang) => void }) {
  return (
    <nav aria-label={makeT(lang)('language')}>
      {LANGS.map((l) => <button key={l} lang={l} className="plain" aria-pressed={l === lang} onClick={() => set(l)}>{LANG_NAMES[l]}</button>)}
    </nav>
  );
}

export function Looks({ t, look, set, portrait }: { t: T; look: Look; set: (l: Look) => void; portrait: (l: Look) => string }) {
  return (
    <fieldset>
      <legend>{t('yourCharacter')}</legend>
      <div className="who">
        {[...LOOKS].reverse().map((l) => (
          <label key={l}>
            <input type="radio" name="look" id={`look-${l}`} checked={look === l} onChange={() => set(l)} />
            <img src={portrait(l)} alt="" /><span>{t(l === 'f' ? 'woman' : 'man')}</span>
          </label>
        ))}
      </div>
      <p className="dim small">{t('lookNote')}</p>
    </fieldset>
  );
}

export function HowTo({ lang }: { lang: Lang }) {
  return (
    <details>
      <summary>{makeT(lang)('howTo')}</summary>
      <ol>{rulesText(lang).map((r) => <li key={r}>{r}</li>)}</ol>
    </details>
  );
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
      <path d={d} fill="#000" stroke="none" />
    </svg>
  );
}

/** Reads QR codes with the camera. Frames are decoded on this phone and never stored or sent. `onText` returns an error code, or null when it is done with that code. */
export function Camera({ lang, off, onText }: { lang: Lang; off: string; onText: (text: string) => Promise<string | null> }) {
  const t = makeT(lang);
  const video = useRef<HTMLVideoElement>(null);
  const handler = useRef(onText);
  handler.current = onText;
  const [state, setState] = useState<'starting' | 'live' | 'off'>('starting');
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let stop = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const close = () => stream?.getTracks().forEach((x) => x.stop());
    const run = async () => {
      try {
        const [{ default: jsQR }, s] = await Promise.all([import('jsqr'), navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })]);
        stream = s;
        if (stop) return close();
        const v = video.current as HTMLVideoElement;
        v.srcObject = s;
        await v.play();
        setState('live');
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
        let handled = '';
        const look = async () => {
          if (stop) return;
          const scale = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight, 1));
          canvas.width = Math.round(v.videoWidth * scale);
          canvas.height = Math.round(v.videoHeight * scale);
          if (canvas.width && canvas.height) {
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            const text = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data ?? '';
            if (text && text !== handled) {
              const e = await handler.current(text);
              if (stop) return;
              if (e !== 'NETWORK') handled = text;
              setErr(e);
            }
          }
          timer = setTimeout(() => void look(), 150);
        };
        void look();
      } catch {
        close();
        if (!stop) setState('off');
      }
    };
    void run();
    return () => {
      stop = true;
      clearTimeout(timer);
      close();
    };
  }, []);

  if (state === 'off') return <p role="status">{off}</p>;
  return (
    <>
      <div className="viewfinder">
        {state === 'starting' && <span className="dim">{t('cameraStarting')}</span>}
        <video ref={video} playsInline muted aria-hidden="true" />
      </div>
      {err && <p role="alert">{errorText(lang, err)}</p>}
    </>
  );
}
