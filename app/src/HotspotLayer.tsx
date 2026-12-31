// Satellite hotspots on the job map and the directions map (docs/hotspots.md): a magenta
// square with a black edge by day and a white one at night, where black doesn't show on the
// grey land (D21), solid under 3 hours old, an outline after. Drawn by the map,
// under the pin, labels and boxes. Not on the small map. Close in, each is drawn as the square
// of ground its satellite pixel covered, see-through, so a 2 km Himawari pixel never looks as
// exact as a 375 m VIIRS one (F45, `docs/mockups/f45-hotspots.html` (not in the public copy)). Never a fire's edge.
import { GeoJSONSource, Images, Layer } from '@maplibre/maplibre-react-native';
import type { NativeSyntheticEvent } from 'react-native';
import type { PressEventWithFeatures } from '@maplibre/maplibre-react-native';
import { memo, useMemo } from 'react';
import { type Hotspot, type HotspotFeed, hotspotShapes, hotspotSquares } from './hotspots.ts';
import { useLook } from './ui.tsx';

/** Closer than this the squares are drawn: a 375 m pixel is about 6 px across. Further out, the small square of D21. */
export const SQUARES_ZOOM = 11;
const MAGENTA = '#D1345B';

export const HOTSPOT_IMAGES = {
  'hotspot-new-day': require('../assets/hotspot/new.png'), 'hotspot-old-day': require('../assets/hotspot/old.png'),
  'hotspot-new-night': require('../assets/hotspot/new-night.png'), 'hotspot-old-night': require('../assets/hotspot/old-night.png'),
};

export const HotspotLayer = memo(function HotspotLayer({ feed, now, under, onPick }: { feed: HotspotFeed | null; now: number; under?: string; onPick?: (h: Hotspot) => void }) {
  // Redrawn when the feed is read again, and every 10 minutes for the age.
  const slot = Math.floor(now / 600_000), { mode } = useLook();
  const shapes = useMemo(() => hotspotShapes(feed, now), [feed, slot]); // eslint-disable-line react-hooks/exhaustive-deps
  const squares = useMemo(() => hotspotSquares(feed, now), [feed, slot]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!shapes.features.length) return null;
  const edge = mode === 'night' ? '#ffffff' : '#000000';
  const press = (e: NativeSyntheticEvent<PressEventWithFeatures>) => {
    e.stopPropagation?.(); // not also a tap away on the map (D33)
    // The sharpest square under the finger: drawn last, listed first.
    const i = Number(e.nativeEvent.features[0]?.properties?.i);
    if (feed && feed.items[i]) onPick!(feed.items[i]);
  };
  return (
    <>
      <Images images={HOTSPOT_IMAGES} />
      {squares.features.length > 0 && (
        <GeoJSONSource id="hotspot-squares" data={squares as never} {...(onPick ? { onPress: press } : {})}>
          <Layer type="fill" id="hotspot-fill" minzoom={SQUARES_ZOOM} {...(under ? { beforeId: under } : {})}
            paint={{ 'fill-color': MAGENTA, 'fill-opacity': ['case', ['get', 'old'], 0, 0.35] }} />
          <Layer type="line" id="hotspot-edge" minzoom={SQUARES_ZOOM} {...(under ? { beforeId: under } : {})}
            paint={{ 'line-color': ['case', ['get', 'old'], MAGENTA, edge], 'line-width': ['case', ['get', 'old'], 2, 1.5], 'line-opacity': 0.9 }} />
        </GeoJSONSource>
      )}
      <GeoJSONSource id="hotspots" data={shapes as never} {...(onPick ? { onPress: press } : {})}>
        <Layer type="symbol" id="hotspot-marks" maxzoom={SQUARES_ZOOM} {...(under ? { beforeId: under } : {})}
          layout={{ 'icon-image': ['case', ['get', 'old'], `hotspot-old-${mode}`, `hotspot-new-${mode}`], 'icon-allow-overlap': true, 'icon-ignore-placement': true }} />
      </GeoJSONSource>
    </>
  );
});
