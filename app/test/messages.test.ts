// What counts as a change after a message is dismissed, and what Show me says (D95).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asDeployment, readDeployment, writeDeployment } from '../src/deployment.ts';
import { about, blockSig, kindOf, longer, openNow, placeOf, warningSig, without } from '../src/messages.ts';
import type { Block } from '../src/nav/way.ts';
import type { Closure } from '../src/roads.ts';
import type { Warning, WarningFeed } from '../src/warnings.ts';

const NOW = Date.parse('2026-12-24T10:00:00+11:00');
const w = (over: object = {}) => ({ id: '1', level: 'Watch and Act', what: 'Grass Fire', parts: [[[[144, -38], [144.1, -38], [144.1, -38.1], [144, -38]]]], updated: NOW, ...over }) as unknown as Warning;
const b = (over: Partial<Block> = {}): Block => ({ id: 'c1', at: 5000, text: 'Road closed', say: 'Road closed', road: 'Example Road', off: [{ lat: -38, lon: 144 }, { lat: -38.01, lon: 144 }, { lat: -38.02, lon: 144 }], ...over });
const closure = (over: Partial<Closure> = {}) => ({ id: '1', road: 'EXAMPLE ROAD', type: 'Crash', subtype: 'Fallen tree', status: 'Active', impact: 'Road closed', description: 'Use another road.', updated: '2026-12-24T09:12:00+11:00', at: [[144, -38], [144, -38.01]], ...over }) as Closure;

test('a warning reissued with only a new time or number is the same; a new level or area is a change', () => {
  assert.equal(warningSig(w()), warningSig(w({ id: '2', updated: NOW + 1 })));
  assert.notEqual(warningSig(w()), warningSig(w({ level: 'Emergency Warning' })));
  assert.notEqual(warningSig(w()), warningSig(w({ parts: [[[[144, -38], [144.2, -38], [144.1, -38.1], [144, -38]]]] })));
});

test('without: only what was dismissed goes, and nothing dismissed is the same feed', () => {
  const one = w(), two = w({ id: '3', level: 'Emergency Warning' }), f = { items: [one, two] } as unknown as WarningFeed;
  assert.equal(without(f, () => false), f);
  const left = without(f, (s) => s === warningSig(one))!;
  assert.ok(left.items.includes(two));
  assert.equal(without(null, () => true), null);
});

test('a road message: open at first and within 1 km, folded between; an update from DTP is a change, getting closer is not', () => {
  assert.equal(openNow(b(), 0, true), true);
  assert.equal(openNow(b(), 0, false), false);
  assert.equal(openNow(b(), 3999, false), false);
  assert.equal(openNow(b(), 4000, false), true);
  assert.equal(blockSig(b({ sig: 'x' })), blockSig(b({ sig: 'x', at: 100 })));
  assert.notEqual(blockSig(b({ sig: 'x' })), blockSig(b({ sig: 'y' })));
});

test('each kind has its sign', () => {
  const k = (id: string, text: string) => kindOf(b({ id, text }));
  assert.deepEqual([k('c1', 'Road closed'), k('c1', 'Lanes blocked'), k('s4', 'Seasonal closure, closed until 1 Nov'), k('r1h', 'Height limit 2.7 m'), k('p1l', 'Load limit 10 t'), k('f1', 'Ford'), k('i9', 'Grass fire'), k('sat', 'Satellite hotspots')],
    ['closed', 'hazard', 'closed', 'height', 'load', 'ford', 'fire', 'hotspot']);
});

test("Show me: a closure's facts, with DTP's words in quotes and both times", () => {
  const rows = Object.fromEntries(about(b(), { closure: closure({ direction: 'Both' }), incident: null, truck: null, now: NOW, read: NOW, pack: null }));
  assert.equal(rows.Why, 'Fallen tree');
  assert.equal(rows.Length, '1.1 km');
  assert.equal(rows.Direction, 'Both directions');
  assert.equal(rows['DTP says'], '"Use another road."');
  assert.match(rows.Updated, /, loaded \d\d:\d\d$/);
  assert.equal('Works hours' in rows, false);
  const old = about(b(), { closure: closure(), incident: null, truck: null, now: NOW, read: NOW, pack: null });
  assert.ok(!old.some(([k]) => k === 'Direction')); // the Worker doesn't send it yet: left out, not guessed
});

test("Show me: a limit beside the truck's own figure, and only when one is set", () => {
  const h = b({ id: 'r1h', text: 'Height limit 2.7 m' }), truck = { kind: 'heavy' as const, tonnes: 15, metres: 3.4 };
  const of = (t: typeof truck | null, x = h) => Object.fromEntries(about(x, { closure: null, incident: null, truck: t, now: NOW, read: null, pack: 'road data December 2026' }));
  assert.equal(of(truck)['Your truck'], '3.4 m high, as set in Settings');
  assert.equal(of(truck, b({ id: 'r1l', text: 'Load limit 10 t' }))['Your truck'], '15 t, as set in Settings');
  assert.equal('Your truck' in of(null), false);
  assert.equal(of(null).Source, 'Vicmap Transport, road data December 2026');
});

test('where it is: the closed length, or the middle of what the route keeps off', () => {
  assert.equal(placeOf(b(), closure(), null).line!.length, 2);
  assert.deepEqual(placeOf(b(), null, null), { line: null, at: { lat: -38.01, lon: 144 } });
});

test('how much longer the way round takes', () => {
  assert.deepEqual([longer(125), longer(-70), longer(20)], ['2 min longer', '1 min shorter', 'about the same time']);
});

test('dismissed warnings are kept with the deployment; a bad list is dropped, not the deployment', () => {
  const d = { v: 1, started: NOW, marks: [], water: [], gone: [] };
  const ok = asDeployment({ ...d, quieted: ['wabc'] });
  assert.ok(ok, 'made-up deployment should read');
  assert.deepEqual(ok.quieted, ['wabc']);
  assert.deepEqual(readDeployment(writeDeployment(ok))!.quieted, ['wabc']);
  assert.equal(asDeployment({ ...d, quieted: [1] })!.quieted, undefined);
  assert.equal(asDeployment(d)!.quieted, undefined);
});
