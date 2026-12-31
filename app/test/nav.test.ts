// Turn-by-turn logic, on real routes from spike S18's desk check.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { again, begin, type Fix, follow, pretend, type Progress, snap } from '../src/nav/follow.ts';
import { joined, parseRoute, phrase, type Route, sayDistance, showDistance } from '../src/nav/route.ts';
import { turnPath } from '../src/nav/turnPath.ts';
import { startFrom } from '../src/nav/start.ts';

const raw = JSON.parse(readFileSync(new URL('./routes.json', import.meta.url), 'utf8'));
const get = (n: number): Route => { const r = parseRoute(raw[n]); assert.ok(typeof r !== 'string'); return r as Route; };

function drive(r: Route, change: (f: Fix, s: number) => Fix = (f) => f, until = Infinity) {
  let p: Progress = begin(r, 0);
  const said = [{ s: 0, say: p.say!, p }];
  for (let s = 1; s < Math.min(until, r.time + 10); s++) {
    p = follow(r, p, change(pretend(r, s, s * 1000), s));
    if (p.say) said.push({ s, say: p.say, p });
    if (p.offRoute) break;
  }
  return { p, said };
}

test('reads a route: roundabouts are one step, with the exit', () => {
  const r = get(2);
  assert.deepEqual(r.steps.map((s) => [s.turn, s.exit, s.street]), [
    ['right', undefined, 'Eversley Street'], ['roundabout', 3, 'High Street'], ['roundabout', 2, 'Collins Street'],
    ['roundabout', 1, 'Portarlington Road'], ['left', undefined, 'Mcadams Lane'], ['arrive', undefined, ''],
  ]);
  assert.ok(Math.abs(r.length / 1000 - raw[2].trip.summary.length) < 0.05);
  assert.ok(Math.abs(r.time / raw[2].trip.summary.time - 1.25) < 0.02);
  assert.equal(phrase(r.steps[1]), 'at the roundabout, take the third exit into High Street');
});

test('a roundabout knows which way the route leaves it', () => {
  // In from the south, clockwise round a ring, out to the west, the north or the east.
  const enc = (ps: [number, number][]) => { let o = '', la = 0, lo = 0; const e = (v: number) => { let n = v < 0 ? ~(v << 1) : v << 1; while (n >= 32) { o += String.fromCharCode((32 | (n & 31)) + 63); n >>= 5; } o += String.fromCharCode(n + 63); };
    for (const [y, x] of ps) { const a = Math.round(y * 1e6), b = Math.round(x * 1e6); e(a - la); e(b - lo); la = a; lo = b; } return o; };
  const at = (e: number, n: number): [number, number] => [-38 + n / 110540, 144.5 + e / (111320 * Math.cos((38 * Math.PI) / 180))];
  const ring: [number, number][] = [[0, -10], [-10, 0], [0, 10], [10, 0]];
  for (const [n, want] of [[1, -90], [2, 0], [3, 90]] as const) {
    const [e, q] = ring[n], ps = [at(0, -200), ...ring.slice(0, n + 1).map(([x, y]) => at(x, y)), at(e * 20, q * 20)];
    const m = (type: number, b: number, c: number, more = {}) => ({ type, instruction: 'x.', street_names: ['Test Road'], begin_shape_index: b, end_shape_index: c, length: 0.1, time: 10, ...more });
    const r = parseRoute({ trip: { legs: [{ shape: enc(ps), maneuvers: [m(1, 0, 1), m(26, 1, 1 + n, { roundabout_exit_count: n }), m(27, 1 + n, 2 + n), m(4, 2 + n, 2 + n)] }] } }) as Route;
    assert.equal(r.steps[0].turn, 'roundabout'); assert.equal(r.steps[0].exit, n);
    assert.ok(Math.abs(r.steps[0].bend! - want) <= 2, `exit ${n}: ${r.steps[0].bend}`);
  }
});

test('leaving Wallington across the median is not called a U-turn', () => {
  const r = get(19);
  assert.equal(r.depart, 'Cross the median and turn right into Bellarine Highway');
  assert.equal(r.steps[0].street, 'Banks Road');
});

