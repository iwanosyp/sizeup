// Sizeup on a tablet (N27, D94, `docs/tablets.md` (not in the public copy)): which layout the window gets, and its sizes.
// Sideways, two panes: a panel on the left and the map at full height beside it. Upright, the
// same panel goes under the map. A phone, or a tablet's screen split between two apps, gets the
// phone's layout: it is the room there is that counts, not what the thing is.
import { Dimensions, useWindowDimensions } from 'react-native';

export type Tablet = {
  /** Sideways: the panel is beside the map. */
  side: boolean;
  /** How wide the panel is, sideways. */
  panel: number;
  /** Text sizes: the distance to the turn, the road, the big lines, hydrants and marks, time left, the address. */
  far: number; road: number; big: number; row: number; time: number; address: number;
  /** The turn's picture. */
  icon: number;
};

const SMALL = { panel: 360, far: 56, road: 24, big: 25, row: 20, time: 26, address: 28, icon: 84 };
const LARGE = { panel: 440, far: 68, road: 30, big: 30, row: 23, time: 34, address: 34, icon: 104 };
/** A phone on its side, in a browser tab (R7): the phone's own text sizes. The app itself is kept upright. */
const PHONE = { side: true, panel: 320, far: 36, road: 20, big: 20, row: 18, time: 22, address: 22, icon: 56 };
const SIDE = { small: { side: true, ...SMALL }, large: { side: true, ...LARGE } };
const UP = { small: { side: false, ...SMALL }, large: { side: false, ...LARGE } };

/** Null for the phone's layout. The same object for the same layout, so nothing is worked out again. */
export function tabletFor(w: number, h: number): Tablet | null {
  if (w > h) return h < 480 ? (w >= 640 ? PHONE : null) : w >= 840 ? (w >= 1160 ? SIDE.large : SIDE.small) : null;
  return w >= 600 && h >= 800 ? (w >= 760 ? UP.large : UP.small) : null;
}

export function useTablet(): Tablet | null {
  const { width, height } = useWindowDimensions();
  return tabletFor(width, height);
}

/** Upright, how much of the window the panel under the map takes. */
export const PANEL_UP = 0.38;

/** Wide and short, whatever the keyboard has left: the address screen puts its box at the very top. */
export const isWide = (w: number, h: number) => w > h && w >= 840;

/** What to call the thing it runs on, by the size of its screen rather than of its window. */
export const thing = (): 'tablet' | 'phone' => { const { width, height } = Dimensions.get('screen'); return Math.min(width, height) >= 600 ? 'tablet' : 'phone'; };
