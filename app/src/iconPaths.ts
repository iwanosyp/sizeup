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
const SIGN_RING = '<circle cx="15" cy="15" r="13" fill="#fff" stroke="#D1345B" stroke-width="3"/>';
const TILE_BLACK = '<rect x="1.25" y="1.25" width="27.5" height="27.5" rx="5" fill="#070707" stroke="#fff" stroke-width="2.5"/>';
const white = (d: string, w = 2.6) => `<path d="${d}" fill="none" stroke="#fff" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
export const ROAD_SVG: Record<'closed' | 'hazard' | 'works' | 'height' | 'load' | 'ford', string> = {
  closed: '<rect x="1.25" y="1.25" width="27.5" height="27.5" rx="5" fill="#D1345B" stroke="#fff" stroke-width="2.5"/><rect x="6.5" y="12" width="17" height="6" rx="1" fill="#fff"/>',
  hazard: '<path d="M15 3.5 L27 26 H3 Z" fill="#070707" stroke="#fff" stroke-width="5.5" stroke-linejoin="round"/><path d="M15 3.5 L27 26 H3 Z" fill="#070707" stroke="#D1345B" stroke-width="2.5" stroke-linejoin="round"/>' + white('M15 11 V18 M15 22.2 V22.3', 3),
  // Height and load as the road sign, a red ring with the limit written inside on the map (F11:
  // chosen in the blind icon test, 27 Dec 2026). The number is the map's own text, so each sign shows its limit.
  height: SIGN_RING + '<path d="M12.5 5.5h5L15 8.3z M12.5 24.5h5L15 21.7z" fill="#070707"/>',
  load: SIGN_RING,
  // Planned works (D81): a black tile with a white works barrier, as they are not a closure for an emergency vehicle.
  works: TILE_BLACK + '<rect x="6" y="9.5" width="18" height="6.5" rx="1" fill="#fff"/><path d="M9.5 9.5 L6 13 M15 9.5 L9.5 16 M20.5 9.5 L15 16 M24 12.5 L20.5 16" stroke="#070707" stroke-width="2"/>' + white('M9.5 16 V23.5 M20.5 16 V23.5', 2.4),
  ford: TILE_BLACK + white('M11 6 L9.500 12 M19 6 L20.500 12', 2.2) + white('M6 17 C8 15.400 10 15.400 12 17 S16 18.600 18 17 S22 15.400 24 17 M6 22.500 C8 20.900 10 20.900 12 22.500 S16 24.100 18 22.500 S22 20.900 24 22.500', 2.2),
};

/** The height and load signs with an example limit, for What the icons mean, where there is no map text. */
const signText = (t: string, size: number, y: number) => `<text x="15" y="${y}" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="${size}" fill="#070707">${t}</text>`;
export const ROAD_KEY_SVG: Record<'height-key' | 'load-key', string> = {
  'height-key': ROAD_SVG.height + signText('4.3m', 8.6, 18.3),
  'load-key': ROAD_SVG.load + signText('15t', 10, 18.6),
};

/** Public buildings on the maps (D80): a round tile, so never read as an incident (square) or a hydrant (turquoise dot). */
export const PLACE_TILE = 20, PLACE_FILL = '#ECEAE5', PLACE_SAFER = '#2E8B57', PLACE_INK = '#1B1D21';
export const PLACE_GLYPHS: Record<'emergency' | 'safer' | 'health' | 'education' | 'community' | 'government' | 'camp', string> = {
  emergency: 'M12 2l8 3v6.5c0 5-3.4 8.8-8 10.5-4.6-1.7-8-5.5-8-10.5V5z',
  safer: 'M12 2l8 3v6.5c0 5-3.4 8.8-8 10.5-4.6-1.7-8-5.5-8-10.5V5z',
  health: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
  education: 'M2 5c3.5-1 7-.6 9.2 1.2V20C9 18.4 5.5 18 2 19zM22 5c-3.5-1-7-.6-9.2 1.2V20c2.2-1.6 5.7-2 9.2-1z',
  community: 'M12 2.5l10 8.2-1.5 1.8-1.5-1.2V21h-5v-6h-4v6H5V11.3l-1.5 1.2L2 10.7z',
  government: 'M12 2l10 5v2H2V7zM4 10h3v8H4zM10.5 10h3v8h-3zM17 10h3v8h-3zM2 19h20v3H2z',
  camp: 'M12 3l10 18H2zM12 10l-4.5 11h9z',
};
export function placeSvg(g: keyof typeof PLACE_GLYPHS, s = PLACE_TILE): string {
  const safer = g === 'safer', fill = safer ? PLACE_SAFER : PLACE_FILL, ink = safer ? '#FFFFFF' : PLACE_INK, scale = (s * 0.6) / 24;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}"><circle cx="${s / 2}" cy="${s / 2}" r="${s / 2 - 0.75}" fill="${fill}" stroke="${PLACE_INK}" stroke-width="1.5"/><g transform="translate(${s * 0.2} ${s * 0.2}) scale(${scale})"><path d="${PLACE_GLYPHS[g]}" fill="${ink}" fill-rule="evenodd"/></g></svg>`;
}
