/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feedbackMailUrl, feedbackText, QUESTIONS, scrub, summaryLines, VERSION } from '../src/feedback.ts';

test('feedback carries answers and the version only unless summary is included', () => {
  const t = feedbackText({ point: 'Had to move the pin', water: 'Right' }, 'Wind change was spot on');
  assert.equal(t.split('\n')[0], `Sizeup feedback (test group), version ${VERSION}`);
  assert.match(t, /Was the pin in the right spot\? Had to move the pin/);
  assert.match(t, /Did you use Sizeup's directions\? not answered/);
  assert.match(t, /Comment: Wind change was spot on$/);
  assert.equal(t.split('\n').length, QUESTIONS.length + 2);
  const withSum = feedbackText({ point: 'Yes' }, '', { way: 'pasted', area: 'Drysdale', routeMetres: 8400, routeSeconds: 540, hydrants: 3, openSeconds: 600 });
  assert.match(withSum, /How it opened: pasted/);
  assert.match(withSum, /Area: Drysdale/);
  assert.match(withSum, /Route: 8\.4 km, about 9 min/);
  assert.match(withSum, /Hydrants found: 3/);
  assert.match(withSum, /Job open: 10 min/);
  assert.equal(summaryLines({ way: 'typed' }).length, 1);
  assert.match(feedbackMailUrl(t), /^mailto:support@sizeup\.au\?subject=/);
});

test('page-like details typed into the comment are taken out', () => {
  const c = scrub('Point was at -38.19406, 144.47178 for F2512345, caller on 0400 000 000 at 12 High St, also 03 5251 1234');
  for (const bad of ['38.19406', '144.47178', 'F2512345', '0400 000 000', '12 High St', '5251 1234']) assert.ok(!c.includes(bad), `${bad} left in: ${c}`);
  assert.match(c, /\[address\]/);
  assert.equal(scrub('All good, 3 trucks'), 'All good, 3 trucks');
});

test('the version shown is the app version', async () => {
  const { readFile } = await import('node:fs/promises');
  assert.equal(VERSION, JSON.parse(await readFile(new URL('../app.json', import.meta.url), 'utf8')).expo.version);
});

test('the Android build number is a whole number Play will take', async () => {
  const { readFile } = await import('node:fs/promises');
  const code = JSON.parse(await readFile(new URL('../app.json', import.meta.url), 'utf8')).expo.android.versionCode;
  assert.ok(Number.isInteger(code) && code >= 2 && code <= 2_100_000_000, `versionCode ${code}`);
});

test('permissions the app template and libraries ask for, and Sizeup does not need, are kept out', async () => {
  const { readFile } = await import('node:fs/promises');
  const blocked = JSON.parse(await readFile(new URL('../app.json', import.meta.url), 'utf8')).expo.android.blockedPermissions;
  for (const p of ['ACCESS_BACKGROUND_LOCATION', 'SYSTEM_ALERT_WINDOW', 'READ_EXTERNAL_STORAGE', 'WRITE_EXTERNAL_STORAGE']) assert.ok(blocked.includes(`android.permission.${p}`), p);
});
