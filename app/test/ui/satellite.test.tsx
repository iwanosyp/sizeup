/// <reference types="jest" />
// Satellite (N26): one switch, the same photo on a map wherever it is shown, and nothing asked for when off.
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { CREDIT, MapCredit, TOLD_MS } from '../../src/mapParts.tsx';
import { AERIAL_CREDIT, NO_PHOTO, NO_SIGNAL, SHARP_TOP, TOLD, WIDE_TOP, withPhoto } from '../../src/satellite.ts';
import { SatelliteLayer, SatelliteProvider, useSatelliteItem } from '../../src/Satellite.tsx';
import { SettingsScreen } from '../../src/SettingsScreen.tsx';

const mockHeaders: object[] = [];
const mockNet: { on: boolean; tell: (s: object) => void } = { on: true, tell: () => {} };
jest.mock('expo-network', () => ({
  getNetworkStateAsync: async () => ({ isConnected: mockNet.on }),
  addNetworkStateListener: (f: (s: object) => void) => { mockNet.tell = f; return { remove: () => {} }; },
}));
jest.mock('@maplibre/maplibre-react-native', () => {
  const React = require('react'), { View } = require('react-native');
  return {
    TransformRequestManager: { addHeader: (h: object) => mockHeaders.push(h) }, OfflineManager: {},
    RasterSource: (p: { id: string; children?: unknown }) => React.createElement(View, { ...p, testID: 'source-' + p.id }, p.children),
    Layer: (p: { id: string }) => { require('./androidLayer.ts').asAndroid(p); return React.createElement(View, { ...p, testID: 'layer-' + p.id }); },
  };
});
jest.mock('../../src/basemap.ts', () => ({}));
jest.mock('../../src/packStore.ts', () => ({ onPacksChanged: () => () => {} }));

const PHOTO = withPhoto({ layers: [] }, { wide: 'pmtiles://w', sharp: 'https://maps.sizeup.au/s/{z}/{x}/{y}.webp' });
const settle = async (ms = 0) => { await act(async () => { await jest.advanceTimersByTimeAsync(ms); }); };
const Switch = () => <>{useSatelliteItem().map((i) => <Pressable key={i.key} onPress={i.onPress}><Text>{`${i.label}: ${i.on}`}</Text></Pressable>)}</>;
function Page({ map = PHOTO, start = false, heard = false }: { map?: object; start?: boolean; heard?: boolean }) {
  const [on, setOn] = useState(start), [told, setTold] = useState(heard);
  return <SatelliteProvider on={on} set={setOn} told={told} onTold={() => setTold(true)}><SatelliteLayer style={map} /><MapCredit map={map} /><Switch /></SatelliteProvider>;
}
beforeEach(() => { jest.useFakeTimers(); mockNet.on = true; });
afterEach(() => { jest.useRealTimers(); });

test('off, nothing is mounted; on, the wide photo and the sharp one over it, as taken, with the server label', async () => {
  await render(<Page />); await settle();
  expect(screen.queryByTestId(/^source-/)).toBeNull();
  expect(mockHeaders).toEqual([]);
  await fireEvent.press(screen.getByText('Satellite: false')); await settle();
  expect(screen.getByTestId('source-photo-wide').props.url).toBe('pmtiles://w');
  expect(screen.getByTestId('layer-photo-wide').props).toMatchObject({ beforeId: WIDE_TOP, paint: { 'raster-fade-duration': 0 } });
  expect(screen.getByTestId('layer-photo-sharp-0').props).toMatchObject({ beforeId: SHARP_TOP, paint: { 'raster-fade-duration': 0 } });
  expect(screen.getByTestId('source-photo-sharp-0').props).toMatchObject({ tiles: ['https://maps.sizeup.au/s/{z}/{x}/{y}.webp'], minzoom: 14, maxzoom: 17, tileSize: 256 });
  expect(mockHeaders).toMatchObject([{ name: 'X-Sizeup-App', value: '1' }]);
  await fireEvent.press(screen.getByText('Satellite: true')); await settle();
  expect(screen.queryByTestId(/^source-/)).toBeNull();
});

test('the first time, it says what the server can see, long enough to read, then never again', async () => {
  await render(<Page />); await settle();
  await fireEvent.press(screen.getByText('Satellite: false')); await settle(TOLD_MS - 100);
  expect(screen.getByText(TOLD)).toBeTruthy();
  expect(screen.queryByTestId('credit-full')).toBeNull(); // never both: they would cover the truck
  await settle(200);
  expect(screen.queryByTestId('photo-words')).toBeNull();
  await fireEvent.press(screen.getByText('Satellite: true')); await fireEvent.press(screen.getByText('Satellite: false')); await settle();
  expect(screen.queryByText(TOLD)).toBeNull();
});

test('credits the photo only while it shows, and says when there is no signal or no photo', async () => {
  const { unmount } = await render(<Page start heard />); await settle();
  expect(screen.getByText(`${AERIAL_CREDIT} Map: ${CREDIT}`)).toBeTruthy();
  expect(screen.queryByTestId('photo-words')).toBeNull();
  await act(async () => mockNet.tell({ isConnected: false }));
  expect(screen.getByText(NO_SIGNAL)).toBeTruthy();
  expect(screen.getByTestId('layer-photo-wide')).toBeTruthy();
  await act(async () => mockNet.tell({ isConnected: true }));
  expect(screen.queryByText(NO_SIGNAL)).toBeNull();
  expect(screen.getByTestId('layer-photo-sharp-1')).toBeTruthy(); // asked for afresh once signal is back
  await unmount();
  await render(<Page map={{ layers: [] }} start heard />); await settle();
  expect(screen.getByText(NO_PHOTO)).toBeTruthy();
  expect(screen.getByTestId('credit-dot')).toBeTruthy();
  expect(screen.queryByTestId(/^source-/)).toBeNull();
});

test('Settings has the same switch', async () => {
  let on: boolean | null = null;
  await render(<SatelliteProvider on={false} set={(x) => { on = x; }} told onTold={() => {}}><SettingsScreen area={null} look="night" onLook={() => {}} marker="arrow" onMarker={() => {}} onBack={() => {}} /></SatelliteProvider>);
  await fireEvent.press(screen.getByRole('switch', { name: 'Satellite' }));
  expect(on).toBe(true);
});
