// Unit tests for B40 response-area incident push topic and deep-link parsing.
import assert from 'node:assert/strict';
import test from 'node:test';
import { areaTopicFor, incidentLinkUrl, parseIncidentLink } from '../src/incidentPush.ts';

test('B40: areaTopicFor matches Worker coarse ~20 km grid topic', () => {
  assert.equal(areaTopicFor({ lat: -38.17, lon: 144.57 }), 'area_m191_723');
  assert.equal(areaTopicFor({ lat: -38.19, lon: 144.59 }), 'area_m191_723');
});

test('B40: parseIncidentLink round-trips Victorian incidents and rejects invalid or out-of-state links', () => {
  const url = incidentLinkUrl({ lat: -38.17234, lon: 144.57123 }, 'Grass fire, Drysdale', 'cfa');
  const parsed = parseIncidentLink(url);
  assert.ok(parsed);
  assert.equal(parsed.title, 'Grass fire, Drysdale');
  assert.equal(parsed.source, 'cfa');
  assert.equal(parsed.point.lat, -38.17234);
  assert.equal(parsed.point.lon, 144.57123);

  assert.equal(parseIncidentLink('sizeup://incident?lat=0&lon=0&title=Outside'), null);
  assert.equal(parseIncidentLink('sizeup://widget/map'), null);
  assert.equal(parseIncidentLink('sizeup://incident?lat=bad&lon=144.5'), null);
});
