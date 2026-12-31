// Past deployments (N24, docs/deployment-history.md). Made-up places only; nothing from a page (G5).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMark, addNote, clearWater, type Deployment, markWater, moveMark, noteMark, removeMark, start } from '../src/deployment.ts';
import { deploymentStore, type Disk, FILE, PREV, TMP } from '../src/deploymentStore.ts';
import { canCarryOn, countOf, deleteLine, isEmpty, lineWords, type Past, placeOf, readPast, spanOf, timeline, writePast } from '../src/pastDeployment.ts';
import { pastFile, pastStore } from '../src/pastStore.ts';

const MIN = 60_000, HOUR = 60 * MIN;
const T0 = Date.UTC(2027, 0, 10, 2, 0); // 1 pm, 10 Jan 2027, Melbourne
const A = { lat: -37.5, lon: 144.6 }, B = { lat: -37.51, lon: 144.61 }, C = { lat: -37.52, lon: 144.62 };
const dam = { id: 9, kind: 'dam' as const, point: C };

function busy(): Deployment {
  let d = addMark(start(T0), 'staging', A, T0 + MIN, 'truck').after;
  d = addMark(d, 'front', B, T0 + 2 * MIN, 'placed').after;
  d = addMark(d, 'hazard', A, T0 + 3 * MIN, 'truck').after;
  d = moveMark(d, d.marks[2].id, C, T0 + 4 * MIN)!.after;
  d = addMark(d, 'staging', C, T0 + 5 * MIN, 'placed').after;
  d = markWater(d, dam, 'empty', T0 + 6 * MIN).after;
  d = markWater(d, dam, 'cant-use', T0 + 7 * MIN).after;
  d = removeMark(d, d.marks.find((m) => m.kind === 'hazard')!.id, T0 + 8 * MIN)!.after;
  return clearWater(d, dam, T0 + 9 * MIN)!.after;
}
const past = (d = busy()): Past => ({ v: 1, finished: T0 + 5 * HOUR, name: 'Wattle Creek', deployment: d });

/** A disk that stops dead at step `die`, like a flat battery, and stays dead. */
function memDisk(die = Infinity) {
  const files = new Map<string, string>();
  const st = { step: 0, die };
  const go = () => { if (st.step++ >= st.die) throw new Error('power lost'); };
  const disk: Disk = {
    async read(n) { return files.get(n) ?? null; },
    async write(n, t) { if (st.step === st.die) files.set(n, t.slice(0, t.length >> 1)); go(); files.set(n, t); },
    async move(a, b) { go(); if (!files.has(a)) return; if (files.delete(b)) go(); files.set(b, files.get(a)!); files.delete(a); },
    async list() { return [...files.keys()]; },
    async remove(n) { if (files.has(n)) { go(); files.delete(n); } },
  };
  return { disk, files, st };
}
const stores = (disk: Disk) => { const open = deploymentStore(disk); return { open, pasts: pastStore(disk, open) }; };

test('the timeline has everything marked, moved, changed and removed, in order', () => {
  const l = timeline(busy());
  assert.deepEqual(l.map((x) => [(x.at - T0) / MIN, x.words]), [
    [1, 'Staging marked'], [2, 'Fire front seen'], [3, 'Hazard marked'], [4, 'Hazard moved'], [5, 'Staging moved'],
    [6, 'Unverified dam marked empty'], [7, "Unverified dam marked can't use"], [8, 'Hazard removed'], [9, 'Unverified dam: note taken off'],
  ]);
  assert.deepEqual(l.filter((x) => x.still).map((x) => x.words), ['Fire front seen', 'Staging moved'], 'only these are on the final map');
  // Where each was at the time, not where it ended up.
  assert.deepEqual([l[0].point, l[2].point, l[3].point, l[7].point], [A, A, C, C]);
  assert.deepEqual(l.map((x) => x.end?.word ?? null), ['Moved', null, 'Moved', 'Removed', null, 'Changed', 'Removed', null, null]);
  assert.equal(new Set(l.map((x) => x.key)).size, l.length);
});

