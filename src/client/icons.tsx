import type { ReactNode } from 'react';

const PATHS = {
  syringe: (
    <><path d="m17 2 5 5M19.500 4.500l-3 3M13 5l6 6M14.500 6.500l-8.200 8.200a2 2 0 0 0-.6 1.400V18.300h2.200a2 2 0 0 0 1.400-.6l8.200-8.200M5.700 18.300 2 22M11.500 9.500l1.700 1.700M9 12l1.700 1.700"/><path d="m8 13.500 3.500 3-2.800 1.800H6.200V16z" fill="currentColor" stroke="none" opacity=".55"/></>
  ),
  human: (
    <><path d="M12 3a5 5 0 0 1 5 5v2.500a5 5 0 0 1-10 0V8a5 5 0 0 1 5-5zM3.500 21c.8-3.300 4-4.800 8.500-4.800s7.700 1.500 8.500 4.800"/></>
  ),
  zombie: (
    <><path d="M12 2.500c4.700 0 7.500 3 7.500 7.200 0 2.700-1 4.200-2.500 5.300v4.500l-2 2H9l-2-2V15c-1.500-1.100-2.500-2.600-2.500-5.300 0-4.200 2.800-7.200 7.500-7.200zM9 17.500h6M10.500 16v3M13.500 16v3M13 3l-1.500 2.500L13 7"/><circle cx="9" cy="10.500" r="1.600" fill="currentColor"/><path d="m14 9.500 2.400 2.400M16.400 9.500 14 11.900"/></>
  ),
  hand: (
    <><path d="M8 13V5.500a1.500 1.500 0 0 1 3 0V11V4a1.500 1.500 0 0 1 3 0v7V5.500a1.500 1.500 0 0 1 3 0V14c0 4.500-2.300 7.500-6 7.500-2.800 0-4.300-1.300-5.600-3.700L3.300 14a1.500 1.500 0 0 1 2.600-1.500L8 15"/></>
  ),
  eye: (
    <><path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="3"/></>
  ),
  ok: (
    <><path d="m4.500 12.500 5 5 10-11"/></>
  ),
  cup: (
    <path d="M8 4h8v6a4 4 0 0 1-8 0zM8 5H4.500c0 3.500 1.500 5 3.500 5M16 5h3.500c0 3.500-1.500 5-3.500 5M12 14v4M8.500 20h7" />
  ),
  scan: <path d="M4 8.500V4h4.500M15.500 4H20v4.500M20 15.500V20h-4.500M8.500 20H4v-4.500M4 12h16" />,
  qr: <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.500v2.500H14zM20 14v2M17.500 20H20v-1.500M14 20h.500" />,
  tv: <path d="M3 5h18v12H3zM8.500 20.500h7" />,
  wait: (
    <><circle cx="12" cy="12" r="8.500" /><path d="M12 7.500V12l3 2" /></>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;
export const Icon = ({ name, className }: { name: IconName; className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>{PATHS[name]}</svg>
);
