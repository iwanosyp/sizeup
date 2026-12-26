/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeJob } from '../src/job.ts';

test('job from pasted page text with coordinates', () => {
  const j = makeJob('GRASS AND SCRUB FIRE\nPORTARLINGTON RD DRYSDALE -38.2050 144.6060', 'clipboard', 0);
  assert.equal(j.title, 'Grass and scrub fire');
  assert.deepEqual(j.point, { lat: -38.205, lon: 144.606 });
  assert.deepEqual(j.original, j.point);
  assert.equal(j.resolving, false);
});

test('job from a geo: link has a plain title', () => {
  const j = makeJob('geo:-38.19406,144.47178', 'link', 0);
  assert.equal(j.title, 'Job');
  assert.ok(j.point);
});

test('job from a Google Maps share needs the link followed', () => {
  const j = makeJob('Dropped pin\nhttps://maps.app.goo.gl/abc', 'shared', 0);
  assert.equal(j.point, null);
  assert.equal(j.shortlink, 'https://maps.app.goo.gl/abc');
  assert.equal(j.resolving, true);
  assert.equal(j.title, 'Dropped pin');
});

test('job from an address', () => {
  const j = makeJob('geo:0,0?q=12+Collins+St+Drysdale', 'link', 0);
  assert.equal(j.address, '12 Collins St Drysdale');
  assert.equal(j.point, null);
});

test('job with no location keeps the text', () => {
  const j = makeJob('STRUCTURE FIRE JETTY RD', 'typed', 0);
  assert.equal(j.point, null);
  assert.equal(j.address, null);
  assert.equal(j.title, 'Structure fire jetty rd');
});
