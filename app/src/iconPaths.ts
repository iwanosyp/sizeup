// The shapes of the incident icons (D22, docs/map-icons.md), on a 24 by 24 grid, in one place:
// MapIcons.tsx draws them on screen, and tools/incident-icons.mjs makes the map's images from
// them. ink is the glyph's colour; knock is a hole cut in it, in the tile's colour. Pure.
import type { IncidentIcon } from './incidents.ts';

export type Shape =
  | { path: string; role: 'ink' | 'knock'; stroke?: number }
  | { circle: [cx: number, cy: number, r: number]; role: 'ink' | 'knock' };

export const GLYPHS: Record<IncidentIcon, Shape[]> = {
  fire: [{ path: 'M12.6 2.2c.6 3.6 5.9 5.6 5.9 11.6a6.5 6.5 0 0 1-13 0c0-2.9 1.6-4.9 3-6.6.2 2 1 3.3 2.3 3.6-.5-3.6.2-6.1 1.8-8.6z', role: 'ink' }],
  building: [
    { path: 'M12 2.5l10 8.2-1.5 1.8-1.5-1.2V21H5V11.3l-1.5 1.2L2 10.7z', role: 'ink' },
    { path: 'M12.3 10.2c.3 1.8 3 2.8 3 5.7a3.3 3.3 0 0 1-6.6 0c0-1.5.8-2.5 1.5-3.3.1 1 .5 1.6 1.2 1.8-.3-1.7.1-3 .9-4.2z', role: 'knock' },
  ],
  vehicle: [
    { path: 'M5.2 6.5h13.6l2.3 6V19h-2.6v-2.2H5.5V19H2.9v-6.5zM7 8.6l-1.4 3.7h12.8L17 8.6z', role: 'ink' },
    { circle: [6.8, 14.6, 1.4], role: 'knock' }, { circle: [17.2, 14.6, 1.4], role: 'knock' },
  ],
  medical: [{ path: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z', role: 'ink' }],
  washaway: [
    { path: 'M3 4h7l-1.2 5.5L11 13 9 20H3zM21 4h-7l1.5 5-2.2 3.6L15.5 20H21z', role: 'ink' },
    { path: 'M1 22c2-1.6 3.5-1.6 5.5 0s3.5 1.6 5.5 0 3.5-1.6 5.5 0 3.5 1.6 5.5 0', role: 'ink', stroke: 2 },
  ],
  other: [{ circle: [12, 12, 5], role: 'ink' }],
};

/** A fire, and anything else (D21). */
export const FIRE = '#E8742C', OTHER = '#9AA0A6', BLACK = '#070707';
/** Across, and across when CFA calls it large. */
export const TILE = 26, TILE_LARGE = 32;
export const isFire = (g: IncidentIcon) => g === 'fire' || g === 'building' || g === 'vehicle';

/** The colours of one tile: filled while going, black with the colour as edge and glyph once held. */
export function tileColours(g: IncidentIcon, held: boolean) {
  const c = isFire(g) ? FIRE : OTHER;
  return { fill: held ? BLACK : c, edge: held ? c : BLACK, ink: held ? c : BLACK, edgeWidth: held ? 2.5 : 2 };
}

/** The whole tile as SVG text, s across: for the map's images. */
export function tileSvg(g: IncidentIcon, held: boolean, s = TILE): string {
  const k = tileColours(g, held), scale = (s * 0.8) / 24;
  const shapes = GLYPHS[g].map((x) => {
    const col = x.role === 'ink' ? k.ink : k.fill;
    if ('circle' in x) return `<circle cx="${x.circle[0]}" cy="${x.circle[1]}" r="${x.circle[2]}" fill="${col}"/>`;
    return x.stroke ? `<path d="${x.path}" fill="none" stroke="${col}" stroke-width="${x.stroke}"/>` : `<path d="${x.path}" fill="${col}"/>`;
  }).join('');
  const e = k.edgeWidth / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}"><rect x="${e}" y="${e}" width="${s - 2 * e}" height="${s - 2 * e}" rx="6" fill="${k.fill}" stroke="${k.edge}" stroke-width="${k.edgeWidth}"/><g transform="translate(${s * 0.1} ${s * 0.1}) scale(${scale})">${shapes}</g></svg>`;
}

/** The road marks (N22, D46), 30 across, all drawn for Sizeup. Red for what DTP reports now or a track closed for the season; black for what is always there. */
export const ROAD_MARK = 30;
const TILE_BLACK = '<rect x="1.25" y="1.25" width="27.5" height="27.5" rx="5" fill="#070707" stroke="#fff" stroke-width="2.5"/>';
const white = (d: string, w = 2.6) => `<path d="${d}" fill="none" stroke="#fff" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
export const ROAD_SVG: Record<'closed' | 'hazard' | 'height' | 'load' | 'ford', string> = {
  closed: '<rect x="1.25" y="1.25" width="27.5" height="27.5" rx="5" fill="#D1345B" stroke="#fff" stroke-width="2.5"/><rect x="6.5" y="12" width="17" height="6" rx="1" fill="#fff"/>',
  hazard: '<path d="M15 3.5 L27 26 H3 Z" fill="#070707" stroke="#fff" stroke-width="5.5" stroke-linejoin="round"/><path d="M15 3.5 L27 26 H3 Z" fill="#070707" stroke="#D1345B" stroke-width="2.5" stroke-linejoin="round"/>' + white('M15 11 V18 M15 22.2 V22.3', 3),
  height: TILE_BLACK + white('M7 7 H23 M7 23 H23 M15 10.5 V19.5 M12 13 L15 10.2 L18 13 M12 17 L15 19.8 L18 17', 2.2),
  load: TILE_BLACK + '<path d="M9.500 12.500 H20.500 L23 23.500 H7 Z" fill="#fff"/><circle cx="15" cy="9.500" r="2.800" fill="none" stroke="#fff" stroke-width="2"/>',
  ford: TILE_BLACK + white('M11 6 L9.500 12 M19 6 L20.500 12', 2.2) + white('M6 17 C8 15.400 10 15.400 12 17 S16 18.600 18 17 S22 15.400 24 17 M6 22.500 C8 20.900 10 20.900 12 22.500 S16 24.100 18 22.500 S22 20.900 24 22.500', 2.2),
};
