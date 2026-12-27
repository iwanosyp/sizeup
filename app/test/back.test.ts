// The browser build's Back (web/back.ts), against a made-up browser history.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const on: Record<string, (() => void)[]> = {};
const fire = (name: string) => on[name]?.forEach((f) => f());
let entries: unknown[] = ['elsewhere', null], at = 1;
const go = (n: number) => { if (at + n < 0 || at + n >= entries.length) return; at += n; if (at > 0) fire('popstate'); };
Object.defineProperty(globalThis, 'addEventListener', { configurable: true, value: (n: string, f: () => void) => { (on[n] ??= []).push(f); } });
Object.defineProperty(globalThis, 'history', { configurable: true, value: {
  get state() { return entries[at]; },
  pushState: (s: unknown) => { entries = [...entries.slice(0, at + 1), s]; at++; },
  forward: () => go(1), back: () => go(-1),
} });

test('Back asks the app, last to listen first, and leaves only when nothing answers', async () => {
  const { default: BackHandler } = await import('../web/back.ts');
  const said: string[] = [];
  let job = true;
  BackHandler.addEventListener('hardwareBackPress', () => { if (!job) return false; said.push('job'); return true; });
  assert.equal(entries.length, 2, 'nothing added before a tap');
  fire('pointerup'); fire('pointerup');
  assert.equal(entries.length, 3, 'one spare entry, however many taps');
  const menu = BackHandler.addEventListener('hardwareBackPress', () => { said.push('menu'); return true; });
  go(-1);
  assert.deepEqual(said, ['menu']);
  menu.remove();
  go(-1); go(-1); // twice with no tap between
  assert.deepEqual(said, ['menu', 'job', 'job']);
  assert.equal(entries.length, 3);
  assert.equal(at, 2);
  job = false;
  go(-1);
  assert.equal(at, 0, 'left the page');
});
