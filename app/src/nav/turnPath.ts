// The lines that draw each turn, 48 by 48, for a road we drive on the left of. Pure, so a
// test can check that right goes right: a wrong arrow is a wrong turn.
import type { Turn } from './route.ts';

const LEFT = {
  left: 'M33 42 V26 Q33 18 25 18 H8 M18 7 L7 18 L18 29',
  'slight left': 'M32 42 V28 Q32 23 28 19 L13 8 M12 21 V7 H27',
  'sharp left': 'M33 42 V10 Q33 7 30 10 L12 30 M11 15 V31 H27',
};
const UP = 'M24 42 V8 M13 19 L24 7 L35 19';
/** Driving on the left, a U-turn goes round to the right. */
const U = 'M13 42 V18 Q13 7 23 7 Q33 7 33 18 V32 M43 23 L33 33 L23 23';
/** In at the bottom, clockwise. */
const ROUND = 'M24 45 V36 A12 12 0 1 1 36 24 M28 17 L36 25 L44 17';

/** The same lines, left for right. Knows M, L, Q (pairs), H and V. */
export function mirror(d: string): string {
  return d.replace(/([MLQHV])([^MLQHV]*)/g, (_all, cmd: string, rest: string) => {
    const n = rest.trim().split(/\s+/).map(Number);
    return `${cmd}${n.map((v, i) => (cmd === 'H' || (cmd !== 'V' && i % 2 === 0) ? 48 - v : v)).join(' ')} `;
  }).trim();
}

export function turnPath(turn: Exclude<Turn, 'arrive'>): string {
  switch (turn) {
    case 'left': case 'slight left': case 'sharp left': return LEFT[turn];
    case 'right': return mirror(LEFT.left);
    case 'slight right': return mirror(LEFT['slight left']);
    case 'sharp right': return mirror(LEFT['sharp left']);
    case 'u-turn': return U;
    case 'roundabout': return ROUND;
    case 'straight': return UP;
  }
}
