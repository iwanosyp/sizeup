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
