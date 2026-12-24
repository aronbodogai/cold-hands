import type { Look } from '../../engine';

type Stage = Awaited<ReturnType<(typeof import('./stage'))['createStage']>>;
export type { Act } from './stage';
export interface Figure {
  canvas: HTMLCanvasElement;
  stage: Stage;
}

/** Where a person's files are. A single-page build replaces this. */
export const source: { locate: (look: Look) => Promise<(file: string) => string> } = {
  locate: () => Promise.resolve((n) => `/figure/${n}`),
};

let current: { look: Look; figure: Promise<Figure | null> } | null = null;

/** One 3D scene at a time, kept between screens so nothing loads twice. Null when the device can't show it. */
export function loadFigure(look: Look): Promise<Figure | null> {
  if (current?.look === look) return current.figure;
  const old = current?.figure;
  const figure = (async () => {
    try {
      void old?.then((f) => f?.stage.dispose());
      const canvas = document.createElement('canvas');
      canvas.setAttribute('aria-hidden', 'true');
      const [{ createStage }, url] = await Promise.all([import('./stage'), source.locate(look)]);
      return { canvas, stage: await createStage(canvas, look, url) };
    } catch (e) {
      console.warn('3D scene unavailable', e);
      return null;
    }
  })();
  current = { look, figure };
  return figure;
}
