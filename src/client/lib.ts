import { useCallback, useEffect, useRef, useState } from 'react';
import { LANGS, type Lang } from '../engine';
import { WS_PROTOCOL, type ClientMessage, type RoomView, type ServerMessage } from '../shared/protocol';

// ---------- device settings ----------

/** Browser language, falling back to English (GAME_RULES §6). */
export function deviceLang(): Lang {
  const saved = localStorage.getItem('ch:lang');
  if (saved && (LANGS as readonly string[]).includes(saved)) return saved as Lang;
  const hit = navigator.languages.map((l) => l.slice(0, 2)).find((l) => (LANGS as readonly string[]).includes(l));
  return (hit as Lang | undefined) ?? 'en';
}
export const saveLang = (l: Lang): void => localStorage.setItem('ch:lang', l);
export const savedName = (): string => localStorage.getItem('ch:name') ?? '';
export const saveName = (n: string): void => localStorage.setItem('ch:name', n);

export interface RoomTokens {
  host?: string;
  player?: string;
  tv?: string;
  spectator?: string;
}

export function loadTokens(code: string): RoomTokens {
  try {
    return JSON.parse(localStorage.getItem(`ch:room:${code}`) ?? '{}') as RoomTokens;
  } catch {
    return {};
  }
}
export const saveTokens = (code: string, tokens: RoomTokens): void => localStorage.setItem(`ch:room:${code}`, JSON.stringify(tokens));

/** The room this phone created last, so a scanned TV knows where to go. */
export const lastHosted = (): string => localStorage.getItem('ch:hosted') ?? '';
export const saveHosted = (code: string): void => localStorage.setItem('ch:hosted', code);

/** Action seq starts from the current time and increments, persisted per room, so a retry applies once. */
function nextSeq(code: string): number {
  const key = `ch:seq:${code}`;
  const next = Math.max(Number(localStorage.getItem(key) ?? 0) + 1, Date.now());
  localStorage.setItem(key, String(next));
  return next;
}

// ---------- HTTP API ----------

export type ApiError = { ok: false; code: string; params?: Record<string, string | number> };
export type ApiResult<T> = ({ ok: true } & T) | ApiError;

async function post<T>(path: string, body: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return (await res.json()) as ApiResult<T>;
  } catch {
    return { ok: false, code: 'NETWORK' };
  }
}

export const api = {
  create: () => post<{ code: string; hostToken: string }>('/api/rooms', {}),
  join: (code: string, name: string) => post<{ token: string; seatId: string }>(`/api/rooms/${code}/join`, { name }),
  watch: (code: string, as: 'spectator' | 'tv') => post<{ token: string }>(`/api/rooms/${code}/watch`, { as }),
  tv: () => post<{ id: string; secret: string }>('/api/tv', {}),
  pair: (id: string, token: string) => post<object>(`/api/tv/${id}/pair`, { token }),
  exportGame: (code: string, token: string) => post<{ data: unknown }>(`/api/rooms/${code}/export`, { token }),
};

// ---------- WebSocket ----------

type DistributiveOmit<T, K extends keyof T> = T extends unknown ? Omit<T, K> : never;

export interface RoomConnection {
  view: RoomView | null;
  connected: boolean;
  /** The room closed or the token is no longer valid. */
  gone: boolean;
  error: { code: string; params?: Record<string, string | number> } | null;
  offset: number;
  send: (msg: DistributiveOmit<ClientMessage, 'seq'>) => void;
  clearError: () => void;
}

/** One socket per token; reconnects with backoff and resumes the same seat. */
export function useRoom(code: string, token: string | undefined): RoomConnection {
  const [view, setView] = useState<RoomView | null>(null);
  const [connected, setConnected] = useState(false);
  const [gone, setGone] = useState(false);
  const [error, setError] = useState<RoomConnection['error']>(null);
  const [offset, setOffset] = useState(0);
  const ws = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!token) return;
    let closed = false;
    let attempt = 0;
    let everOpen = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const connect = () => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      const socket = new WebSocket(`${proto}://${location.host}/api/rooms/${code}/ws`, [WS_PROTOCOL, token]);
      let opened = false;
      ws.current = socket;
      socket.onopen = () => {
        attempt = 0;
        opened = true;
        everOpen = true;
        setConnected(true);
      };
      socket.onmessage = (ev) => {
        const msg = JSON.parse(String(ev.data)) as ServerMessage;
        if (msg.type === 'state') {
          setView(msg.view);
          setOffset(msg.view.serverNow - Date.now());
        } else if (msg.code === 'BAD_TOKEN') setGone(true);
        else setError({ code: msg.code, ...(msg.params ? { params: msg.params } : {}) });
      };
      socket.onclose = (ev) => {
        if (closed) return;
        setConnected(false);
        if (ev.reason === 'room closed' || ev.reason === 'seat removed') return setGone(true);
        attempt += 1;
        // The browser hides the status of a refused socket: give up after a few that never opened.
        if (!opened && attempt >= (everOpen ? 8 : 3) && navigator.onLine) return setGone(true);
        timer = setTimeout(connect, Math.min(300 * 2 ** attempt, 5000));
      };
    };
    connect();
    return () => {
      closed = true;
      if (timer) clearTimeout(timer);
      ws.current?.close();
    };
  }, [code, token]);

  const send = useCallback(
    (msg: DistributiveOmit<ClientMessage, 'seq'>) => {
      const socket = ws.current;
      if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ ...msg, seq: nextSeq(code) }));
      else setError({ code: 'NETWORK' });
    },
    [code],
  );
  const clearError = useCallback(() => setError(null), []);
  return { view, connected, gone, error, offset, send, clearError };
}

export function useSecondsLeft(deadline: number | null, offset: number): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  return deadline === null ? 0 : Math.max(0, Math.ceil((deadline - (now + offset)) / 1000));
}
