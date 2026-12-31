// What is on the way, on a real route from spike S18 with made-up closures, limits and gates.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { offset, parseRoute, type Route } from '../src/nav/route.ts';
import { ahead, AVOID_MOST, backOn, type Block, blocksOn, blockText, fitAvoid, onRoute, sameWay, warn } from '../src/nav/way.ts';
import { pickVoice } from '../src/nav/pickVoice.ts';
import { checkTruck, tooMuch, typical } from '../src/truck.ts';
import type { Closure, ClosureSnapshot, Road, Spot } from '../src/roads.ts';

const raw = JSON.parse(readFileSync(new URL('./routes.json', import.meta.url), 'utf8'));
const r = parseRoute(raw[13]) as Route;
const NOW = new Date(2026, 11, 25);
/** The point some metres along the route, and one to the side of it. */
function at(m: number, side = 0) {
  const i = r.along.findIndex((v) => v >= m), a = r.points[i - 1], b = r.points[i], t = (m - r.along[i - 1]) / (r.along[i] - r.along[i - 1]);
  const [x, y] = offset(a, b), L = Math.hypot(x, y);
  return { lat: a.lat + t * (b.lat - a.lat) + (side * -x / L) / 110540, lon: a.lon + t * (b.lon - a.lon) + (side * y / L) / (111320 * Math.cos((a.lat * Math.PI) / 180)) };
}
const pack = (ps: { lat: number; lon: number }[]) => {
  const v = new DataView(new ArrayBuffer(ps.length * 8)); let x = 0, y = 0;
  ps.forEach((p, i) => { const X = Math.round(p.lon * 1e6), Y = Math.round(p.lat * 1e6); v.setInt32(i * 8, X - x, true); v.setInt32(i * 8 + 4, Y - y, true); x = X; y = Y; });
  return new Uint8Array(v.buffer);
};
const road = (id: number, ps: { lat: number; lon: number }[], more: Partial<Road> = {}): Road => ({ id, name: 'Test Road', class: 5, seal: 1, feature: 'road', close_md: null, open_md: null, load: null, height: null, line: pack(ps), ...more });
const spot = (id: number, kind: string, p: { lat: number; lon: number }, more: Partial<Spot> = {}): Spot => ({ id, kind, name: null, height: null, load: null, updated: null, ...p, ...more });
const closure = (id: string, ps: { lat: number; lon: number }[], more: Partial<Closure> = {}): Closure => ({ id, road: 'Test Road', type: null, subtype: null, status: 'Active', impact: 'Road closed', description: null, updated: null, at: ps.map((p) => [p.lon, p.lat]), ...more });
const snap = (...items: Closure[]): ClosureSnapshot => ({ format: 1, fetched: 0, source: 't', items });
/** A long enough straight on the route to put things on. */
const S = (() => { let best = 1; for (let i = 1; i < r.points.length; i++) if (r.along[i] - r.along[i - 1] > r.along[best] - r.along[best - 1]) best = i; return (r.along[best] + r.along[best - 1]) / 2; })();

test('a gate, ford and limit on the route are found, in order, with how far', () => {
  const got = blocksOn(r, [road(1, [at(S - 10), at(S + 10)], { feature: 'ford' })], [spot(2, 'gate', at(S + 60)), spot(3, 'tunnel', at(S - 60), { height: 2.7 })], null, NOW);
  assert.deepEqual(got.map((b) => b.text), ['Height limit 2.7 m', 'Ford', 'Gate']);
  assert.ok(Math.abs(got[0].at - (S - 60)) < 3);
  assert.equal(blockText(got[0], got[0].at - 800), 'Height limit 2.7 m in 800 m');
  assert.equal(blockText(got[0], got[0].at - 10), 'Height limit 2.7 m here');
});

test('a level crossing on the route is a quiet line, never spoken or gone round (D84)', () => {
  const [x] = blocksOn(r, [], [spot(4, 'level_crossing', at(S))], null, NOW);
  assert.equal(x.text, 'Level crossing');
  assert.equal(x.quiet, true);
  assert.equal(warn([x], x.at - 900, 5000, new Set()), null);
});

test('things beside the route, a limit trucks fit under, and roads only crossed, are left out', () => {
  assert.deepEqual(blocksOn(r, [road(1, [at(S, 60), at(S, -60)], { feature: 'ford' })], [spot(2, 'gate', at(S, 15)), spot(3, 'bridge', at(S), { height: 5.2 })], null, NOW), []);
});

