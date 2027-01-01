// Strike team marks, step 1 (N17, docs/strike-team-plan.md): the deployment and its file.
// Made-up places only; nothing from a page (G5).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMark, ageOf, clearWater, leaveOutMarked, leftOpen, leftOutLine, markWater, moveMark, readDeployment, removeMark, setBrief, start, waterNote, writeDeployment, type Deployment, addNote, deleteNote, editNote, fadeOf, noteMark, lastActivity } from '../src/deployment.ts';
import { deploymentStore, FELL_BACK, FILE, PREV, TMP, type Disk } from '../src/deploymentStore.ts';

const T0 = Date.UTC(2027, 0, 10, 2, 0); // 1 pm, 10 Jan 2027, Melbourne
const MIN = 60_000;
const A = { lat: -37.5, lon: 144.6 }, B = { lat: -37.51, lon: 144.61 }, C = { lat: -37.52, lon: 144.62 };

/** A disk in memory that can be made to fail, or to stop dead part way, like a flat battery. */
function memDisk() {
  const files = new Map<string, string>();
  const fault = { write: null as null | 'fail' | 'half', moveFailsAt: -1, moves: 0 };
  const disk: Disk = {
    async read(name) { return files.has(name) ? files.get(name)! : null; },
    async write(name, text) {
      if (fault.write === 'fail') throw new Error('disk full');
      if (fault.write === 'half') { files.set(name, text.slice(0, Math.floor(text.length / 2))); throw new Error('power lost'); }
      files.set(name, text);
    },
    async move(from, to) {
      if (fault.moves++ === fault.moveFailsAt) throw new Error('power lost');
      if (!files.has(from)) return;
      files.set(to, files.get(from)!); files.delete(from);
    },
    async list() { return [...files.keys()]; },
    async remove(name) { files.delete(name); },
  };
  return { disk, files, fault };
}

function tenMarks(): Deployment {
  let d = start(T0);
  const kinds = ['fill', 'gate', 'hazard', 'front', 'flank', 'fill', 'hazard', 'gate', 'front', 'fill'] as const;
  kinds.forEach((k, i) => { d = addMark(d, k, { lat: -37.5 - i / 1000, lon: 144.6 }, T0 + i * MIN, i % 2 ? 'placed' : 'truck').after; });
  return d;
}

test('every change survives a reload', async () => {
  const { disk } = memDisk();
  let d = start(T0);
  const steps: ((d: Deployment) => Deployment)[] = [
    (d) => addMark(d, 'staging', A, T0 + MIN, 'truck').after,
    (d) => addMark(d, 'hazard', B, T0 + 2 * MIN, 'placed').after,
    (d) => moveMark(d, d.marks[1].id, C, T0 + 3 * MIN)!.after,
    (d) => markWater(d, { id: 4021, kind: 'dam', point: A }, 'empty', T0 + 4 * MIN).after,
    (d) => markWater(d, { id: 4021, kind: 'dam', point: A }, 'cant-use', T0 + 5 * MIN).after,
    (d) => removeMark(d, d.marks[0].id, T0 + 6 * MIN)!.after,
    (d) => clearWater(d, { id: 4021, kind: 'dam' }, T0 + 7 * MIN)!.after,
  ];
  for (const step of steps) {
    d = step(d);
    assert.equal(await deploymentStore(disk).save(d), true);
    // A fresh store, as after a restart.
    const back = await deploymentStore(disk).load();
    assert.deepEqual(back, { state: 'open', deployment: d, note: null });
  }
});

test('ten marks come back with their times (exit gate 1, on this side of the phone)', async () => {
  const { disk } = memDisk();
  const d = tenMarks();
  assert.equal(await deploymentStore(disk).save(d), true);
  const back = await deploymentStore(disk).load();
  assert.equal(back.state, 'open');
  if (back.state !== 'open') return;
  assert.equal(back.deployment.marks.length, 10);
  assert.deepEqual(back.deployment.marks.map((m) => m.at), d.marks.map((m) => m.at));
});

test('with nothing saved there is no deployment', async () => {
  assert.deepEqual(await deploymentStore(memDisk().disk).load(), { state: 'none' });
});

