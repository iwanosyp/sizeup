// The colour of a map before its first picture, on Android: Sizeup's page colour, not MapLibre's cream.
// Does nothing in the browser, where a map is see-through until it draws.
import { requireOptionalNativeModule } from 'expo-modules-core';
import type { Mode } from '../../src/theme.ts';

const native = requireOptionalNativeModule<{ set(day: boolean): void }>('SizeupCover');

/** For the maps made from now on. Only a colour, so it never stops the app. */
export function coverMaps(mode: Mode) {
  try { native?.set(mode === 'day'); } catch { /* MapLibre's own colour */ }
}