test('words always carry the day, and never an age', () => {
  const was = process.env.TZ;
  try {
    process.env.TZ = 'Australia/Melbourne';
    const l = timeline(busy());
    assert.deepEqual(lineWords(l[2], T0), ['10 Jan, 13:03. Marked at the truck.', 'Moved at 13:04.']);
    assert.deepEqual(lineWords(l[7], T0), ['10 Jan, 13:08.', 'This is where it was.']);
    assert.equal(spanOf(past(), T0), '10 Jan, 13:00 to 18:00');
    assert.equal(spanOf({ ...past(), finished: T0 + 24 * HOUR }, T0), '10 Jan, 13:00 to 11 Jan, 13:00');
    assert.equal(spanOf(past(), Date.UTC(2028, 5, 1)), '10 Jan 2027, 13:00 to 18:00');
  } finally { process.env.TZ = was; }
  assert.equal(countOf(busy()), '2 marks');
  assert.deepEqual(placeOf(busy()), C, 'named after Staging');
  assert.equal(placeOf(start(T0)), null);
});

test('deleting a line: a removal and what it removed go together', () => {
  const d = busy(), l = timeline(d), key = (w: string) => l.find((x) => x.words === w)!.key;
  for (const w of ['Hazard moved', 'Hazard removed']) {
    const r = deleteLine(d, key(w))!;
    assert.deepEqual(r.lines.map((x) => x.words), ['Hazard moved', 'Hazard removed']);
    assert.ok(!timeline(r.after).some((x) => x.words === 'Hazard removed' || x.words === 'Hazard moved'));
    assert.equal(timeline(r.after).length, l.length - 2);
  }
  const front = deleteLine(d, key('Fire front seen'))!;
  assert.equal(front.lines.length, 1);
  assert.ok(!front.after.marks.some((m) => m.kind === 'front'), 'off the map too');
  assert.equal(JSON.stringify(front.after).includes(String(B.lat)), false, 'its place is gone from the file');
  assert.equal(deleteLine(d, 'mark-99'), null);
});

test('a past file reads back whole, or not at all', () => {
  const p = past();
  assert.deepEqual(readPast(writePast(p)), p);
  assert.deepEqual(readPast(writePast({ ...p, name: null }))!.name, null);
  for (const spoil of [(o: any) => { o.v = 9; }, (o: any) => { delete o.finished; }, (o: any) => { o.name = 3; }, (o: any) => { o.deployment.marks[0].kind = 'x'; }, (o: any) => { delete o.deployment; }]) {
    const o = JSON.parse(writePast(p)); spoil(o);
    assert.equal(readPast(JSON.stringify(o)), null);
  }
  assert.equal(readPast('null'), null);
});

test('finishing keeps it and leaves nothing open; with nothing marked, nothing is kept', async () => {
  const { disk, files } = memDisk(), { open, pasts } = stores(disk);
  await open.save(start(T0)); await open.save(busy());
  assert.deepEqual(await pasts.finish('Wattle Creek', T0 + 5 * HOUR), { state: 'done', kept: true });
  assert.deepEqual([...files.keys()], [pastFile(T0)]);
  assert.deepEqual(await pasts.list(), [{ started: T0, past: past() }]);
  await open.save(start(T0 + HOUR));
  assert.deepEqual(await pasts.finish(null, T0 + 2 * HOUR), { state: 'done', kept: false });
  assert.deepEqual([...files.keys()], [pastFile(T0)]);
});

test('stopped at any step of finishing, nothing is lost, and finishing again puts it right', async () => {
  let died = 0;
  for (let die = 0; die < 30; die++) {
    const { disk, files, st } = memDisk();
    const one = stores(disk);
    await one.open.save(start(T0)); await one.open.save(busy());
    files.set(TMP, '{"half'); // left by an earlier save
    st.step = 0; st.die = die;
    const r = await one.pasts.finish('Wattle Creek', T0 + 5 * HOUR);
    st.die = Infinity; // started again
    if (r.state === 'done') { assert.equal(died, 5, 'stopped once at each: write, move, and three deletes'); return; }
    died++;
    const { open, pasts } = stores(disk), cur = await open.load(), list = await pasts.list();
    if (cur.state !== 'none') assert.deepEqual(cur, { state: 'open', deployment: busy(), note: null }, `step ${die}: open, whole and newest`);
    else assert.deepEqual(list, [{ started: T0, past: past() }], `step ${die}: kept`);
    assert.ok(list.every((k) => k.past), `step ${die}: no broken file listed`);
    if (cur.state === 'none') continue;
    assert.deepEqual(await pasts.finish('Wattle Creek', T0 + 5 * HOUR), { state: 'done', kept: true });
    assert.deepEqual([...files.keys()], [pastFile(T0)], `step ${die}: once, with nothing left over`);
    assert.deepEqual((await pasts.list())[0].past, past());
  }
  assert.fail('never finished');
});