test('a half-written save leaves the last one in use', async () => {
  const { disk, fault } = memDisk();
  const store = deploymentStore(disk);
  const one = addMark(start(T0), 'staging', A, T0, 'truck').after;
  assert.equal(await store.save(one), true);
  fault.write = 'half';
  const two = addMark(one, 'hazard', B, T0 + MIN, 'truck').after;
  assert.equal(await store.save(two), false, 'the mark is not shown as saved');
  assert.deepEqual(await deploymentStore(disk).load(), { state: 'open', deployment: one, note: null });
});

test('a save cut off between its steps loses nothing', async () => {
  const one = addMark(start(T0), 'staging', A, T0, 'truck').after;
  const two = addMark(one, 'hazard', B, T0 + MIN, 'truck').after;
  // Stopped after moving the current file aside, before the new one took its place.
  const { disk, fault, files } = memDisk();
  assert.equal(await deploymentStore(disk).save(one), true);
  fault.moves = 0; fault.moveFailsAt = 1;
  assert.equal(await deploymentStore(disk).save(two), false);
  assert.equal(files.has(FILE), false);
  assert.deepEqual(await deploymentStore(disk).load(), { state: 'open', deployment: two, note: null });
  // The next save puts the files right.
  fault.moveFailsAt = -1;
  assert.equal(await deploymentStore(disk).save(two), true);
  assert.deepEqual([...files.keys()].sort(), [FILE, PREV].sort());
});

test('a broken file falls back to the one before, and says so', async () => {
  const { disk, files } = memDisk();
  const store = deploymentStore(disk);
  const one = addMark(start(T0), 'staging', A, T0, 'truck').after;
  const two = addMark(one, 'hazard', B, T0 + MIN, 'truck').after;
  await store.save(one); await store.save(two);
  for (const bad of ['{"v":1,"started":', '', 'null', '{"v":1,"started":1,"marks":[{"id":"x"}],"water":[]}', '{"v":2,"started":1,"marks":[],"water":[]}']) {
    files.set(FILE, bad);
    assert.deepEqual(await deploymentStore(disk).load(), { state: 'open', deployment: one, note: FELL_BACK }, bad);
  }
  // Saving again writes over the broken file and keeps the good one before.
  assert.equal(await deploymentStore(disk).save(two), true);
  assert.deepEqual(readDeployment(files.get(PREV)!), one);
  assert.deepEqual(await deploymentStore(disk).load(), { state: 'open', deployment: two, note: null });
});

test('if no file can be read it says so, and never starts again by itself', async () => {
  const { disk, files } = memDisk();
  files.set(FILE, 'not a deployment');
  files.set(PREV, '{"v":1');
  assert.deepEqual(await deploymentStore(disk).load(), { state: 'unreadable' });
  assert.equal(files.get(FILE), 'not a deployment', 'nothing is written over');
  // A disk that can't be read at all.
  const failing: Disk = { ...memDisk().disk, read: async () => { throw new Error('io'); } };
  assert.deepEqual(await deploymentStore(failing).load(), { state: 'unreadable' });
});

test('a failed write is reported', async () => {
  const { disk, fault } = memDisk();
  fault.write = 'fail';
  assert.equal(await deploymentStore(disk).save(start(T0)), false);
  // A write that says it worked but left something else on the disk.
  const liar: Disk = { ...memDisk().disk, write: async () => {} };
  assert.equal(await deploymentStore(liar).save(start(T0)), false);
});

test('saves happen in order, even when one is started before the last has finished', async () => {
  const { disk, files } = memDisk();
  const store = deploymentStore(disk);
  let d = start(T0);
  const all: Promise<boolean>[] = [];
  for (let i = 0; i < 5; i++) { d = addMark(d, 'fill', A, T0 + i, 'truck').after; all.push(store.save(d)); }
  assert.deepEqual(await Promise.all(all), [true, true, true, true, true]);
  assert.equal(readDeployment(files.get(FILE)!)!.marks.length, 5);
});

test('ending deletes both files, and the half one', async () => {
  const { disk, files } = memDisk();
  const store = deploymentStore(disk);
  await store.save(start(T0));
  await store.save(addMark(start(T0), 'staging', A, T0, 'truck').after);
  files.set(TMP, '{"v"');
  assert.equal(await store.end(), true);
  assert.equal(files.size, 0);
  assert.deepEqual(await store.load(), { state: 'none' });
  const stuck: Disk = { ...disk, remove: async () => { throw new Error('io'); } };
  files.set(FILE, writeDeployment(start(T0)));
  assert.equal(await deploymentStore(stuck).end(), false, 'a file left behind is reported');
});

