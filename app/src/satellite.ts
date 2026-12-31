// Satellite (N26, D85 to D89): Vicmap's aerial photo as taken, the same on every map. Pure: the
// layers and the switch are in Satellite.tsx. The normal map is always drawn under the photo, so
// nothing goes blank, and the roads, names and marks over it.
type L = { id: string; type: string; layout?: object };
type Style = { layers: L[]; metadata?: object };

/** The first road layer: the photo and the contours go under it. */
export const UNDER_ROADS = 'roads_tunnels_other_casing';
/**
 * Two empty layers that hold the photo's place. The wide photo goes in under one and the sharp
 * photo under the other, so the sharp one is on top whichever is added last (S32).
 */
export const WIDE_TOP = 'photo-wide-top', SHARP_TOP = 'photo-sharp-top';

export const AERIAL_CREDIT = 'Aerial: State of Victoria (2026). It may be out of date.';
export const TOLD = "Satellite is on. Sizeup's server can see roughly where the map is looking.";
export const NO_SIGNAL = 'No close-up photo here without signal';
export const NO_PHOTO = 'No satellite photo here yet';

/** wide: the district's photo to zoom 13, on the phone. sharp: tiles from Sizeup's server. */
export type Photo = { wide: string; sharp: string | null };
/** The zooms the sharp photo has. Closer in, the closest is drawn bigger; further out it is never asked for. */
export const SHARP_ZOOM = [14, 17] as const;
const KEY = 'sizeup:photo';

/**
 * Makes the photo's place in a map's style: under the roads and the contours, and over the shapes
 * of buildings, which would darken the roofs in it.
 */
export function photoPlace<T extends Style>(st: T): T {
  const buildings = st.layers.filter((l) => l.id === 'buildings');
  const rest = st.layers.filter((l) => l.id !== 'buildings');
  const at = rest.findIndex((l) => l.id === UNDER_ROADS);
  if (at < 0) return st;
  const hold = (id: string): L => ({ id, type: 'background', layout: { visibility: 'none' } });
  return { ...st, layers: [...rest.slice(0, at), ...buildings, hold(WIDE_TOP), hold(SHARP_TOP), ...rest.slice(at)] };
}

/** The photo's files travel with the style, so every map has the same ones. */
export const withPhoto = <T extends Style>(st: T, photo: Photo | null): T => (photo ? { ...st, metadata: { ...st.metadata, [KEY]: photo } } : st);
export const photoOf = (style: object | null): Photo | null => ((style as Style | null)?.metadata as Record<string, Photo> | undefined)?.[KEY] ?? null;

/** What a map says about the photo while Satellite is on, or null. `told`: the first-time line has been read. */
export function photoWords({ on, told, photo, online }: { on: boolean; told: boolean; photo: Photo | null; online: boolean }): string | null {
  if (!on) return null;
  if (!photo) return NO_PHOTO;
  if (!told) return TOLD;
  return online ? null : NO_SIGNAL;
}
