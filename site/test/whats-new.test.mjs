import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { blocked, nextVersion, onlyVersion, release, setVersion, today } from '../../scripts/whats-new.mjs';
import { PAGES } from '../pages.mjs';

const real = JSON.parse(readFileSync(new URL('../whats-new.json', import.meta.url), 'utf8'));
const line = (what) => ({ what, text: 'Made up.' });
const base = { waiting: [line('B')], releases: [{ version: '0.1.0', date: '2026-01-01', commit: 'aaaaaaa', changes: [line('A')] }] };

test("what's new is newest first, and every line has words", () => {
  const dates = real.releases.map((r) => r.date);
  assert.deepEqual(dates, [...dates].sort().reverse());
  // Everything up to 31 December 2026 called itself 0.1.0. Each release since has a version of its own.
  const since = real.releases.map((r) => r.version).filter((v) => v !== '0.1.0');
  assert.equal(new Set(since).size, since.length);
  for (const r of real.releases) {
    assert.match(r.date, /^\d{4}-\d\d-\d\d$/);
    assert.match(r.commit, /^[0-9a-f]{7,40}$/);
    assert.ok(r.changes.length, r.date);
  }
  for (const c of [...real.waiting, ...real.releases.flatMap((r) => r.changes)]) {
    assert.deepEqual(Object.keys(c), ['what', 'text']);
    assert.ok(c.what && !c.what.endsWith('.') && c.text.endsWith('.'), c.what);
  }
});

test('the page shows releases and never what is waiting', () => {
  const html = PAGES.find((p) => p.id === 'new').body();
  assert.ok(html.includes('31 December 2026'));
  assert.equal(html.match(/<li>/g).length, real.releases.flatMap((r) => r.changes).length);
});

test('a release moves the waiting lines under the next version, a second one that day too', () => {
  const one = release(base, { date: '2026-01-02', commit: 'bbbbbbb' });
  assert.deepEqual(one.waiting, []);
  assert.deepEqual(one.releases.map((r) => [r.version, r.date, r.commit, r.changes.map((c) => c.what)]), [['0.2.0', '2026-01-02', 'bbbbbbb', ['B']], ['0.1.0', '2026-01-01', 'aaaaaaa', ['A']]]);
  const two = release({ ...one, waiting: [line('Fixed: C')] }, { date: '2026-01-02', commit: 'ccccccc' });
  assert.deepEqual(two.releases.map((r) => r.version), ['0.2.1', '0.2.0', '0.1.0']);
});

test('something new moves the middle number, fixes alone the last, and never 1.0.0 by itself', () => {
  assert.equal(nextVersion('0.9.3', [line('Fixed: A'), line('B')]), '0.10.0');
  assert.equal(nextVersion('0.9.3', [line('Fixed: A')]), '0.9.4');
  assert.equal(release(base, { date: '2026-01-02', commit: 'b', version: '1.0.0' }).releases[0].version, '1.0.0');
  for (const version of ['0.1.0', '0.0.9', '1.0', 'v2.0.0']) assert.throws(() => release(base, { date: '2026-01-02', commit: 'b', version }), /later than 0\.1\.0/);
});

test('with nothing waiting, a release has to be called small', () => {
  const none = { ...base, waiting: [] };
  assert.throws(() => release(none, { date: '2026-01-02', commit: 'bbbbbbb' }), /Nothing is waiting/);
  const [r] = release(none, { date: '2026-01-02', commit: 'bbbbbbb', small: true }).releases;
  assert.deepEqual([r.version, r.changes[0].what], ['0.1.1', 'Small fixes']);
});

test('the version goes into the app, with the Android build number up by one', () => {
  for (const f of ['app/app.json', 'app/src/feedback.ts']) {
    const now = readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8'), then = setVersion(f, now, '99.8.7');
    assert.ok(then.includes('99.8.7'), f);
    assert.ok(onlyVersion(now, then), f);
    assert.ok(!onlyVersion(now, `${then}// more`), f);
    if (f.endsWith('.json')) assert.equal(JSON.parse(then).expo.android.versionCode, JSON.parse(now).expo.android.versionCode + 1);
  }
});

test('a build is stopped while lines wait, the app has changed with no entry, or the versions differ', () => {
  const none = { ...base, waiting: [] };
  assert.match(blocked(base, [], '0.1.0'), /1 waiting/);
  assert.match(blocked(none, ['app/src/a.ts'], '0.1.0'), /1 app files changed/);
  assert.match(blocked(none, [], '0.2.0'), /the app says 0\.2\.0/);
  assert.equal(blocked(none, [], '0.1.0'), null);
});

test('the day is the day in Victoria', () => {
  assert.equal(today(new Date('2026-12-30T20:26:00Z')), '2026-12-31');
});
