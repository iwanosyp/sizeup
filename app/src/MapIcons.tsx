// The icons on Sizeup's maps (D22, docs/map-icons.md), all drawn for Sizeup: none is CFA's or
// VicEmergency's (G3). An incident is a rounded tile, orange for a fire and grey for anything
// else, filled while going and outlined once under control or contained, bigger when large.
// Unverified tanks and dams have their own glyphs inside the dashed ring (D8). One file, so the
// maps, the lists and the page What the icons mean all draw the same thing.
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { GLYPHS, TILE, TILE_LARGE, tileColours } from './iconPaths.ts';
import { going, type Incident, type IncidentIcon, iconOf, large } from './incidents.ts';

export { FIRE, isFire, OTHER, TILE, TILE_LARGE } from './iconPaths.ts';

/** The key, in Sources and about. */
export const ICON_NAMES: [IncidentIcon, string][] = [['fire', 'Fire'], ['building', 'Building fire'], ['vehicle', 'Vehicle fire'], ['medical', 'Medical'], ['washaway', 'Washaway'], ['other', 'Anything else']];

/** One glyph, on a 24 by 24 grid, from iconPaths.ts. */
function Glyph({ g, ink, knock }: { g: IncidentIcon; ink: string; knock: string }) {
  return <G>{GLYPHS[g].map((x, n) => {
    const col = x.role === 'ink' ? ink : knock;
    if ('circle' in x) return <Circle key={n} cx={x.circle[0]} cy={x.circle[1]} r={x.circle[2]} fill={col} />;
    return x.stroke ? <Path key={n} d={x.path} fill="none" stroke={col} strokeWidth={x.stroke} /> : <Path key={n} d={x.path} fill={col} />;
  })}</G>;
}

/** An icon by its parts, for the key: filled unless held. */
export function Tile({ g, held = false, big = false }: { g: IncidentIcon; held?: boolean; big?: boolean }) {
  const s = big ? TILE_LARGE : TILE, { fill, edge, ink, edgeWidth } = tileColours(g, held);
  return (
    <Svg width={s} height={s} viewBox={`0 0 ${s} ${s}`} testID={`tile-${g}${held ? '-held' : ''}${big ? '-big' : ''}`}>
      <Rect x={edgeWidth / 2} y={edgeWidth / 2} width={s - edgeWidth} height={s - edgeWidth} rx={6} fill={fill} stroke={edge} strokeWidth={edgeWidth} />
      <G transform={`translate(${s * 0.1} ${s * 0.1}) scale(${(s * 0.8) / 24})`}><Glyph g={g} ink={ink} knock={fill} /></G>
    </Svg>
  );
}

/** An incident's icon, from CFA's type, status and size. list: always the small size, for a row. */
export function IncidentTile({ i, list = false }: { i: Incident; list?: boolean }) {
  return <Tile g={iconOf(i)} held={!going(i)} big={!list && large(i)} />;
}

/** Inside the dashed ring for unverified water: a tank, or waves for a dam (D8 stays: the word Unverified goes with it). */
export function WaterGlyph({ kind, color, size = 18 }: { kind: 'tank' | 'dam'; color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" testID={`glyph-${kind}`}>
      {kind === 'tank'
        ? <Path fill="none" stroke={color} strokeWidth={2.2} d="M5 6.5c0-1.6 3.1-2.6 7-2.6s7 1 7 2.6v11c0 1.6-3.1 2.6-7 2.6s-7-1-7-2.6zM5 6.5c0 1.6 3.1 2.6 7 2.6s7-1 7-2.6M5 12c0 1.6 3.1 2.6 7 2.6s7-1 7-2.6" />
        : <Path fill="none" stroke={color} strokeWidth={2.4} strokeLinecap="round" d="M3 9c2-1.6 4-1.6 6 0s4 1.6 6 0 4-1.6 6 0M3 15c2-1.6 4-1.6 6 0s4 1.6 6 0 4-1.6 6 0" />}
    </Svg>
  );
}
