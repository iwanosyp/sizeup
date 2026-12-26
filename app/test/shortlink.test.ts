/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveShortLink } from '../src/shortlink.ts';

const fake = (url: string, body = '', fail = false) =>
  (async () => { if (fail) throw new Error('offline'); return { url, text: async () => body } as Response; }) as typeof fetch;

test('redirect to a full Google Maps link', async () => {
  const r = await resolveShortLink('https://maps.app.goo.gl/x', 1000, fake('https://www.google.com/maps/place/Job/@-38.2,144.6,15z/data=!3d-38.19406!4d144.47178'));
  assert.equal(r.kind, 'point');
  if (r.kind === 'point') assert.deepEqual(r.point, { lat: -38.19406, lon: 144.47178 });
});

test('coordinates only in the page', async () => {
  const r = await resolveShortLink('https://maps.app.goo.gl/x', 1000, fake('https://www.google.com/maps', '<meta content="...center=-38.20500%2C144.60600&amp;zoom=15">'));
  assert.equal(r.kind, 'point');
  if (r.kind === 'point') assert.ok(r.note);
});

test('no signal', async () => {
  const r = await resolveShortLink('https://maps.app.goo.gl/x', 1000, fake('', '', true));
  assert.equal(r.kind, 'failed');
});

test('a link with no location', async () => {
  const r = await resolveShortLink('https://maps.app.goo.gl/x', 1000, fake('https://www.google.com/maps', '<html></html>'));
  assert.equal(r.kind, 'failed');
});
