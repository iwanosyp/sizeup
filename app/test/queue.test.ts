import assert from 'node:assert/strict';
import { test } from 'node:test';
import { downloadQueue, ORDER } from '../src/queue.ts';

const tick = () => new Promise((ok) => setTimeout(ok, 5));

test('P10: files asked for at once download one at a time, the rough state map before the routing engine', async () => {
  const q = downloadQueue(ORDER, 5), started: string[] = [], ends: Record<string, () => void> = {};
  for (const f of ['other.bin', 'sizeup-routing.wasm', 'state.pmtiles']) void q.turn(f).then((end) => { started.push(f); ends[f] = end; });
  await tick(); await tick();
  assert.deepEqual(started, ['state.pmtiles']); // gathered first, so the best of them starts
  for (const [done, next] of [['state.pmtiles', 'sizeup-routing.wasm'], ['sizeup-routing.wasm', 'other.bin']]) {
    ends[done](); await tick();
    assert.equal(started.at(-1), next);
  }
  assert.equal(started.length, 3);
});

test('P10: a download that ends twice frees its turn once, and a file not in the order goes last', async () => {
  const q = downloadQueue(ORDER, 5), started: string[] = [];
  const end = await q.turn('state.pmtiles');
  void q.turn('other.bin').then(() => started.push('other.bin'));
  const topo = q.turn('sizeup-routing.wasm').then((e) => { started.push('sizeup-routing.wasm'); return e; });
  await tick();
  assert.deepEqual(started, []);
  end(); end(); await tick();
  assert.deepEqual(started, ['sizeup-routing.wasm']); // one turn freed, so one starts
  (await topo)(); await tick();
  assert.deepEqual(started, ['sizeup-routing.wasm', 'other.bin']);
});
