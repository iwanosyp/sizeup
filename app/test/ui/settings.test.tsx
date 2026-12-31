/// <reference types="jest" />
// Settings kept on the phone by an earlier build still open.
import { File, Paths } from 'expo-file-system';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { loadSettings } from '../../src/settings.ts';
import { SettingsScreen } from '../../src/SettingsScreen.tsx';
import type { Truck } from '../../src/truck.ts';

jest.mock('@maplibre/maplibre-react-native', () => ({})); // Settings has no map, only its Satellite switch
jest.mock('expo-file-system', () => require('./fs.ts'));

test.each([['truck', 'arrow'], ['arrow', 'arrow'], ['dot', 'dot']])('a kept marker of %s opens as %s, and the rest is kept', async (was, now) => {
  await new File(Paths.document, 'settings.json').write(JSON.stringify({ area: 'DRYSDALE', marker: was, sound: false }));
  expect(await loadSettings()).toMatchObject({ area: 'DRYSDALE', marker: now, sound: false });
});

test('D21: Go and Topo from an older build are dropped; the directions map is Ahead unless Overhead was kept', async () => {
  await new File(Paths.document, 'settings.json').write(JSON.stringify({ area: 'DRYSDALE', go: 'waze', topo: true }));
  const st = await loadSettings();
  expect(st).toMatchObject({ area: 'DRYSDALE', view: 'ahead' });
  expect(st).not.toHaveProperty('go');
  expect(st).not.toHaveProperty('topo');
  await new File(Paths.document, 'settings.json').write(JSON.stringify({ view: 'overhead' }));
  expect((await loadSettings()).view).toBe('overhead');
  await new File(Paths.document, 'settings.json').write(JSON.stringify({ view: 'sideways' }));
  expect((await loadSettings()).view).toBe('ahead');
});

test('D21: Wind arrows are on unless switched off, and Settings switches them', async () => {
  await new File(Paths.document, 'settings.json').write(JSON.stringify({ area: null }));
  expect((await loadSettings()).arrows).toBe(true);
  await new File(Paths.document, 'settings.json').write(JSON.stringify({ arrows: false }));
  expect((await loadSettings()).arrows).toBe(false);
  const got: boolean[] = [];
  await render(<SettingsScreen area={null} onArea={() => {}} look="night" onLook={() => {}} marker="arrow" onMarker={() => {}} arrows onArrows={(a) => got.push(a)} onBack={() => {}} />);
  const sw = screen.getByRole('switch', { name: 'Wind arrows' });
  expect(sw.props.accessibilityState.checked).toBe(true);
  await fireEvent.press(sw);
  expect(got).toEqual([false]);
  expect(screen.getByText(/not the wind at the fire/)).toBeTruthy();
});

test('D54: no station by default; a kept one comes back, and a broken or interstate one is dropped', async () => {
  const kept = async (station: unknown) => { await new File(Paths.document, 'settings.json').write(JSON.stringify({ station })); return (await loadSettings()).station; };
  expect(await kept(undefined)).toBeNull();
  const st = { name: '1 Made Up Street, Drysdale', point: { lat: -38.17, lon: 144.57 } };
  expect(await kept(st)).toEqual(st);
  for (const bad of ['x', { name: 'A' }, { name: 'A', point: { lat: 'x', lon: 1 } }, { name: 'A', point: { lat: -33.86, lon: 151.2 } }]) expect(await kept(bad)).toBeNull();
});

test('D18: no truck by default; a kept truck comes back, and a broken one is dropped', async () => {
  await new File(Paths.document, 'settings.json').write(JSON.stringify({ area: null }));
  expect((await loadSettings()).truck).toBeNull();
  await new File(Paths.document, 'settings.json').write(JSON.stringify({ truck: { kind: 'medium', tonnes: 10.5, metres: 3.1 } }));
  expect((await loadSettings()).truck).toEqual({ kind: 'medium', tonnes: 10.5, metres: 3.1 });
  await new File(Paths.document, 'settings.json').write(JSON.stringify({ truck: { kind: 'rocket' } }));
  expect((await loadSettings()).truck).toBeNull();
});

test('D18: Your truck in Settings: pick one, then change its weight to the compliance plate', async () => {
  const set: (Truck | null)[] = [];
  const ui = await render(<SettingsScreen area={null} onArea={() => {}} look="night" onLook={() => {}} marker="arrow" onMarker={() => {}} truck={null} onTruck={(t) => set.push(t)} onBack={() => {}} />);
  expect(screen.getByText(/Sizeup warns you of every load and height limit on the way, but doesn't avoid any/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', { name: 'Heavy tanker' }));
  expect(set.at(-1)).toEqual({ kind: 'heavy', tonnes: 15, metres: 3.4 });
  await ui.rerender(<SettingsScreen area={null} onArea={() => {}} look="night" onLook={() => {}} marker="arrow" onMarker={() => {}} truck={set.at(-1)!} onTruck={(t) => set.push(t)} onBack={() => {}} />);
  expect(screen.queryByLabelText('Truck weight in tonnes')).toBeNull(); // one tap away (D95, U16)
  await fireEvent.press(screen.getByLabelText('Heavy tanker, typical size. Check it'));
  expect(screen.getByText(/^Check these against the compliance plate/)).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Truck weight in tonnes'), '13,9');
  await fireEvent(screen.getByLabelText('Truck weight in tonnes'), 'blur');
  expect(set.at(-1)).toEqual({ kind: 'heavy', tonnes: 13.9, metres: 3.4 });
  await fireEvent.press(screen.getByRole('radio', { name: 'Heavy tanker' })); // the chosen one again clears it
  expect(set.at(-1)).toBeNull();
});

test('D36: Topo is off unless switched on, even if an older build had its own on, and Settings switches it', async () => {
  await new File(Paths.document, 'settings.json').write(JSON.stringify({ topo: true }));
  expect((await loadSettings()).contours).toBe(false);
  await new File(Paths.document, 'settings.json').write(JSON.stringify({ contours: true }));
  expect((await loadSettings()).contours).toBe(true);
  const got: boolean[] = [];
  await render(<SettingsScreen area={null} onArea={() => {}} look="night" onLook={() => {}} marker="arrow" onMarker={() => {}} onTopo={(t) => got.push(t)} onBack={() => {}} />);
  const sw = screen.getByRole('switch', { name: 'Contours and tracks' });
  expect(sw.props.accessibilityState.checked).toBe(false);
  await fireEvent.press(sw);
  expect(got).toEqual([true]);
});
