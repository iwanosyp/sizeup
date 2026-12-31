// The job map's sums: opening zoom, label sides, and labels at the edge.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apart, DISC, smallMap, ACROSS_M, type Box, arrowAt, boundsOf, dropFor, LABEL_H, labelWidth, metresPer, placeLabels, startZoom, toScreen, viewOf } from '../src/mapView.ts';

const job = { lat: -38.2, lon: 144.6 }, size = { w: 390, h: 560 };
const at = (east: number, north: number) => ({ lat: job.lat + north / 111195, lon: job.lon + east / (111195 * Math.cos((job.lat * Math.PI) / 180)) });
const near = (a: number, b: number, by: number) => assert.ok(Math.abs(a - b) <= by, `${a} is not within ${by} of ${b}`);

test('it opens about 370 m across, or wide enough to see the nearest hydrant', () => {
  const z = startZoom(job, null, size);
  near(metresPer(job.lat, z) * size.w, ACROSS_M, 1);
  assert.equal(startZoom(job, at(50, 50), size), z);
  for (const h of [at(700, 0), at(0, -1500), at(-900, 900), at(9000, 0)]) {
    const zoom = startZoom(job, h, size), p = toScreen({ ...job, zoom }, size, h);
    assert.ok(zoom < z && p.x > 0 && p.x < size.w && p.y > 0 && p.y < size.h);
  }
});

test('places land where the map draws them, and the corners match', () => {
  const v = { ...job, zoom: 16 }, m = metresPer(job.lat, 16);
  const p = toScreen(v, size, at(100, 50));
  near(p.x, size.w / 2 + 100 / m, 0.5);
  near(p.y, size.h / 2 - 50 / m, 0.5);
  const [w, s, e, n] = boundsOf(v, size);
  const a = toScreen(v, size, { lat: n, lon: w }), b = toScreen(v, size, { lat: s, lon: e });
  near(a.x, 0, 0.01); near(a.y, 0, 0.01); near(b.x, size.w, 0.01); near(b.y, size.h, 0.01);
});

test('a turned map: places still land where the map draws them, and the box takes in the whole view', () => {
  const v = { ...job, zoom: 16, bearing: 90 }, m = metresPer(job.lat, 16);
  // East is at the top of the screen when the map is turned to 90.
  const p = toScreen(v, size, at(100, 0));
  near(p.x, size.w / 2, 0.5); near(p.y, size.h / 2 - 100 / m, 0.5);
  const q = toScreen(v, size, at(0, 100)); // north is to the left
  near(q.x, size.w / 2 - 100 / m, 0.5); near(q.y, size.h / 2, 0.5);
  for (const bearing of [0, 30, 90, 135, 300]) {
    const t = { ...v, bearing }, [w, s, e, n] = boundsOf(t, size);
    const inside = (x: { lat: number; lon: number }) => x.lat >= s - 1e-9 && x.lat <= n + 1e-9 && x.lon >= w - 1e-9 && x.lon <= e + 1e-9;
    // Every corner of the screen, put back on the map, is inside the box.
    for (const [x, y] of [[0, 0], [size.w, 0], [0, size.h], [size.w, size.h]]) {
      const dx = (x - size.w / 2) * m * 0.98, dy = (size.h / 2 - y) * m * 0.98, r = (bearing * Math.PI) / 180; // just inside, as at() is not quite Mercator
      assert.ok(inside(at(dx * Math.cos(r) + dy * Math.sin(r), -dx * Math.sin(r) + dy * Math.cos(r))), `corner ${x},${y} at ${bearing}`);
    }
  }
});

const hit = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
/** The box a placed label fills. */
function boxOf(v: { lat: number; lon: number; zoom: number }, h: { lat: number; lon: number; text: string }, l: ReturnType<typeof placeLabels>[number]): Box {
  const w = labelWidth(h.text), p = toScreen(v, size, h);
  if (!l.on) return { x0: l.x - w / 2, x1: l.x + w / 2, y0: l.y - LABEL_H / 2, y1: l.y + LABEL_H / 2 };
  const x = l.side === 'right' ? p.x + l.gap + w / 2 : l.side === 'left' ? p.x - l.gap - w / 2 : p.x;
  const y = l.side === 'below' ? p.y + l.gap + LABEL_H / 2 : l.side === 'above' ? p.y - l.gap - LABEL_H / 2 : p.y;
  return { x0: x - w / 2, x1: x + w / 2, y0: y - LABEL_H / 2, y1: y + LABEL_H / 2 };
}

test('labels keep off the pin and each other, all round the job', () => {
  const v = { ...job, zoom: startZoom(job, null, size) };
  const pin = { x0: size.w / 2 - 17, x1: size.w / 2 + 17, y0: size.h / 2 - 41, y1: size.h / 2 };
  for (let deg = 0; deg < 360; deg += 15) for (const m of [6, 20, 60, 120]) for (const by of [40, 180]) {
    const a = (deg * Math.PI) / 180, b = ((deg + by) * Math.PI) / 180;
    const hs = [{ ...at(m * Math.sin(a), m * Math.cos(a)), text: '12 m' }, { ...at((m + 8) * Math.sin(b), (m + 8) * Math.cos(b)), text: '113 m' }];
    const boxes = placeLabels(v, size, job, hs).map((l, i) => { assert.ok(l.on); return boxOf(v, hs[i], l); });
    assert.ok(!hit(boxes[0], pin) && !hit(boxes[1], pin), `on the pin at ${deg}, ${m} m`);
    assert.ok(!hit(boxes[0], boxes[1]), `on each other at ${deg}, ${m} m, ${by}`);
  }
});

