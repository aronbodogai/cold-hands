import { useEffect, useState } from 'react';
import type { Look } from '../engine';
import { loadFigure, type Figure } from './figure/host';

/** Re-renders four times a second; returns the time. */
export function useNow(): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  return now;
}
export const clock = (ms: number): string => {
  const s = Math.max(0, Math.ceil(ms / 1000 - 0.1));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** The loaded scene, null if this device can't show it, undefined while loading. */
export function useFigure(look: Look): Figure | null | undefined {
  const [f, setF] = useState<Figure | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    setF(undefined);
    void loadFigure(look).then((x) => live && setF(x));
    return () => {
      live = false;
    };
  }, [look]);
  return f;
}
