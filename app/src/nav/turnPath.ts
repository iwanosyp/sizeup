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
/** In at the bottom, the ring, and out the way the route leaves it (D114): bend is degrees clockwise from straight on. */
function round(bend: number): string {
  // Kept off the way in, so a turn right back still shows its arrow.
  const a = (Math.max(-140, Math.min(140, bend)) * Math.PI) / 180, n = (v: number) => Math.round(v * 10) / 10;
  const at = (r: number, side = 0) => `${n(24 + r * Math.sin(a) + side * Math.cos(a))} ${n(24 - r * Math.cos(a) + side * Math.sin(a))}`;
  return `M24 45 V33 A9 9 0 1 1 24 15 A9 9 0 1 1 24 33 M${at(9)} L${at(21)} M${at(14, -7)} L${at(21)} L${at(14, 7)}`;
}

/** The same lines, left for right. Knows M, L, Q (pairs), H and V. */
export function mirror(d: string): string {
  return d.replace(/([MLQHV])([^MLQHV]*)/g, (_all, cmd: string, rest: string) => {
    const n = rest.trim().split(/\s+/).map(Number);
    return `${cmd}${n.map((v, i) => (cmd === 'H' || (cmd !== 'V' && i % 2 === 0) ? 48 - v : v)).join(' ')} `;
  }).trim();
}

export function turnPath(turn: Exclude<Turn, 'arrive'>, bend = 0): string {
  switch (turn) {
    case 'left': case 'slight left': case 'sharp left': return LEFT[turn];
    case 'right': return mirror(LEFT.left);
    case 'slight right': return mirror(LEFT['slight left']);
    case 'sharp right': return mirror(LEFT['sharp left']);
    case 'u-turn': return U;
    case 'roundabout': return round(bend);
    case 'straight': return UP;
  }
}
