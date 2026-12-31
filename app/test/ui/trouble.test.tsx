/// <reference types="jest" />
// N29 step 2 (W15, W16, W20): when a file on the phone won't open, the screen says what failed and
// what to do, never the phone's own error, which can hold what was typed (G5).
import { renderHook, waitFor } from '@testing-library/react-native';
import { useRows } from '../../src/AddressScreen.tsx';
import { useMapStyle } from '../../src/mapParts.tsx';
import { useRoads } from '../../src/roadsStore.ts';
import { NO_ADDRESSES_OPEN, NO_MAP_OPENS, NO_ROADS_OPEN, NO_WATER_OPENS } from '../../src/trouble.ts';
import { useWater } from '../../src/waterStore.ts';

jest.mock('../../modules/sizeup-routing', () => ({}));
jest.mock('@maplibre/maplibre-react-native', () => ({}));
jest.mock('expo-network', () => ({}));
jest.mock('expo-sqlite', () => ({ openDatabaseAsync: async () => { throw new Error('SQLITE_CORRUPT near "12 Example St"'); } }));
jest.mock('expo-asset', () => ({}));
jest.mock('expo-file-system', () => require('./fs.ts'));
jest.mock('expo-location', () => ({}));
jest.mock('../../src/builtIn.ts', () => ({ builtIn: async () => { throw new Error('no state map'); }, piecesOf: async () => null }));
jest.mock('../../src/packStore.ts', () => ({
  installed: async () => [{ district: '07', version: '1', built: '2026-12-31', format: 1, files: { 'water.sqlite': {}, 'roads.sqlite': {} } }], onPacksChanged: () => () => {}, vicRouting: async () => null, fileOf: (_p: unknown, n: string) => { if (n === 'basemap.pmtiles') throw new Error('broken map'); const { File } = require('./fs.ts'); return new File('file:///doc/packs/d07', n); },
  loadState: async () => ({}), liveOf: () => '',
}));

const DRYSDALE = { lat: -38.17, lon: 144.57 }; // District 7, on the phone and broken

test('water, roads, the map and addresses each say what failed, with no raw error', async () => {
  const water = await renderHook(() => useWater(DRYSDALE));
  await waitFor(() => expect(water.result.current.problem).toBe(NO_WATER_OPENS));
  const roads = await renderHook(() => useRoads(DRYSDALE));
  await waitFor(() => expect(roads.result.current.problem).toBe(NO_ROADS_OPEN));
  const map = await renderHook(() => useMapStyle(DRYSDALE, 'night'));
  await waitFor(() => expect(map.result.current.error).toBe(NO_MAP_OPENS));
  const rows = await renderHook(() => useRows('12 example', null, null));
  await waitFor(() => expect(rows.result.current?.problem).toBe(NO_ADDRESSES_OPEN));
});