test('the file holds only what the plan lists', () => {
  const one = markWater(addMark(start(T0), 'front', A, T0, 'truck').after, { id: 7, kind: 'hydrant', point: B }, 'empty', T0).after;
  const d = markWater(moveMark(one, one.marks[0].id, C, T0 + MIN)!.after, { id: 7, kind: 'hydrant', point: B }, 'cant-use', T0 + MIN).after;
  const kept = JSON.parse(writeDeployment(d));
  assert.deepEqual(Object.keys(kept).sort(), ['gone', 'marks', 'notes', 'started', 'v', 'water']);
  assert.deepEqual(Object.keys(kept.marks[0]).sort(), ['at', 'how', 'id', 'kind', 'point']);
  assert.deepEqual(Object.keys(kept.water[0]).sort(), ['at', 'id', 'kind', 'point', 'state']);
  assert.deepEqual(kept.gone.map((g: object) => Object.keys(g).sort()), [['at', 'was', 'what', 'why'], ['at', 'was', 'what', 'why']]);
  // With what the crew typed (N30): the name and note on a mark, and general notes.
  const typed = JSON.parse(writeDeployment(addNote(noteMark(addMark(start(T0), 'other', A, T0, 'placed', 'Tree down').after, `m${T0.toString(36)}`, 'x')!.after, 'y', T0)!.after));
  assert.deepEqual(Object.keys(typed.marks[0]).sort(), ['at', 'how', 'id', 'kind', 'name', 'note', 'point']);
  assert.deepEqual(Object.keys(typed.notes[0]).sort(), ['at', 'id', 'text']);
  // Anything else in a file is dropped on reading.
  const extra = JSON.parse(writeDeployment(d));
  extra.page = 'made-up page text'; extra.marks[0].words = 'x'; extra.gone[0].note = 'x'; extra.gone[0].was.words = 'x'; extra.gone[1].was.note = 'x';
  assert.deepEqual(readDeployment(JSON.stringify(extra)), d);
});

test('working, staging and strike team have one current mark; undo puts the old one back', () => {
  let d = start(T0);
  d = addMark(d, 'staging', A, T0, 'truck').after;
  d = addMark(d, 'hazard', A, T0, 'truck').after;
  const c = addMark(d, 'staging', B, T0 + MIN, 'placed');
  assert.equal(c.said, 'Staging moved here');
  assert.deepEqual(c.after.marks.filter((m) => m.kind === 'staging').map((m) => m.point), [B]);
  assert.equal(c.after.marks.length, 2);
  assert.equal(c.before, d, 'undo is the deployment as it was');
  // Others add up.
  const h = addMark(c.after, 'hazard', C, T0 + 2 * MIN, 'truck');
  assert.equal(h.after.marks.filter((m) => m.kind === 'hazard').length, 2);
  assert.equal(h.said, 'Hazard marked');
  // Two in the same millisecond get different ids.
  const twice = addMark(addMark(start(T0), 'gate', A, T0, 'truck').after, 'gate', B, T0, 'truck').after;
  assert.notEqual(twice.marks[0].id, twice.marks[1].id);
});

