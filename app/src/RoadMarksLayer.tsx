// Closures, hazards, limits and fords on the job map and the directions map (N22, D46). The
// closed length lies under the words, the marks over the hydrants. The images are made from
// iconPaths.ts by tools/road-icons.mjs. Tapping one says what it is in the bar.
import { GeoJSONSource, Images, Layer, type PressEventWithFeatures } from '@maplibre/maplibre-react-native';
import { memo, useMemo } from 'react';
import type { NativeSyntheticEvent } from 'react-native';
import { markShapes, type RoadMark } from './roadMarks.ts';
import { useLook } from './ui.tsx';

export const ROAD_IMAGES = {
  'road-closed': require('../assets/road/closed.png'), 'road-hazard': require('../assets/road/hazard.png'), 'road-height': require('../assets/road/height.png'),
  'road-load': require('../assets/road/load.png'), 'road-ford': require('../assets/road/ford.png'), 'road-works': require('../assets/road/works.png'),
  'road-height-key': require('../assets/road/height-key.png'), 'road-load-key': require('../assets/road/load-key.png'),
};
const LINE = ['==', ['geometry-type'], 'LineString'], POINT = ['==', ['geometry-type'], 'Point'];

export const RoadMarksLayer = memo(function RoadMarksLayer({ marks, picked, under, onPick }: { marks: RoadMark[]; picked: string | null; under: string; onPick: (id: string) => void }) {
  const { c } = useLook();
  const shapes = useMemo(() => markShapes(marks), [marks]);
  if (!marks.length) return null;
  const width = (n: number) => ['interpolate', ['linear'], ['zoom'], 10, n * 0.6, 15, n];
  return (
    <>
      <Images images={ROAD_IMAGES} />
      <GeoJSONSource id="road-marks" data={shapes as never} onPress={(e: NativeSyntheticEvent<PressEventWithFeatures>) => {
        e.stopPropagation?.(); // not also a tap away on the map (D33)
        const all = e.nativeEvent.features, hit = all.find((f) => f.geometry?.type === 'Point') ?? all[0];
        if (hit) onPick(String(hit.properties?.id));
      }}>
        <Layer type="line" id="road-line-edge" beforeId={under} filter={LINE as never} layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.white, 'line-width': width(9) as never }} />
        <Layer type="line" id="road-line" beforeId={under} filter={LINE as never} layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': ['case', ['get', 'closed'], c.magenta, c.black] as never, 'line-width': width(5) as never }} />
        <Layer type="circle" id="road-picked" filter={['all', POINT, ['==', ['get', 'id'], picked ?? '']] as never} paint={{ 'circle-radius': 22, 'circle-color': c.white, 'circle-stroke-color': c.black, 'circle-stroke-width': 3 }} />
        {/* Its own layer, below, so one mark's words never cover another mark. */}
        <Layer type="symbol" id="road-label" filter={['all', POINT, ['!=', ['get', 'label'], '']] as never}
          layout={{ 'text-field': ['get', 'label'] as never, 'text-font': ['NotoSansMedium'], 'text-size': 14, 'text-anchor': 'top', 'text-offset': [0, 1.2] }}
          paint={{ 'text-color': c.ink, 'text-halo-color': c.page, 'text-halo-width': 2 }} />
        <Layer type="symbol" id="road-mark" filter={POINT as never}
          layout={{ 'icon-image': ['get', 'image'] as never, 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'symbol-sort-key': ['get', 'top'] as never,
            // The limit inside the height and load signs (F11).
            'text-field': ['get', 'sign'] as never, 'text-font': ['NotoSansMedium'], 'text-size': ['case', ['>', ['length', ['get', 'sign']], 4], 9, 11] as never,
            'text-allow-overlap': true, 'text-ignore-placement': true }}
          paint={{ 'text-color': '#070707' }} />
      </GeoJSONSource>
    </>
  );
});