test('a limit on the road underneath is not said on the road over it', () => {
  const under = road(1, [at(S, 60), at(S, -60)], { name: 'Under St' }), low = spot(2, 'tunnel', at(S), { name: 'Under St', height: 2.7 });
  assert.deepEqual(blocksOn(r, [under], [low], null, NOW), []);
  const along = road(3, [at(S - 60), at(S + 60)], { name: 'Under St' });
  assert.equal(blocksOn(r, [along], [low], null, NOW).length, 1);
  assert.equal(blocksOn(r, [], [low], null, NOW).length, 1); // not sure: say it
});

test('closures count when the route runs along them, not when it only passes the corner', () => {
  const on = blocksOn(r, [], [], snap(closure('a', [at(S - 100), at(S + 100)])), NOW);
  assert.equal(on.length, 1); assert.equal(on[0].text, 'Road closed'); assert.ok(on[0].off.length >= 2);
  assert.equal(blocksOn(r, [], [], snap(closure('b', [at(S), at(S, 200)])), NOW).length, 0);
  assert.equal(blocksOn(r, [], [], snap(closure('c', [at(S, 10)])), NOW).length, 1); // a single point beside the road
  assert.equal(blocksOn(r, [], [], snap(closure('d', [at(S)], { status: 'Inactive' })), NOW).length, 0);
  // D81: planned works say so, and go once their stint has ended.
  const p = closure('p', [at(S - 100), at(S + 100)], { impact: 'Road closed', planned: true, hours: '20:00 to 05:00', until: NOW.getTime() + 3600_000 });
  const [w] = blocksOn(r, [], [], snap(p), NOW);
  assert.equal(w.text, 'Road closed (planned works 20:00 to 05:00)');
  assert.equal(w.quiet, true);
  assert.equal(blocksOn(r, [], [], snap({ ...p, bridge: true }), NOW)[0].quiet, undefined);
  assert.equal(blocksOn(r, [], [], snap({ ...p, until: NOW.getTime() - 1 }), NOW).length, 0);
});

test('a track closed for the season is said only while it is closed', () => {
  const t = [road(1, [at(S - 100), at(S + 100)], { close_md: '06-15', open_md: '10-31' })];
  assert.equal(blocksOn(r, t, [], null, new Date(2026, 6, 1))[0].text, 'Closed until 31 Oct');
  assert.deepEqual(blocksOn(r, t, [], null, NOW), []);
});

test('the same underpass drawn as three points is one warning that keeps off all three', () => {
  const got = blocksOn(r, [], [1, 2, 3].map((i) => spot(i, 'tunnel', at(S + i * 20), { name: 'Test Road', height: 2.7 })), null, NOW);
  assert.equal(got.length, 1); assert.equal(got[0].off.length, 3);
});

test('warnings are said at 5 km and 1 km, not over a close turn, and stop once passed', () => {
  const b: Block = { id: 'x', at: 8000, text: 'Ford', say: 'Ford', road: 'Test Road', off: [] }, told = new Set<string>();
  assert.equal(warn([b], 0, 900, told), null);
  assert.equal(warn([b], 3100, 100, told), null); // a turn is close
  assert.equal(warn([b], 3100, 900, told), 'Ford in 4.9 kilometres, Test Road.');
  assert.equal(warn([b], 4000, 900, told), null);
  assert.equal(warn([b], 7200, 900, told), 'Ford in 800 metres, Test Road.');
  assert.equal(warn([b], 7500, 900, told), null);
  assert.equal(ahead([b], 8010).length, 1); assert.equal(ahead([b], 8100).length, 0);
});

test('the voice is one on the phone, Australian first', () => {
  const v = (identifier: string, language: string) => ({ identifier, language });
  assert.equal(pickVoice([v('en-au-x-aua-network', 'en-AU'), v('en-us-x-a-local', 'en-US'), v('en-au-x-aua-local', 'en_AU')])!.identifier, 'en-au-x-aua-local');
  assert.equal(pickVoice([v('en-au-x-aua-network', 'en-AU'), v('en-us-x-a-local', 'en-US')])!.identifier, 'en-us-x-a-local');
  assert.equal(pickVoice([v('fr-local', 'fr-FR')]), null);
});

