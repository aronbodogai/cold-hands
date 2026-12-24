import { useEffect, useRef, useState } from 'react';
import type { Lang } from '../engine';
import { errorText, makeT } from '../shared/i18n';
import { tvIdFrom } from '../shared/protocol';
import { api } from './lib';
import { Dialog } from './parts';

/** Scans the QR code on a waiting TV. Frames are decoded on this phone and never stored or sent. */
export function ScanTv({ code, token, lang, onClose }: { code: string; token: string; lang: Lang; onClose: () => void }) {
  const t = makeT(lang);
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'starting' | 'live' | 'off' | 'done'>('starting');
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let stop = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = () => stream?.getTracks().forEach((x) => x.stop());
    const run = async () => {
      try {
        const [{ default: jsQR }, s] = await Promise.all([import('jsqr'), navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })]);
        stream = s;
        if (stop) return off();
        const v = video.current as HTMLVideoElement;
        v.srcObject = s;
        await v.play();
        setState('live');
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
        let refused = '';
        const look = async () => {
          if (stop) return;
          const scale = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight, 1));
          canvas.width = Math.round(v.videoWidth * scale);
          canvas.height = Math.round(v.videoHeight * scale);
          if (canvas.width && canvas.height) {
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            const id = tvIdFrom(jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data ?? '');
            if (id && id !== refused) {
              const r = await api.pair(id, token);
              if (stop) return;
              if (r.ok) {
                off();
                return setState('done');
              }
              if (r.code !== 'NETWORK') refused = id;
              setErr(r.code);
            }
          }
          timer = setTimeout(() => void look(), 150);
        };
        void look();
      } catch {
        off();
        if (!stop) setState('off');
      }
    };
    void run();
    return () => {
      stop = true;
      clearTimeout(timer);
      off();
    };
  }, [token]);

  return (
    <Dialog open onClose={onClose} label={t('addTv')}>
      <h2>{t('addTv')}</h2>
      {state === 'done' ? (
        <p role="status">{t('tvAdded')}</p>
      ) : (
        <>
          <p>{t('tvOpenHint', { url: `${location.host}/tv` })}</p>
          {state === 'off' ? (
            <>
              <p role="status">{t('cameraOff')}</p>
              <p className="code center">{code}</p>
            </>
          ) : (
            <>
              <p>{t('scanTv')}</p>
              <div className="viewfinder">
                {state === 'starting' && <span className="muted">{t('cameraStarting')}</span>}
                <video ref={video} playsInline muted aria-hidden="true" />
              </div>
            </>
          )}
          {err && <p role="alert">{errorText(lang, err)}</p>}
        </>
      )}
      <button className={state === 'done' ? 'primary' : ''} onClick={onClose}>{t('close')}</button>
    </Dialog>
  );
}