test('what was moved, replaced and removed is kept, in order, with when and why (N24)', () => {
  const dam = { id: 9, kind: 'dam' as const, point: B };
  let d = addMark(start(T0), 'staging', A, T0, 'truck').after;
  d = addMark(d, 'hazard', B, T0 + MIN, 'placed').after;
  const [staging, hazard] = d.marks;
  d = moveMark(d, hazard.id, C, T0 + 2 * MIN)!.after;
  const moved = d.marks.find((m) => m.id === hazard.id)!;
  d = addMark(d, 'staging', B, T0 + 3 * MIN, 'truck').after;
  d = removeMark(d, hazard.id, T0 + 4 * MIN)!.after;
  d = markWater(d, dam, 'empty', T0 + 5 * MIN).after;
  const empty = d.water[0];
  d = markWater(d, dam, 'cant-use', T0 + 6 * MIN).after;
  const cant = d.water[0];
  d = clearWater(d, dam, T0 + 7 * MIN)!.after;
  assert.deepEqual(d.gone, [
    { what: 'mark', was: hazard, why: 'moved', at: T0 + 2 * MIN },
    { what: 'mark', was: staging, why: 'replaced', at: T0 + 3 * MIN },
    { what: 'mark', was: moved, why: 'removed', at: T0 + 4 * MIN },
    { what: 'water', was: empty, why: 'replaced', at: T0 + 6 * MIN },
    { what: 'water', was: cant, why: 'removed', at: T0 + 7 * MIN },
  ]);
  // None of it is still on the map or in a nearest list.
  assert.deepEqual(d.marks.map((m) => m.point), [B]);
  assert.equal(leaveOutMarked([dam], d.water).left, 0);
  assert.deepEqual(readDeployment(writeDeployment(d)), d);
  // A mark made in the same millisecond as a removed one never takes its id.
  const again = addMark(d, 'hazard', A, T0 + MIN, 'truck').after;
  assert.notEqual(again.marks.at(-1)!.id, hazard.id);
  // One bad record and the file is refused whole, so the one before is used.
  for (const spoil of [(g: any) => { g.why = 'lost'; }, (g: any) => { delete g.at; }, (g: any) => { g.was.point = null; }, (g: any) => { g.what = 'water'; }]) {
    const bad = JSON.parse(writeDeployment(d)); spoil(bad.gone[0]);
    assert.equal(readDeployment(JSON.stringify(bad)), null);
  }
});

test('undo leaves nothing behind, for every kind of change (N24)', () => {
  const dam = { id: 9, kind: 'dam' as const, point: B };
  const d = markWater(addMark(start(T0), 'staging', A, T0, 'truck').after, dam, 'empty', T0).after;
  const at = T0 + MIN, text = writeDeployment(d);
  for (const c of [addMark(d, 'staging', B, at, 'truck'), addMark(d, 'gate', B, at, 'truck'), moveMark(d, d.marks[0].id, B, at)!, removeMark(d, d.marks[0].id, at)!, markWater(d, dam, 'cant-use', at), clearWater(d, dam, at)!]) {
    assert.notEqual(writeDeployment(c.after), text, c.said);
    assert.equal(writeDeployment(c.before), text, c.said);
  }
});

test('a deployment saved by the version before still opens, and the next save keeps it (N24)', async () => {
  const { disk, files } = memDisk();
  // As version 1 wrote it, word for word.
  files.set(FILE, `{"v":1,"started":${T0},"marks":[{"id":"mabc","kind":"staging","point":{"lat":-37.5,"lon":144.6},"at":${T0},"how":"truck"}],"water":[{"id":7,"kind":"hydrant","point":{"lat":-37.51,"lon":144.61},"state":"empty","at":${T0}}]}`);
  const back = await deploymentStore(disk).load();
  assert.equal(back.state, 'open');
  if (back.state !== 'open') return;
  assert.equal(back.note, null);
  assert.deepEqual([back.deployment.marks.length, back.deployment.water.length, back.deployment.gone], [1, 1, []]);
  const next = removeMark(back.deployment, 'mabc', T0 + MIN)!.after;
  assert.equal(await deploymentStore(disk).save(next), true);
  assert.deepEqual(await deploymentStore(disk).load(), { state: 'open', deployment: next, note: null });
  // The version 1 file is the one before, and still opens if the new one is broken.
  files.set(FILE, '{"v":2');
  assert.deepEqual(await deploymentStore(disk).load(), { state: 'open', deployment: back.deployment, note: FELL_BACK });
});

test('fire marks turn old at 10 minutes, the others at an hour', () => {
  const front = { kind: 'front' as const, at: T0 }, gate = { kind: 'gate' as const, at: T0 };
  assert.equal(ageOf(front, T0 + 9 * MIN).old, false);
  assert.equal(ageOf(front, T0 + 10 * MIN).old, true);
  assert.equal(ageOf(gate, T0 + 59 * MIN).old, false);
  assert.equal(ageOf(gate, T0 + 60 * MIN).old, true);
  assert.equal(ageOf(front, T0 + 4 * MIN).ago, '4 min ago');
});

