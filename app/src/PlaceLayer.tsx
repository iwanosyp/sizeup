// Public buildings on every map (D80, `docs/places-and-names.md` (not in the public copy)): the places carried in the app
// from Vicmap Features of Interest, a round tile per place with a glyph for its group, its name
// beside it close in. Under the hydrants, incidents and marks. Tapping one names it in a strip
// (PlaceStrip), with Directions where the map has them.
import { GeoJSONSource, Images, Layer, type PressEventWithFeatures } from '@maplibre/maplibre-react-native';
import { memo, useMemo } from 'react';
import { type NativeSyntheticEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import { FROM_ZOOM, GROUP, KIND, type Place, placeSource, RANK } from './places.ts';
import { places } from './placeRows.ts';
import { useLook } from './ui.tsx';

export const PLACE_IMAGES = {
  'place-emergency': require('../assets/place/emergency.png'), 'place-safer': require('../assets/place/safer.png'),
  'place-health': require('../assets/place/health.png'), 'place-education': require('../assets/place/education.png'),
  'place-community': require('../assets/place/community.png'), 'place-government': require('../assets/place/government.png'),
  'place-camp': require('../assets/place/camp.png'),
};

type PlaceFeature = { type: 'Feature'; geometry: { type: 'Point'; coordinates: [number, number] }; properties: { i: number; image: string; z: number; rank: number; name: string } };
const CELL = 0.25;
let grid: Map<string, PlaceFeature[]> | null = null;
let shapes: { type: 'FeatureCollection'; features: PlaceFeature[] } | null = null;

function buildGrid() {
  if (grid) return grid;
  grid = new Map();
  const list = places().list;
  for (let i = 0; i < list.length; i++) {
    const p = list[i], g = GROUP[p.kind];
    const f: PlaceFeature = { type: 'Feature', geometry: { type: 'Point', coordinates: [p.point.lon, p.point.lat] }, properties: { i, image: `place-${g}`, z: FROM_ZOOM[g], rank: RANK[g], name: p.name } };
    const k = `${Math.floor(p.point.lon / CELL)},${Math.floor(p.point.lat / CELL)}`;
    const bucket = grid.get(k);
    if (bucket) bucket.push(f); else grid.set(k, [f]);
  }
  return grid;
}

/** Every place as map features, or only those in the padded viewport box when given (B34). */
export function placeShapes(box?: number[] | null) {
  if (!box) {
    return (shapes ??= {
      type: 'FeatureCollection',
      features: [...buildGrid().values()].flat(),
    });
  }
  const [w, s, e, n] = box;
  const g = buildGrid();
  const features: PlaceFeature[] = [];
  const x0 = Math.floor((w - 0.08) / CELL), x1 = Math.floor((e + 0.08) / CELL);
  const y0 = Math.floor((s - 0.08) / CELL), y1 = Math.floor((n + 0.08) / CELL);
  // Wide view: skip individual cell culling if it covers most of Victoria.
  if ((x1 - x0 + 1) * (y1 - y0 + 1) > 120) return placeShapes();
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    const bucket = g.get(`${x},${y}`);
    if (bucket) for (let i = 0; i < bucket.length; i++) features.push(bucket[i]);
  }
  return { type: 'FeatureCollection', features };
}

export const PlaceLayer = memo(function PlaceLayer({ under, onPick, box }: { under?: string; onPick?: (p: Place) => void; box?: number[] | null }) {
  const { c } = useLook();
  const cellKey = box ? `${Math.floor((box[0] - 0.08) / CELL)},${Math.floor((box[1] - 0.08) / CELL)},${Math.floor((box[2] + 0.08) / CELL)},${Math.floor((box[3] + 0.08) / CELL)}` : 'all';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const data = useMemo(() => placeShapes(box), [cellKey]);
  return (
    <>
      <Images images={PLACE_IMAGES} />
      <GeoJSONSource id="places" data={data as never} {...(onPick ? { onPress: (e: NativeSyntheticEvent<PressEventWithFeatures>) => {
        e.stopPropagation?.(); // not also a tap away on the map (D33)
        const p = places().list[Number(e.nativeEvent.features[0]?.properties?.i)];
        if (p) onPick(p);
      } } : {})}>
        <Layer type="symbol" id="place-marks" {...(under ? { beforeId: under } : {})} filter={['>=', ['zoom'], ['get', 'z']] as never}
          layout={{ 'icon-image': ['get', 'image'] as never, 'symbol-sort-key': ['get', 'rank'] as never, 'icon-padding': [1, 1, 1, 1],
            'text-field': ['step', ['zoom'], '', 15, ['get', 'name']] as never, 'text-font': ['NotoSansRegular'], 'text-size': 12,
            'text-anchor': 'left', 'text-offset': [1.1, 0], 'text-optional': true, 'text-max-width': 9 }}
          paint={{ 'text-color': c.ink, 'text-halo-color': c.page, 'text-halo-width': 1.5 }} />
      </GeoJSONSource>
    </>
  );
});

/** What a tapped place is, and Directions to it where the map has them. */
export function PlaceStrip({ place, onClose, onDirections, go = 'Directions' }: { place: Place; onClose: () => void; onDirections?: (p: Place) => void; go?: string }) {
  const { c, ui } = useLook();
  return (
    <View style={[s.strip, { backgroundColor: c.page, borderTopColor: c.rule }]} accessibilityLiveRegion="polite" testID="place-strip">
      <View style={s.head}>
        <View style={s.grow}>
          <Text style={ui.name} selectable>{place.name}</Text>
          <Text style={ui.detail} selectable>{KIND[place.kind]}. {placeSource(place)}</Text>
        </View>
        <Pressable style={s.close} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close"><Text style={ui.btnText}>Close</Text></Pressable>
      </View>
      {onDirections && (
        <Pressable style={[ui.btn, ui.main]} onPress={() => onDirections(place)} accessibilityRole="button" accessibilityLabel={go.startsWith('Directions') ? `Directions to ${place.name}` : `${go} ${place.name}`} testID="place-directions">
          <Text style={[ui.btnText, ui.mainText]}>{go}</Text>
        </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  strip: { alignSelf: 'stretch', borderTopWidth: 1, paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
  head: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  grow: { flex: 1, gap: 2 },
  close: { minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center' },
});
