// Where a district's number goes on the map of districts: as near its middle as leaves clear ground
// round the number. The average of an outline's points won't do: a coast has far more of them than a
// straight border, so it pulled the numbers to the water.
type XY = number[];

const area = (r: XY[]) => r.reduce((a, [x, y], i) => { const [p, q] = r[(i + 1) % r.length]; return a + (x * q - p * y) / 2; }, 0);
const inside = (rs: XY[][], x: number, y: number) => {
  let yes = false;
  for (const r of rs) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ax, ay] = r[i], [bx, by] = r[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) yes = !yes;
  }
  return yes;
};
/** From the point to the nearest edge. */
const clear = (rs: XY[][], x: number, y: number) => {
  let best = Infinity;
  for (const r of rs) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ax, ay] = r[j], dx = r[i][0] - ax, dy = r[i][1] - ay, l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
    best = Math.min(best, (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2);
  }
  return Math.sqrt(best);
};

const STEPS = 28;
/** The middle of a number on this shape, and how much room it has there: `room` is half the height of the
 *  tallest label, `wide` times as wide as it is high, that stays inside. `enough` is the room it wants. */
export function labelSpot(rings: XY[][], wide: number, enough: number): { at: [number, number]; room: number } {
  // Squeezed sideways by the label's shape, so a plain distance measures room for the label.
  const rs = rings.map((r) => r.map(([x, y]) => [x / wide, y]));
  const big = rs.reduce((a, r) => (Math.abs(area(r)) > Math.abs(area(a)) ? r : a), rs[0]);
  const A = area(big), mid = [0, 0];
  big.forEach(([x, y], i) => { const [p, q] = big[(i + 1) % big.length], f = (x * q - p * y) / (6 * A); mid[0] += (x + p) * f; mid[1] += (y + q) * f; });
  const xs = big.map((p) => p[0]), ys = big.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), sx = (Math.max(...xs) - x0) / STEPS, sy = (Math.max(...ys) - y0) / STEPS;
  const spots = [mid, ...Array.from({ length: STEPS * STEPS }, (_, i) => [x0 + ((i % STEPS) + 0.5) * sx, y0 + (Math.floor(i / STEPS) + 0.5) * sy])]
    .filter(([x, y]) => inside(rs, x, y)).map(([x, y]) => ({ x, y, room: clear(rs, x, y) }));
  const most = Math.max(...spots.map((s) => s.room)), want = Math.min(enough, most * 0.95);
  const off = (s: { x: number; y: number }) => ((s.x - mid[0]) * wide) ** 2 + (s.y - mid[1]) ** 2;
  const best = spots.filter((s) => s.room >= want).reduce((a, s) => (off(s) < off(a) ? s : a));
  return { at: [best.x * wide, best.y], room: best.room };
}
