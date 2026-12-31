// The browser routing engine (S28): loads, routes, builds a matrix and reports no way as an error.
//   node check.mjs [routing.tar]     default: District 7's, from tools/test-maps.sh
// They aren't kept in git: without them this only checks
// that the engine loads, and says so.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import Module from './sizeup-routing.mjs';
import { HAVE, mapFile } from '../../../web/testMaps.mjs';

const tar = process.argv[2] ?? (HAVE ? mapFile('routing.tar') : 'test-maps/');
const m = await Module({ print: () => {}, printErr: () => {} });
if (!process.argv[2] && !HAVE) { console.log(`engine loads; no ${tar}, so no route checked`); process.exit(0); }
m.FS.mkdir('/t'); m.FS.writeFile('/t/routing.tar', fs.readFileSync(tar));
const config = JSON.parse(fs.readFileSync(new URL('./config.json', import.meta.url), 'utf8'));
assert.equal(m.open(JSON.stringify(config)), true);
const a = { lat: -38.172, lon: 144.569 }, b = { lat: -38.264, lon: 144.52 };
const r = JSON.parse(m.route(JSON.stringify({ locations: [a, b], costing: 'auto', units: 'kilometers' })));
assert.ok(!r.error, r.error);
assert.ok(r.trip.summary.length > 12 && r.trip.summary.length < 14.5, `Drysdale to Ocean Grove ${r.trip.summary.length} km`);
assert.ok(r.trip.legs[0].maneuvers.length >= 5);
const mx = JSON.parse(m.matrix(JSON.stringify({ sources: [a], targets: [b, { lat: -38.2, lon: 144.6 }], costing: 'auto' })));
assert.equal(mx.sources_to_targets[0].length, 2);
// 25 hydrants at once, as the water list asks: the browser's memory limit (config.json's smaller reserves).
const many = Array.from({ length: 25 }, (_, i) => ({ lat: a.lat + ((i % 5) - 2) * 0.002, lon: a.lon + (Math.floor(i / 5) - 2) * 0.002 }));
const big = JSON.parse(m.matrix(JSON.stringify({ sources: [a], targets: many, costing: 'auto' })));
assert.ok(!big.error, big.error);
assert.equal(big.sources_to_targets[0].length, 25);
assert.match(m.route(JSON.stringify({ locations: [a, { lat: -30, lon: 140 }], costing: 'auto' })), /"error"/);
console.log(`route ${r.trip.summary.length.toFixed(2)} km, ${r.trip.legs[0].maneuvers.length} turns; matrix and no-way checked`);
