// The map's style: the whole state underneath and the district over it, as `overState` in the
// real app's basemap.ts, with a place for the photo between the ground and the roads.
type L = { id: string; type: string; source?: string; minzoom?: number; maxzoom?: number; paint?: object };
export type Style = { sources: Record<string, object>; layers: L[] };

/** The state map's closest zoom, plus one: from here in, the district's own map is drawn. */
const FROM = 10;
/** The first road layer. The photo goes in under the roads, where the contours go in the real app. */
const ROADS = 'roads_tunnels_other_casing';
export const UNDER_ROADS = `over-${ROADS}`;

/**
 * The state's roads and names are split at zoom 10. Further out they go over the photo, or it would
 * hide them. Closer in they stay under the district's map, which has its own.
 */
export function layered(json: object, base: string, state: string, ground: string): Style {
  const st = JSON.parse(JSON.stringify(json).replace('PMTILES_URL', base)) as Style;
  const [back, ...rest] = st.layers, split = rest.findIndex((l) => l.id === ROADS);
  const near = rest.map((l) => (l.source === 'protomaps' ? { ...l, minzoom: Math.max(l.minzoom ?? 0, FROM) } : l));
  const under: L[] = [], over: L[] = [];
  rest.forEach((l, i) => {
    if (l.source !== 'protomaps') return;
    const min = l.minzoom ?? 0, max = l.maxzoom ?? 24, place = l.id.startsWith('places_');
    if (i < split) { if (l.type !== 'symbol' || min < FROM) under.push({ ...l, id: `state-${l.id}`, source: 'state' }); return; }
    if (min < FROM || l.id === ROADS) over.push({ ...l, id: `over-${l.id}`, source: 'state', minzoom: Math.min(min, FROM - 1), maxzoom: place ? max : Math.min(max, FROM) });
    if (l.type !== 'symbol' && max > FROM) under.push({ ...l, id: `state-${l.id}`, source: 'state', minzoom: Math.max(min, FROM) });
  });
  return {
    ...st,
    sources: { ...st.sources, state: { ...st.sources.protomaps, url: state } },
    layers: [{ ...back, paint: { 'background-color': ground } }, ...under, ...near.slice(0, split), ...over, ...near.slice(split)],
  };
}