test('D18: with a truck set, a limit it can\'t use is marked to keep off, and one it fits is only flagged', () => {
  const heavy = typical('heavy'); // 15 t, 3.4 m
  const spots = [spot(2, 'bridge', at(S - 60), { load: 10 }), spot(3, 'bridge', at(S + 60), { load: 20 }), spot(4, 'tunnel', at(S + 120), { height: 3.5 }), spot(5, 'tunnel', at(S + 180), { height: 4.2 })];
  const none = blocksOn(r, [], spots, null, NOW);
  assert.deepEqual(none.map((b) => [b.text, b.keep]), [['Load limit 10 t', undefined], ['Load limit 20 t', undefined], ['Height limit 3.5 m', undefined], ['Height limit 4.2 m', undefined]]);
  const got = blocksOn(r, [], spots, null, NOW, heavy);
  assert.deepEqual(got.map((b) => [b.text, b.keep]), [
    ['Load limit 10 t', 'Too heavy for it (truck 15 t)'], ['Load limit 20 t', undefined],
    ['Height limit 3.5 m', 'Too low for it (truck 3.4 m)'], ['Height limit 4.2 m', undefined]]);
  assert.deepEqual(blocksOn(r, [], spots, null, NOW, typical('light')).filter((b) => b.keep).map((b) => b.text), []); // 8 t, 3.0 m
});

test('D18: a road with a load limit is kept off along its length; closures are only flagged, truck or not', () => {
  const got = blocksOn(r, [road(1, [at(S - 40), at(S + 40)], { feature: 'bridge', load: 12 })], [], snap(closure('9', [at(S - 200), at(S - 100)])), NOW, typical('heavy'));
  assert.deepEqual(got.map((b) => [b.text, !!b.keep]), [['Road closed', false], ['Load limit 12 t', true]]);
});

test('the truck setting only keeps sensible numbers', () => {
  assert.equal(checkTruck(null), null);
  assert.equal(checkTruck({ kind: 'bus', tonnes: 5, metres: 3 }), null);
  assert.deepEqual(checkTruck({ kind: 'heavy', tonnes: 13.5, metres: 3.1 }), { kind: 'heavy', tonnes: 13.5, metres: 3.1 });
  assert.deepEqual(checkTruck({ kind: 'heavy', tonnes: NaN, metres: 40 }), typical('heavy'));
  assert.equal(tooMuch(null, 3, 2), null);
  assert.equal(tooMuch(typical('pumper'), null, 3.4), 'Too low for it (truck 3.3 m)'); // under 3.3 + 0.2
  assert.equal(tooMuch(typical('pumper'), null, 3.6), null);
});

test('go around it: the same way back is no way around, and crossing the road is not going along it', () => {
  const off = [at(1000, 12)];
  assert.ok(sameWay(r, r, off));
  assert.ok(sameWay(r, r, [at(900), at(1000), at(1100)]));
  const on = onRoute(r, off)[0], [x, y] = offset(on, at(1000));
  assert.ok(Math.hypot(x, y) < 8, 'kept off on the route itself, not on a road beside it');
  const line = (points: { lat: number; lon: number }[]): Route => ({ ...r, points, along: points.map((_, i) => i * 100) });
  assert.ok(!sameWay(r, line([at(1000, 300), at(1100, 300)]), off), 'another road');
  assert.ok(!sameWay(r, line([at(1000, 200), at(1000, -200)]), off), 'straight across');
  assert.ok(sameWay(r, line([at(950), at(1050)]), off), 'along it');
  assert.ok(!sameWay(r, r, [{ lat: 1, lon: 2 }]), 'nothing to go on: never said');
});

test('past 50 points to keep off, every place keeps some, spread along it, and a way back down one is no way round (X18)', () => {
  const place = (from: number, n: number) => Array.from({ length: n }, (_, i) => at(from + i * 10));
  const small = [place(1000, 1), place(2000, 40)];
  assert.equal(fitAvoid(small).length, 41, 'under the limit: all of them');
  const places = [place(1000, 1), place(2000, 40), place(3000, 40)], sent = fitAvoid(places);
  assert.ok(sent.length <= AVOID_MOST && sent.length >= AVOID_MOST - 2, String(sent.length));
  for (const p of places) assert.ok(p.some((x) => sent.includes(x)), 'none dropped whole');
  assert.ok(places[1].slice(0, 5).some((x) => sent.includes(x)) && places[1].slice(-5).some((x) => sent.includes(x)), 'both ends');
  assert.equal(fitAvoid(Array.from({ length: 60 }, (_, i) => place(1000 + i, 1))).length, AVOID_MOST);
  const elsewhere: Route = { ...r, points: [at(1000, 900), at(3500, 900)], along: [0, 2500] };
  assert.ok(backOn(elsewhere, r, places), 'the new route goes back down a road kept off before');
  assert.ok(!backOn(r, r, places), 'it was on it already');
  assert.ok(!backOn(elsewhere, r, small), 'the router was given every point');
});