test('stopped at any step of a rename, one whole copy is still there', async () => {
  for (let die = 0; die < 10; die++) {
    const { disk, files, st } = memDisk();
    files.set(pastFile(T0), writePast(past()));
    st.die = die;
    const ok = await stores(disk).pasts.save({ ...past(), name: 'Pine Flat' });
    st.die = Infinity;
    const list = await stores(disk).pasts.list();
    assert.equal(list.length, 1, `step ${die}`);
    assert.ok(list[0].past && ['Wattle Creek', 'Pine Flat'].includes(list[0].past.name!), `step ${die}`);
    if (ok) return;
  }
  assert.fail('never saved');
});

test('deleting leaves no file behind, a half-written one included, and says if one is left', async () => {
  const { disk, files } = memDisk();
  files.set(pastFile(T0), writePast(past())); files.set(`past-${T0}.tmp.json`, '{');
  files.set('settings.json', '{}');
  assert.equal(await stores(disk).pasts.remove(T0), true);
  assert.deepEqual([...files.keys()], ['settings.json']);
  files.set(pastFile(T0), writePast(past()));
  assert.equal(await stores({ ...disk, remove: async () => { throw new Error('io'); } }).pasts.remove(T0), false);
});

test('one that cannot be read is still listed, newest first, and other files never are', async () => {
  const { disk, files } = memDisk();
  files.set(pastFile(T0), 'broken'); files.set(pastFile(T0 + HOUR), writePast({ ...past(), deployment: { ...busy(), started: T0 + HOUR } }));
  files.set(FILE, 'x'); files.set(PREV, 'x'); files.set('settings.json', '{}');
  assert.deepEqual((await stores(disk).pasts.list()).map((k) => [k.started, !!k.past]), [[T0 + HOUR, true], [T0, false]]);
});

test('carrying on opens it as it was; never over an open one; stopped partway loses nothing', async () => {
  const { disk, files } = memDisk(), { open, pasts } = stores(disk);
  files.set(pastFile(T0), writePast(past()));
  await open.save(start(T0 + HOUR));
  assert.equal(await pasts.carryOn(T0), null);
  assert.ok(files.has(pastFile(T0)));
  await open.end();
  assert.deepEqual(await pasts.carryOn(T0), busy());
  assert.deepEqual([...files.keys()], [FILE]);
  for (let die = 0; die < 6; die++) {
    const m = memDisk(); m.files.set(pastFile(T0), writePast(past())); m.st.die = die;
    await stores(m.disk).pasts.carryOn(T0);
    m.st.die = Infinity;
    const s = stores(m.disk), cur = await s.open.load(), list = await s.pasts.list();
    assert.ok((cur.state === 'open' && cur.deployment.marks.length === 2) || list[0]?.past, `step ${die}`);
  }
  assert.equal(canCarryOn(past(), T0 + 28 * HOUR), true);
  assert.equal(canCarryOn(past(), T0 + 29 * HOUR), false);
});

test('N30: notes are kept and timed with the marks, and one can be deleted for good', () => {
  let d = addNote(start(T0), 'Fuel at the depot', T0 + MIN)!.after;
  assert.equal(isEmpty(d), false, 'notes alone are worth keeping');
  assert.equal(countOf(d), '1 note');
  assert.equal(placeOf(d), null);
  d = addMark(d, 'other', A, T0 + 2 * MIN, 'placed', 'Tree down').after;
  d = noteMark(d, d.marks[0].id, 'One lane open')!.after;
  const p = readPast(writePast(past(d)))!;
  assert.deepEqual(p.deployment, d);
  const l = timeline(p.deployment);
  assert.deepEqual(l.map((x) => [x.words, x.point]), [['Fuel at the depot', null], ['Tree down marked', A]]);
  assert.ok(lineWords(l[1], T0).includes('Your note: One lane open'));
  const gone = deleteLine(d, l[0].key)!;
  assert.deepEqual([gone.after.notes, gone.after.marks.length], [[], 1]);
});