test('quick double turns are spoken together', () => {
  const r = get(18), i = r.steps.findIndex((s) => s.street === 'Manifold Road');
  assert.equal(joined(r, i)?.street, 'Andersons Road');
  assert.ok(drive(r).said.some((x) => /bear left into Manifold Road, then straight away bear right into Andersons Road/i.test(x.say)));
});

for (const n of [2, 11, 13, 18, 19]) {
  test(`trip ${n}: driven on the line, every turn is said before it, and it arrives`, () => {
    const r = get(n), { p, said } = drive(r);
    assert.ok(p.arrived); assert.equal(p.offRoute, false);
    assert.equal(said.filter((x) => /job/i.test(x.say) && x.p.arrived).length, 1);
    r.steps.forEach((s, i) => {
      if (s.turn === 'arrive') return;
      const before = said.filter((x) => x.p.along < s.at && x.say.toLowerCase().includes(phrase(s).toLowerCase()));
      assert.ok(before.length >= 1, `step ${i} ${phrase(s)} never said`);
    });
  });
}

test('no turn is spoken more than twice on its own', () => {
  const { said } = drive(get(13));
  const c = new Map<string, number>();
  for (const x of said) c.set(x.say.replace(/^In [^,]+, /, '').toLowerCase(), (c.get(x.say.replace(/^In [^,]+, /, '').toLowerCase()) ?? 0) + 1);
  assert.ok([...c.values()].every((v) => v <= 2), JSON.stringify([...c]));
});

test('GPS 20 m to the side stays on the route; 100 m off asks for a new one', () => {
  const r = get(13);
  const shift = (m: number, after = 0) => (f: Fix, s: number) => (s > after ? { ...f, accuracy: 10, point: { lat: f.point.lat + m / 110540, lon: f.point.lon + m / 87500 } } : f);
  assert.equal(drive(r, shift(14)).p.offRoute, false);
  const off = drive(r, shift(100, 60));
  assert.equal(off.p.offRoute, true);
  assert.ok(off.p.t < 70_000);
});

test('one bad fix, or a vague one, does not leave the route', () => {
  const r = get(13);
  const jump = (f: Fix, s: number) => (s % 30 === 0 ? { ...f, point: { lat: f.point.lat + 0.003, lon: f.point.lon } } : f);
  assert.equal(drive(r, jump).p.offRoute, false);
  const vague = (f: Fix, s: number) => (s > 40 && s < 60 ? { ...f, accuracy: 300, point: { lat: 0, lon: 0 } } : f);
  const v = drive(r, vague); assert.equal(v.p.offRoute, false); assert.ok(v.p.arrived);
});

test('driving the wrong way down the route asks for a new one', () => {
  const r = get(13), T = r.time / 2;
  let p = follow(r, begin(r, 0), pretend(r, 1, 1000));
  p = { ...p, along: snap(r, pretend(r, T, 0).point)!.along, t: 0 };
  for (let s = 1; s < 8 && !p.offRoute; s++) { const f = pretend(r, T - s, s * 1000); p = follow(r, p, { ...f, heading: (f.heading! + 180) % 360 }); }
  assert.equal(p.offRoute, true);
});

test('stopped: GPS wander does not move the truck back or repeat a turn', () => {
  const r = get(13); let { p } = drive(r, undefined, 100);
  const at = p.along;
  for (let s = 0; s < 60; s++) {
    const f = pretend(r, 99, 100_000 + s * 1000);
    p = follow(r, p, { ...f, speed: 0, heading: null, point: { lat: f.point.lat + (s % 2 ? 6 : -6) / 110540, lon: f.point.lon } });
    assert.ok(p.along >= at - 0.01); assert.equal(p.say, null);
  }
});

test('no route: says so', () => {
  assert.equal(parseRoute({ error_code: 442 }), 'No route found.');
  assert.equal(parseRoute(null), 'No route found.');
});

test('distances read like a person', () => {
  assert.equal(sayDistance(412), '400 metres'); assert.equal(sayDistance(1040), '1 kilometre'); assert.equal(sayDistance(2460), '2.5 kilometres');
  assert.equal(showDistance(414), '400 m'); assert.equal(showDistance(86), '90 m'); assert.equal(showDistance(12340), '12.3 km');
});