test('with the clock gone backwards only the time shows, never a made-up age', () => {
  const was = process.env.TZ;
  try {
    process.env.TZ = 'Australia/Melbourne';
    const a = ageOf({ kind: 'staging', at: T0 }, T0 - 30 * MIN);
    assert.equal(a.ago, null);
    assert.equal(a.time, '13:00');
    assert.equal(a.old, true, 'with no age it is drawn as old');
    // A few seconds' difference is not the clock going backwards.
    assert.equal(ageOf({ kind: 'staging', at: T0 }, T0 - 5000).ago, 'just now');
  } finally { process.env.TZ = was; }
});

test('water marked empty is left out of the nearest lists, with a count; by kind as well as ID', () => {
  const list = [{ id: 1, kind: 'hydrant' as const }, { id: 2, kind: 'tank' as const }, { id: 3, kind: 'dam' as const }, { id: 4, kind: 'hydrant' as const }, { id: 1, kind: 'dam' as const }];
  let d = start(T0);
  assert.deepEqual(leaveOutMarked(list, null), { kept: list, left: 0 });
  assert.deepEqual(leaveOutMarked(list, d.water), { kept: list, left: 0 });
  d = markWater(d, { id: 1, kind: 'hydrant', point: A }, 'empty', T0).after;
  d = markWater(d, { id: 3, kind: 'dam', point: B }, 'cant-use', T0).after;
  d = markWater(d, { id: 99, kind: 'tank', point: C }, 'empty', T0).after; // not in this list
  const { kept, left } = leaveOutMarked(list, d.water);
  assert.deepEqual(kept.map((p) => `${p.kind}${p.id}`), ['tank2', 'hydrant4', 'dam1'], 'dam 1 is not hydrant 1');
  assert.equal(left, 2);
  assert.equal(leftOutLine(left), "2 you marked empty or can't use, not listed");
  assert.equal(leftOutLine(0), null);
  // Marking it again replaces the note; taking it off brings it back.
  d = markWater(d, { id: 1, kind: 'hydrant', point: A }, 'cant-use', T0 + MIN).after;
  assert.equal(d.water.filter((w) => w.id === 1).length, 1);
  assert.equal(waterNote(d.water, { id: 1, kind: 'hydrant' })!.state, 'cant-use');
  assert.equal(waterNote(d.water, { id: 1, kind: 'dam' }), null);
  d = clearWater(d, { id: 1, kind: 'hydrant' }, T0 + 2 * MIN)!.after;
  assert.equal(leaveOutMarked(list, d.water).left, 1);
  // A note with no kind, or an unknown one, is not a deployment.
  const bad = JSON.parse(writeDeployment(d)); delete bad.water[0].kind;
  assert.equal(readDeployment(JSON.stringify(bad)), null);
});

test('after 24 hours with nothing marked it asks, and never ends by itself', () => {
  let d = start(T0);
  assert.equal(leftOpen(d, T0 + 23 * 60 * MIN), false);
  assert.equal(leftOpen(d, T0 + 24 * 60 * MIN), true);
  d = addMark(d, 'fill', A, T0 + 20 * 60 * MIN, 'truck').after;
  assert.equal(leftOpen(d, T0 + 24 * 60 * MIN), false);
  assert.equal(leftOpen(d, T0 - 60 * MIN), false, 'a clock gone backwards does not ask');
  const e = start(T0), kept = T0 + 25 * 60 * MIN;
  assert.equal(leftOpen(e, kept + 23 * 60 * MIN, kept), false, 'not again within a day of the answer');
  assert.equal(leftOpen(e, kept + 24 * 60 * MIN, kept), true, 'again a day after it');
});

test('N30: a version 2 file opens with its marks and history, and no notes', () => {
  const m = `{"id":"mabc","kind":"staging","point":{"lat":-37.5,"lon":144.6},"at":${T0},"how":"truck"}`;
  const d = readDeployment(`{"v":2,"started":${T0},"marks":[${m}],"water":[],"gone":[{"what":"mark","was":${m},"why":"moved","at":${T0 + MIN}}]}`)!;
  assert.deepEqual([d.v, d.marks.length, d.gone.length, d.notes], [3, 1, 1, []]);
  assert.deepEqual(readDeployment(writeDeployment(d)), d);
});

