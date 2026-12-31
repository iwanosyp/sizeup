/// <reference types="jest" />
// Every map layer with values Android takes. The layers inside the maps themselves are checked as
// the screen tests draw them (asAndroid, in their stand-in map).
import { render } from '@testing-library/react-native';
import { known, wrongOnAndroid } from './androidLayer.ts';

const mockSeen: string[] = [];
jest.mock('@maplibre/maplibre-react-native', () => ({
  GeoJSONSource: (p: { children: unknown }) => p.children, Images: () => null,
  Layer: (p: { id: string }) => { mockSeen.push(require('./androidLayer.ts').asAndroid(p).id); return null; },
}));
jest.mock('expo-file-system', () => require('./fs.ts'));

import { PlaceLayer } from '../../src/PlaceLayer.tsx';
import { PowerLayer } from '../../src/PowerLayer.tsx';
import { TopoLayer } from '../../src/TopoLayer.tsx';
import { TOPO } from '../../src/topo.ts';
import { WarningLayer } from '../../src/WarningLayer.tsx';
import { readWarnings } from '../../src/warnings.ts';

test('the check reads the library\'s Android code, and knows a bad value', () => {
  expect(known).toBeGreaterThan(80);
  expect(wrongOnAndroid({ id: 'a', layout: { 'icon-padding': 1 } })).toHaveLength(1);
  expect(wrongOnAndroid({ id: 'a', layout: { 'icon-padding': [1, 1, 1, 1], 'text-field': ['get', 'x'], 'text-offset': [1.1, 0] }, paint: { 'line-color': '#fff', 'line-width': 2, 'line-dasharray': [2, 1] } })).toEqual([]);
  expect(wrongOnAndroid({ id: 'a', paint: { 'line-width': undefined, 'fill-opacity': '1' } })).toHaveLength(2);
});

// The library left them out, and put the rest back in no order: the route could go over the closures (X25).
test('a map whose style changes on Android gets everything back, in the order it was drawn', () => {
  const kt = require('node:fs').readFileSync(require.resolve('@maplibre/maplibre-react-native/package.json').replace('package.json', 'android/src/main/java/org/maplibre/reactnative/components/mapview/MLRNMapView.kt'), 'utf8');
  const back = kt.slice(kt.indexOf('private fun addAllSourcesToMap()')).split('\n    }')[0];
  expect(back).toContain('for (child in children())');
  expect(back).toContain('feature is MLRNLayer');
});

test('places, power lines, contours and warnings have only values Android takes', async () => {
  const sq = [[144.59, -37.53], [144.61, -37.53], [144.61, -37.51], [144.59, -37.51], [144.59, -37.53]];
  const feed = readWarnings({ features: [{ properties: { feedType: 'warning', id: '1', category1: 'Advice', location: 'Place', updated: new Date().toISOString(), text: 'Made up.', cap: { event: 'Grass Fire' } },
    geometry: { type: 'GeometryCollection', geometries: [{ type: 'Point', coordinates: [144.6, -37.52] }, { type: 'Polygon', coordinates: [sq] }] } }] }, Date.now());
  await render(<><PlaceLayer /><PowerLayer /><TopoLayer on style={{ sources: { [TOPO]: {} } }} /><WarningLayer feed={feed} /></>);
  expect(mockSeen).toEqual(expect.arrayContaining(['place-marks', 'power-lines', 'power-kv', 'topo-major', 'topo-name', 'warning-fill', 'warning-marks']));
});
