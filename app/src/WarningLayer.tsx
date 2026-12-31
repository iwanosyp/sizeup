// VicEmergency's warning areas and triangles on every map (`docs/warnings-spec.md` (not in the public copy), On the maps).
// Areas are drawn over the roads and under the route, hydrants, labels, incidents and pin, the
// highest level on top; see-through (0.2 on the wider maps, 0.1 on the job maps) so hydrants stay
// readable. A triangle with a "!" stands at each warning's point, drawn for Sizeup, never
// VicEmergency's own symbols (G3). Colour is never alone: the level is in words wherever it matters.
import { GeoJSONSource, Images, Layer, type PressEventWithFeatures } from '@maplibre/maplibre-react-native';
import { memo, useMemo } from 'react';
import type { NativeSyntheticEvent } from 'react-native';
import { burnShapes } from './fireDanger.ts';
import { rank, type WarningFeed, warningShapes } from './warnings.ts';

const IMAGES = {
  'warning-ew': require('../assets/warning/ew.png'), 'warning-wa': require('../assets/warning/wa.png'),
  'warning-adv': require('../assets/warning/adv.png'), 'warning-cu': require('../assets/warning/cu.png'),
  'warning-other': require('../assets/warning/other.png'),
};
const ICON = ['match', ['get', 'fill'], '#E0202F', 'warning-ew', '#FF8A1F', 'warning-wa', '#FBE032', 'warning-adv', '#5B7A99', 'warning-cu', 'warning-other'];

type Props = {
  feed: WarningFeed | null;
  /** The one picked: a Community Update is drawn only then. */
  picked?: string | null;
  /** The job maps: a lighter fill, so the hydrants read through it. */
  light?: boolean;
  under?: string;
  /** Picked: every warning under the finger, highest first. */
  onPick?: (ids: string[]) => void;
  /** Whether a tap in an area picks it (else the tap goes to the map, and only the triangle picks). */
  areasPick?: boolean;
  /** Switched off in the layers (D109): only the mapped burn areas stay, which aren't warnings. */
  off?: boolean;
};

export const WarningLayer = memo(function WarningLayer({ feed, picked = null, light = false, under, onPick, areasPick = true, off = false }: Props) {
  const shapes = useMemo(() => warningShapes(off ? null : feed, picked), [feed, picked, off]);
  const burns = useMemo(() => burnShapes(feed), [feed]);
  if (!shapes.areas.features.length && !shapes.points.features.length && !burns.features.length) return null;
  const level = (id: string) => rank(feed?.items.find((w) => w.id === id)?.level ?? '');
  const press = (e: NativeSyntheticEvent<PressEventWithFeatures>) => {
    e.stopPropagation?.(); // not also a tap away on the map (D33)
    const ids = [...new Set(e.nativeEvent.features.map((f) => String(f.properties?.id)).filter((id) => id && id !== 'undefined'))].sort((a, b) => level(a) - level(b));
    if (ids.length) onPick!(ids);
  };
  const before = under ? { beforeId: under } : {};
  return (
    <>
      <Images images={IMAGES} />
      {/* DEECA's mapped burn areas, under the warnings: brown, a dashed edge, and faint, so they read as ground
          already mapped, never as a hotspot's square or a warning. Their name is in the strip when a spot or a hotspot is in one. */}
      {burns.features.length > 0 && (
        <GeoJSONSource id="burn-areas" data={burns as never}>
          <Layer type="fill" id="burn-fill" {...before} paint={{ 'fill-color': '#7A4A21', 'fill-opacity': light ? 0.12 : 0.2 }} />
          <Layer type="line" id="burn-edge" {...before} paint={{ 'line-color': '#7A4A21', 'line-width': 2, 'line-dasharray': [2, 1.5] }} />
        </GeoJSONSource>
      )}
      <GeoJSONSource id="warning-areas" data={shapes.areas as never} {...(onPick && areasPick ? { onPress: press } : {})}>
        <Layer type="fill" id="warning-fill" {...before}
          paint={{ 'fill-color': ['get', 'fill'], 'fill-opacity': ['case', ['==', ['get', 'picked'], 1], light ? 0.2 : 0.3, light ? 0.1 : 0.2] }} />
        {/* The line outside it carries a colour the map's own ground would swallow: white for red at night, black for orange and yellow by day. */}
        <Layer type="line" id="warning-casing" {...before} paint={{ 'line-color': ['get', 'edge'], 'line-width': ['case', ['==', ['get', 'picked'], 1], 5, 3.5] }} />
        <Layer type="line" id="warning-edge" {...before} paint={{ 'line-color': ['get', 'fill'], 'line-width': ['case', ['==', ['get', 'picked'], 1], 3, 2] }} />
      </GeoJSONSource>
      <GeoJSONSource id="warning-points" data={shapes.points as never} {...(onPick ? { onPress: press } : {})}>
        <Layer type="symbol" id="warning-marks" {...before}
          layout={{ 'icon-image': ICON as never, 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-anchor': 'bottom' }} />
      </GeoJSONSource>
    </>
  );
});
