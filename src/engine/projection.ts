import { partners } from './engine';
import type { Body, Contact, Cure, GameResult, GameState, Lang, Look, Outcome, Phase, SeatKind } from './types';

export type Viewer = { role: 'player'; seatId: string } | { role: 'host' } | { role: 'spectator' } | { role: 'tv' };

export interface SeatView {
  id: string;
  name: string;
  kind: SeatKind;
  look: Look;
  out: boolean;
  /** Has had the contact this round requires. Public: it is what people in the room can see. */
  safe: boolean;
}

export interface You {
  seatId: string;
  out: boolean;
  zombie: boolean;
  original: boolean;
  points: number;
  syringe: boolean;
  cureUntil: number | null;
  code: string;
  last: { what: Outcome; who: string | null; n: number } | null;
  /** Seats you can still touch. */
  open: string[];
  asking: string | null;
  askedBy: string[];
}

export interface Reveal {
  bodies: Record<string, { zombie: boolean; original: boolean; points: number; turned: Body['turned'] }>;
  contacts: Contact[];
  cures: Cure[];
  missed: { round: number; id: string }[];
}

export interface GameView {
  phase: Phase;
  lang: Lang;
  agentSeatsAllowed: boolean;
  minutes: number;
  round: number;
  deadline: number | null;
  seats: SeatView[];
  reports: { humans: number; zombies: number }[];
  you: You | null;
  result: GameResult | null;
  /** Everything, once the game is over. */
  reveal: Reveal | null;
}

/** The only way state leaves the server. Who is a zombie stays with its owner until the game ends. */
export function project(s: GameState, viewer: Viewer): GameView {
  const id = viewer.role === 'player' && s.seats.some((x) => x.id === viewer.seatId) ? viewer.seatId : null;
  const b = id ? s.bodies[id] : undefined;
  return {
    phase: s.phase,
    lang: s.lang,
    agentSeatsAllowed: s.agentSeatsAllowed,
    minutes: s.minutes,
    round: s.round,
    deadline: s.deadline,
    seats: s.seats.map((x) => ({ id: x.id, name: x.name, kind: x.kind, look: x.look, out: s.bodies[x.id]?.out ?? false, safe: s.bodies[x.id]?.touchedThisRound ?? false })),
    reports: s.reports.map((r) => ({ ...r })),
    you: id
      ? {
          seatId: id,
          out: b?.out ?? false,
          zombie: b?.zombie ?? false,
          original: b?.original ?? false,
          points: b?.points ?? 0,
          syringe: b?.syringe ?? true,
          cureUntil: b?.cureUntil ?? null,
          code: b?.code ?? '',
          last: b?.last ? { ...b.last } : null,
          open: b ? partners(s, id) : [],
          asking: s.requests.find((r) => r.from === id)?.to ?? null,
          askedBy: s.requests.filter((r) => r.to === id).map((r) => r.from),
        }
      : null,
    result: s.result ? structuredClone(s.result) : null,
    reveal:
      s.phase === 'over'
        ? {
            bodies: Object.fromEntries(Object.entries(s.bodies).map(([k, x]) => [k, { zombie: x.zombie, original: x.original, points: x.points, turned: x.turned }])),
            contacts: structuredClone(s.contacts),
            cures: structuredClone(s.cures),
            missed: structuredClone(s.missed),
          }
        : null,
  };
}