test('a job well off the road is not called reached', () => {
  const r0 = get(13), end = r0.points[r0.points.length - 1];
  const r = parseRoute(raw[13], { lat: end.lat + 300 / 110540, lon: end.lon }) as Route;
  const last = drive(r).said.at(-1)!.say;
  assert.match(last, /^The job is about 300 metres off the road/);
});

test('a truck at Wallington starts at the way out; elsewhere it starts where it is', () => {
  assert.deepEqual(startFrom({ lat: -38.21903, lon: 144.5282 }), { lat: -38.21903, lon: 144.52835 });
  assert.deepEqual(startFrom({ lat: -38.2, lon: 144.6 }), { lat: -38.2, lon: 144.6 });
});

test('the way to a hydrant says hydrant, not job', () => {
  const r = parseRoute(raw[13], undefined, 'the hydrant') as Route, { said } = drive(r);
  assert.match(said.at(-1)!.say, /hydrant/i);
  assert.ok(!said.some((x) => /job/i.test(x.say)));
});

test('turning directions on again part way says the next turn again, not the start', () => {
  const r = get(13), { p } = drive(r, undefined, 100);
  const q = again(r, p, 100_000);
  assert.equal(q.along, p.along);
  assert.ok(!(q.say ?? '').includes(r.depart));
  assert.ok(again(r, begin(r, 0), 0).say!.startsWith(r.depart));
});

test('every arrow points the way its words say', () => {
  // The arrow's point is the middle one of its last three; the way in is the first.
  const tip = (d: string) => {
    let x = 0, y = 0; const pts: [number, number][] = [];
    for (const [, c, rest] of d.matchAll(/([MLQHVA])([^MLQHVA]*)/g)) {
      const n = rest.trim().split(/\s+/).map(Number);
      if (c === 'H') x = n[0]; else if (c === 'V') y = n[0]; else { x = n[n.length - 2]; y = n[n.length - 1]; }
      pts.push([x, y]);
    }
    return { in: pts[0], out: pts[pts.length - 2] };
  };
  for (const t of ['left', 'slight left', 'sharp left'] as const) { const p = tip(turnPath(t)); assert.ok(p.out[0] < p.in[0], t); }
  for (const t of ['right', 'slight right', 'sharp right', 'u-turn'] as const) { const p = tip(turnPath(t)); assert.ok(p.out[0] > p.in[0], t); }
  assert.equal(tip(turnPath('straight')).out[0], 24);
  // A roundabout's arrow leaves the way the route does (D114).
  const out = (bend: number) => tip(turnPath('roundabout', bend)).out;
  assert.ok(out(-90)[0] < 10); assert.ok(out(90)[0] > 38); assert.deepEqual(out(0), [24, 3]); assert.ok(out(180)[1] > 24 && out(180)[0] > 24);
});

test('parked well off the road: it waits, joins when it gets there, and finds a new way if it goes elsewhere', () => {
  const r = get(13), [a, b] = r.points, t0 = 1000;
  const L = Math.hypot((b.lat - a.lat) * 110540, (b.lon - a.lon) * 87000), side = (m: number) => ({ lat: a.lat + ((b.lon - a.lon) * 87000 / L) * m / 110540, lon: a.lon - ((b.lat - a.lat) * 110540 / L) * m / 87000 });
  const fix = (point: { lat: number; lon: number }, s: number, speed = 0) => ({ ...pretend(r, 1, t0 + s * 1000), point, speed, heading: null, accuracy: 5 });
  const yard = side(80);
  let p = begin(r, t0, yard);
  assert.ok(p.away);
  for (let s = 1; s < 60; s++) { p = follow(r, p, fix(yard, s)); assert.ok(!p.offRoute && !p.say, `second ${s}`); }
  const joined = follow(r, p, fix(side(5), 61, 5));
  assert.ok(!joined.away && !joined.from && !joined.offRoute);
  for (let s = 61; s < 66; s++) p = follow(r, p, fix(side(80 + (s - 58) * 20), s, 15));
  assert.ok(p.offRoute, 'driven off the other way');
});