test('N30: names and notes come back from the file; a file with half of one is refused', () => {
  let d = addMark(start(T0), 'other', A, T0, 'placed', 'Tree down').after;
  d = noteMark(d, d.marks[0].id, ' One lane open ')!.after;
  d = addNote(d, 'Sector is on channel 62.', T0 + MIN)!.after;
  assert.deepEqual(readDeployment(writeDeployment(d)), d);
  assert.deepEqual([d.marks[0].note, d.marks[0].at], ['One lane open', T0], 'a note never makes the mark look newer');
  const text = writeDeployment(d);
  assert.equal(readDeployment(text.replace('"name":"Tree down",', '')), null);
  assert.equal(readDeployment(text.replace('"text":"Sector is on channel 62."', '"text":7')), null);
});

test('N30: general notes are added, edited and deleted for good; an empty one is never kept', () => {
  assert.equal(addNote(start(T0), '   ', T0), null);
  let d = addNote(addNote(start(T0), 'Fuel at the depot', T0)!.after, 'Crew change 19:00', T0)!.after;
  const [a, b] = d.notes;
  assert.notEqual(a.id, b.id);
  assert.equal(editNote(d, a.id, ' '), null);
  d = editNote(d, a.id, 'Fuel until 21:00', )!.after;
  assert.deepEqual(d.notes[0], { id: a.id, at: T0, text: 'Fuel until 21:00' });
  d = deleteNote(d, a.id)!.after;
  assert.deepEqual(d.notes, [b]);
  assert.doesNotMatch(writeDeployment(d), /Fuel/);
  assert.equal(lastActivity(addNote(d, 'x', T0 + 9 * MIN)!.after), T0 + 9 * MIN);
});

test('N30: a mark keeps its name and note when moved, and a note taken off is not left on the old spot', () => {
  let d = addMark(start(T0), 'other', A, T0, 'placed', 'Tree down').after;
  const id = d.marks[0].id;
  d = moveMark(noteMark(d, id, 'Ask for the owner')!.after, id, B, T0 + MIN)!.after;
  assert.deepEqual([d.marks[0].name, d.marks[0].note], ['Tree down', 'Ask for the owner']);
  assert.doesNotMatch(writeDeployment(noteMark(d, id, '')!.after), /owner/);
});

test('N30: one Meeting point, like Staging: a new one replaces the old', () => {
  const c = addMark(addMark(start(T0), 'meet', A, T0, 'placed').after, 'meet', B, T0 + MIN, 'placed');
  assert.deepEqual(c.after.marks.map((m) => m.point), [B]);
  assert.equal(c.after.gone[0].why, 'replaced');
  assert.equal(c.before.marks.length, 1);
});

test('N30: a mark fades a third of the way to old, fire marks sooner', () => {
  const at = (kind: 'gate' | 'front', m: number) => fadeOf({ kind, at: T0 }, T0 + m * MIN);
  assert.deepEqual([at('gate', 0), at('gate', 19), at('gate', 20), at('gate', 59), at('gate', 60)], ['recent', 'recent', 'fading', 'fading', 'old']);
  assert.deepEqual([at('front', 3), at('front', 4), at('front', 10)], ['recent', 'fading', 'old']);
  assert.equal(fadeOf({ kind: 'gate', at: T0 }, T0 - 30 * MIN), 'old', 'with the clock behind, never recent');
});

test('taking a mark off counts as something done, so it does not ask if the deployment is still going (X23)', () => {
  const d = addMark(start(T0), 'fill', A, T0 + MIN, 'truck').after;
  assert.equal(lastActivity(removeMark(d, d.marks[0].id, T0 + 23 * 60 * MIN)!.after), T0 + 23 * 60 * MIN);
});

test('B20: deployment brief fields round-trip and clear cleanly', () => {
  let d = setBrief(setBrief(start(T0), 'radio', '  Fireground 14 '), 'sector', 'Sector B');
  assert.deepEqual(readDeployment(writeDeployment(d))?.brief, { radio: 'Fireground 14', sector: 'Sector B' });
  d = setBrief(setBrief(d, 'radio', ''), 'sector', '   ');
  assert.equal(d.brief, undefined);
  assert.equal(readDeployment(writeDeployment(d))?.brief, undefined);
});
