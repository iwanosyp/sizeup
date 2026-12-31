// One way in (D74): made-up roads, encoded as the packs store them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Road, Spot } from '../src/roads.ts';
import { wayIn } from '../src/wayIn.ts';

const A0 = -37.5, L0 = 144.5, NOW = new Date(2026, 11, 29);
const KM_LAT = 1 / 110.54;
let id = 1;
function road(name: string | null, pts: [number, number][], o: Partial<Road> = {}): Road {
  const b = new Uint8Array(pts.length * 8), v = new DataView(b.buffer);
  let x = 0, y = 0;
  pts.forEach(([lon, lat], i) => { const X = Math.round(lon * 1e6), Y = Math.round(lat * 1e6); v.setInt32(i * 8, X - x, true); v.setInt32(i * 8 + 4, Y - y, true); x = X; y = Y; });
  return { id: id++, name, class: 5, seal: 1, feature: 'road', close_md: null, open_md: null, load: null, height: null, line: b, ...o };
}
// Smith Road runs east to west through M, 6.6 km each way: on into the rest of the network.
const M: [number, number] = [L0, A0];
const W: [number, number] = [L0 - 0.075, A0], E: [number, number] = [L0 + 0.075, A0];
const smith = [road('SMITH ROAD', [W, M]), road('SMITH ROAD', [M, E])];
// Gully Lane goes 2.4 km south from M: 1.3 km sealed, then 1.1 km unsealed to its end D.
const G: [number, number] = [L0, A0 - 1.3 * KM_LAT], D: [number, number] = [L0, A0 - 2.4 * KM_LAT];
const gully = [road('GULLY LANE', [M, G]), road('GULLY LANE', [G, D], { seal: 2 })];
const job = { lat: D[1] + 0.0002, lon: D[0] + 0.0003 };

test('a dead end: one road in, how far from where, and how much is unsealed', () => {
  const w = wayIn(job, [...smith, ...gully], NOW)!;
  assert.equal(w.one, true);
  assert.equal(w.text, 'One road in. It is a no through road for 2.4 km from Smith Road, 1.1 km of it unsealed.');
  assert.deepEqual(w.line!.at(-1), M);
});

test('a second road out: more than one way in; a gate on it is named', () => {
  const back = road('BACK ROAD', [D, [L0 + 0.06, A0 - 2.4 * KM_LAT], [L0 + 0.06, A0 - 6 * KM_LAT]]);
  const w = wayIn(job, [...smith, ...gully, back], NOW)!;
  assert.deepEqual([w.one, w.text], [false, 'More than one way in, by the roads within 3.5 km.']);
  const gate: Spot = { id: 1, kind: 'gate', name: 'BACK ROAD', height: null, load: null, lon: L0 + 0.03, lat: D[1], updated: null };
  assert.equal(wayIn(job, [...smith, ...gully, back], NOW, [gate])!.text, 'More than one way in, by the roads within 3.5 km. A mapped gate or barrier is on one of them.');
});

test('a 4WD track out is not a second road, but is said; a seasonal track while closed is left out', () => {
  const track = road('FIRE TRACK', [D, [L0, A0 - 8 * KM_LAT]], { class: 7, seal: 2 });
  assert.equal(wayIn(job, [...smith, ...gully, track], NOW)!.text, 'One road in. It is a no through road for 2.4 km from Smith Road, 1.1 km of it unsealed. A 4WD track also joins.');
  const shut = road('WINTER ROAD', [D, [L0 + 0.06, A0 - 6 * KM_LAT]], { class: 6, close_md: '06-01', open_md: '11-01' });
  assert.equal(wayIn(job, [...smith, ...gully, shut], new Date(2026, 6, 15))!.one, true);
  assert.equal(wayIn(job, [...smith, ...gully, shut], NOW)!.one, false);
});

test('a loop at the end of a single road is still one road in; a job on the through road is not', () => {
  const loop = [road('LOOP', [D, [L0 + 0.004, D[1]], [L0 + 0.004, D[1] - 0.004], [L0, D[1] - 0.004]]), road('LOOP', [[L0, D[1] - 0.004], D])];
  assert.equal(wayIn(job, [...smith, ...gully, ...loop], NOW)!.one, true);
  assert.equal(wayIn({ lat: A0 + 0.0003, lon: L0 + 0.02 }, [...smith, ...gully], NOW)!.one, false);
});

test('a road that crosses another without a junction is not joined to it; no road near the job is no line', () => {
  // A road passing over Gully Lane at G's latitude, with no shared point there.
  const over = road('HIGHWAY', [[L0 - 0.06, A0 - 1.0 * KM_LAT - 0.0001], [L0 + 0.06, A0 - 1.0 * KM_LAT - 0.0001]]);
  assert.equal(wayIn(job, [...smith, ...gully, over], NOW)!.one, true);
  assert.equal(wayIn({ lat: A0 - 0.2, lon: L0 }, [...smith, ...gully], NOW), null);
});

test('a short dead end is not said: a court, or a driveway off the road', () => {
  const drive = road(null, [[L0 + 0.02, A0], [L0 + 0.02, A0 - 0.0015]]);
  const r = [road('SMITH ROAD', [W, [L0 + 0.02, A0]]), road('SMITH ROAD', [[L0 + 0.02, A0], E]), drive];
  assert.equal(wayIn({ lat: A0 - 0.0015, lon: L0 + 0.0201 }, r, NOW), null);
});

test('all of it unsealed is said so; an unnamed road it joins is not named', () => {
  const lane = road('DIRT LANE', [[L0 + 0.03, A0], [L0 + 0.03, A0 - 0.01]], { seal: 2 });
  const r = [road('UNNAMED', [W, [L0 + 0.03, A0]]), road('UNNAMED', [[L0 + 0.03, A0], E]), lane];
  assert.equal(wayIn({ lat: A0 - 0.01, lon: L0 + 0.03 }, r, NOW)!.text, 'One road in. It is a no through road for 1.1 km from the nearest through road, all unsealed.');
});

test('said on the Job page\'s Roads row and the job map\'s note only when it is one road in', async () => {
  const { roadsLine } = await import('../src/glance.ts');
  const { accessNote } = await import('../src/mapNotes.ts');
  const w = wayIn(job, [...smith, ...gully], NOW)!;
  const sum = { access: { name: 'GULLY LANE', text: 'Gully Lane: local road, unsealed', metres: 20 }, notes: [], gates: null, wayIn: w };
  assert.match(roadsLine(sum, [], NOW.getTime(), null, NOW.getTime()).small!, /^One road in\. It is a no through road for 2\.4 km from Smith Road/);
  assert.equal(accessNote(sum), 'Gully Lane: local road, unsealed. One road in. It is a no through road for 2.4 km from Smith Road, 1.1 km of it unsealed.');
  const many = { ...sum, access: { ...sum.access, text: 'Smith Road: local road, sealed' }, wayIn: { one: false, text: 'More than one way in, by the roads within 3.5 km.', line: null } };
  assert.equal(accessNote(many), null);
});
