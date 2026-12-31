// Topo (B9, D36): Vicmap's contours and tracks from each district pack, off unless the member
// turns it on. Lines only, in solid colours: a step of the map's own green, so contours are
// never taken for the grey roads. No hill shading: it darkened the whole map (D21).
import { UNDER_ROADS } from './satellite.ts';
import type { Mode } from './theme.ts';

export const TOPO = 'topo-lines';
/** Packs older than this were built with nearly all their contours missing: no lines at all from them, never a few. */
export const TOPO_FORMAT = 6;

export const topoSource = (url: string) => ({ type: 'vector', url, attribution: 'Contours and tracks: Vicmap Elevation and Vicmap Transport, © State of Victoria (CC BY 4.0)' });

export const colours: Record<Mode, { minor: string; major: string; ink: string; halo: string }> = {
  night: { minor: '#5F7A68', major: '#9DBBA6', ink: '#EFEFEF', halo: '#1F2123' },
  day: { minor: '#7FA08A', major: '#2F5C40', ink: '#070707', halo: '#FFFFFF' },
};

const zoom = (...stops: number[]) => ['interpolate', ['linear'], ['zoom'], ...stops];
const is = (key: string, v: string | number) => ['==', ['get', key], v];
/** Contours go under the roads. Tracks and names go over them, so a track the street map lacks shows. */
const OVER_ROADS = 'address_label';

const layers = (k: (typeof colours)[Mode]) => {
  const contours = { type: 'line', source: TOPO, 'source-layer': 'contours', beforeId: UNDER_ROADS };
  const tracks = { type: 'line', source: TOPO, 'source-layer': 'tracks', beforeId: OVER_ROADS };
  const words = { 'text-halo-color': k.halo, 'text-halo-width': 2 };
  const fifty = ['all', is('fine', 0), is('major', 1)];
  return [
    // 1 m lines, in the few places Vicmap has them, right in close only.
    { ...contours, id: 'topo-fine', minzoom: 16, filter: is('fine', 1), paint: { 'line-color': k.minor, 'line-width': 0.6 } },
    // 10 or 20 m lines: not zoomed out, where on steep ground they hide the roads.
    { ...contours, id: 'topo-minor', minzoom: 14, filter: ['all', is('fine', 0), is('major', 0)], layout: { 'line-join': 'round' }, paint: { 'line-color': k.minor, 'line-width': zoom(14, 0.8, 16, 1.3) } },
    { ...contours, id: 'topo-major', filter: fifty, layout: { 'line-join': 'round' }, paint: { 'line-color': k.major, 'line-width': zoom(10, 0.7, 13, 1.3, 16, 2.4) } },
    // Unsealed minor roads and tracks: short dashes. 4WD: longer ones. Trails, not for vehicles: dots.
    { ...tracks, id: 'topo-track', minzoom: 12, filter: is('kind', 'track'), paint: { 'line-color': k.ink, 'line-width': zoom(12, 1, 16, 2.2), 'line-dasharray': [2, 2] } },
    { ...tracks, id: 'topo-4wd', minzoom: 12, filter: is('kind', '4wd'), paint: { 'line-color': k.ink, 'line-width': zoom(12, 1.3, 16, 2.9), 'line-dasharray': [4, 1.5] } },
    { ...tracks, id: 'topo-trail', minzoom: 14.5, filter: is('kind', 'trail'), layout: { 'line-cap': 'round' }, paint: { 'line-color': k.ink, 'line-width': 1.6, 'line-dasharray': [0.1, 2.5] } },
    {
      id: 'topo-height', type: 'symbol', source: TOPO, 'source-layer': 'contours', beforeId: OVER_ROADS, minzoom: 12.5, filter: fifty,
      layout: { 'symbol-placement': 'line', 'symbol-spacing': 260, 'text-field': ['concat', ['to-string', ['get', 'ele']], ' m'], 'text-font': ['NotoSansMedium'], 'text-size': 14 },
      paint: { 'text-color': k.major, ...words },
    },
    {
      id: 'topo-name', type: 'symbol', source: TOPO, 'source-layer': 'tracks', beforeId: OVER_ROADS, minzoom: 14, filter: ['has', 'name'],
      layout: {
        'symbol-placement': 'line', 'symbol-spacing': 320, 'text-font': ['NotoSansRegular'], 'text-size': 14,
        // Vicmap has closing dates for it: said, because it may be shut.
        'text-field': ['case', is('seasonal', 1), ['concat', ['get', 'name'], ' (seasonal)'], ['get', 'name']],
      },
      paint: { 'text-color': k.ink, ...words },
    },
  ];
};
const made = { night: layers(colours.night), day: layers(colours.day) };
export const topoLayers = (mode: Mode) => made[mode];