test('a hydrant off the screen has its label at the edge it is past, with the arrow towards it, clear of what is there', () => {
  const v = { ...job, zoom: 17 }, corner: Box = { x0: 0, y0: 0, x1: 170, y1: 200 };
  const hs = [{ ...at(-2000, 1500), text: '2.5 km' }, { ...at(-2000, 1400), text: '2.4 km' }];
  const [a, b] = placeLabels(v, size, job, hs, [corner]);
  assert.ok(!a.on && !b.on);
  assert.ok(!hit(boxOf(v, hs[0], a), corner) && !hit(boxOf(v, hs[1], b), corner) && !hit(boxOf(v, hs[0], a), boxOf(v, hs[1], b)));
  assert.ok(a.angle > 270 && a.angle < 360);
  const [east] = placeLabels(v, size, job, [{ ...at(3000, 0), text: '3.1 km' }]);
  assert.ok(!east.on && east.x > size.w * 0.7);
  near(east.on ? 0 : east.angle, 90, 2);
});

test('the arrow sits outside the label whichever way it points', () => {
  for (let a = 0; a < 360; a += 5) {
    const { x, y } = arrowAt(a, 124);
    assert.ok(Math.abs(x) > 124 / 2 + 8 || Math.abs(y) > LABEL_H / 2 + 8);
    assert.ok(Math.abs(x) < 124 / 2 + 10 && Math.abs(y) < LABEL_H / 2 + 10);
  }
});

test('warnings in the corner never cover the pin, and the nearest hydrant still fits', () => {
  assert.equal(dropFor(150, size), 0);
  const small = { w: 390, h: 400 }, notes = 220, drop = dropFor(notes, small);
  for (const h of [null, at(0, -400), at(0, 400), at(500, 0)]) {
    const v = viewOf(job, startZoom(job, h, small, drop), drop);
    const pin = toScreen(v, small, job);
    assert.ok(pin.y - 45 > notes && pin.y < small.h, `pin at ${pin.y}`);
    if (h) { const p = toScreen(v, small, h); assert.ok(p.x > 0 && p.x < small.w && p.y > 0 && p.y < small.h); }
  }
});

test('with warnings in the corner, a hydrant beside the job still never has its label on the pin', () => {
  const small = { w: 390, h: 421 }, corner: Box = { x0: 0, y0: 0, x1: 390, y1: 217 }, drop = dropFor(217, small);
  for (let deg = 0; deg < 360; deg += 15) for (const m of [8, 20, 40, 80]) {
    const h = { ...at(m * Math.sin((deg * Math.PI) / 180), m * Math.cos((deg * Math.PI) / 180)), text: '40 m' };
    const v = viewOf(job, startZoom(job, h, small, drop), drop), pin = toScreen(v, small, job), p = toScreen(v, small, h);
    const [l] = placeLabels(v, small, job, [h], [corner]);
    assert.ok(l.on);
    const w = labelWidth(h.text), cx = l.side === 'right' ? p.x + l.gap + w / 2 : l.side === 'left' ? p.x - l.gap - w / 2 : p.x;
    const cy = l.side === 'below' ? p.y + l.gap + LABEL_H / 2 : l.side === 'above' ? p.y - l.gap - LABEL_H / 2 : p.y;
    const box = { x0: cx - w / 2, x1: cx + w / 2, y0: cy - LABEL_H / 2, y1: cy + LABEL_H / 2 };
    assert.ok(!hit(box, { x0: pin.x - 17, x1: pin.x + 17, y0: pin.y - 41, y1: pin.y }), `at ${deg}, ${m} m`);
  }
});

test('the small map: the job in the middle, hydrants where they are, numbers clear of the pin, far ones left out', () => {
  const s = { w: 144, h: 208 }, job = { lat: -38.17, lon: 144.57 };
  const m = (n: number, e: number) => ({ lat: job.lat + n / 111_320, lon: job.lon + e / (111_320 * Math.cos((job.lat * Math.PI) / 180)) });
  const near = smallMap(job, [m(5, 5), m(-60, 80)], s);
  assert.ok(near.marks.every(Boolean));
  const a = near.marks[0]!, pin = { x0: 58, x1: 86, y0: 72, y1: 107 };
  assert.ok(a.disc.x + DISC <= pin.x0 || a.disc.x - DISC >= pin.x1 || a.disc.y - DISC >= pin.y1 || a.disc.y + DISC <= pin.y0, JSON.stringify(a));
  assert.ok(near.marks[1]!.at.x > 72 && near.marks[1]!.at.y > 104); // south-east of the job
  const wide = smallMap(job, [m(900, 0), m(0, 9000)], s);
  assert.ok(wide.view.zoom < near.view.zoom);
  assert.ok(wide.marks[0]!.at.y >= 0 && wide.marks[0]!.at.y < 104);
  assert.equal(wide.marks[1], null); // 9 km away: not drawn at the edge as if it were close
});

test('Unverified rings that would sit on each other: the nearest kept, the rest wait for a closer zoom (V8)', () => {
  const v = { lat: -38.26, lon: 144.53, zoom: 14 }, s = { w: 400, h: 700 };
  const m = metresPer(v.lat, v.zoom); // metres a pixel
  const east = (px: number) => ({ lat: v.lat, lon: v.lon + (px * m) / (111_320 * Math.cos((v.lat * Math.PI) / 180)) });
  const pts = [east(0), east(30), east(200), east(40)];
  const { kept, others } = apart(pts, v, s);
  assert.deepEqual(kept, [pts[0], pts[2]]);
  assert.equal(others, 2);
  assert.equal(apart(pts, { ...v, zoom: 18 }, s).others, 0); // closer in, all four fit
});
