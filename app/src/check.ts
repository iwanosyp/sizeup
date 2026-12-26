// When the crew must look at the point before going (docs/directions-first.md, "When
// directions start by themselves" and Check the point). Only an exact address tapped in the
// list, or a link with exact coordinates in Victoria, needs no check. Pure.
import type { Job } from './job.ts';
import { inVictoria, metres } from './location.ts';

export type Check = {
  text: string;
  /** How the point was found, in small print. */
  detail: string | null;
  /** A solid warning, not an outlined one. */
  stop?: boolean;
  /** No point yet: it has to be placed, and there is no Go. */
  place?: boolean;
};

/** Metres the crew has moved the point. */
export const movedBy = (j: Job) => (j.point && j.original ? metres(j.point, j.original) : 0);

export function checkPoint(j: Job): Check | null {
  const m = j.match, how = m?.how ?? null;
  if (!j.point) return m?.level === 'locality' ? { text: 'Only the suburb was found. Place the job.', detail: null, place: true } : null;
  if (!inVictoria(j.point)) return { text: 'Outside Victoria. Check it.', detail: null, stop: true };
  const moved = movedBy(j);
  if (moved >= 1) return { text: `Point moved ${moved < 1000 ? `${Math.round(moved)} m` : `${(moved / 1000).toFixed(1)} km`} by you. Check it.`, detail: null };
  if (j.source === 'map' || !j.original) return { text: 'You placed this point. Check it.', detail: null };
  if (m) {
    if (m.others.length) return { text: `This street is in ${m.others.length + 1} places. Check it.`, detail: how };
    if (m.level === 'road') return { text: 'Middle of the street. Check it.', detail: how };
    if (m.level === 'cross street') return { text: 'Corner. Check it.', detail: how };
    if (m.level === 'nearby number') return { text: 'Estimated point. Check it.', detail: how };
    // An exact address read out of other words, not tapped in the list.
    return j.source === 'typed' && !m.fromText ? null : { text: 'Address read from the job text. Check it.', detail: how };
  }
  if (j.source === 'clipboard') return { text: 'Pasted point. Check it.', detail: j.note };
  if (j.source === 'typed') return { text: 'Typed point. Check it.', detail: j.note };
  // A link to where a map was centred is not the place itself.
  return j.found.kind === 'point' && j.found.note ? { text: 'This point may not be exact. Check it.', detail: j.note } : null;
}
