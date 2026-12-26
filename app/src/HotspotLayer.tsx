// Satellite hotspots on the job map and the directions map (docs/hotspots.md): a magenta
// square with a black edge by day and a white one at night, where black doesn't show on the
// grey land (D21), solid under 3 hours old, an outline after. Drawn by the map,
// under the pin, labels and boxes. Not on the small map.
import { GeoJSONSource, Images, Layer } from '@maplibre/maplibre-react-native';
import type { NativeSyntheticEvent } from 'react-native';
import type { PressEventWithFeatures } from '@maplibre/maplibre-react-native';
import { memo, useMemo } from 'react';
import { type Hotspot, type HotspotFeed, hotspotShapes } from './hotspots.ts';
import { useLook } from './ui.tsx';

const IMAGES = {
  'hotspot-new-day': require('../assets/hotspot/new.png'), 'hotspot-old-day': require('../assets/hotspot/old.png'),
  'hotspot-new-night': require('../assets/hotspot/new-night.png'), 'hotspot-old-night': require('../assets/hotspot/old-night.png'),
};

export const HotspotLayer = memo(function HotspotLayer({ feed, now, under, onPick }: { feed: HotspotFeed | null; now: number; under?: string; onPick?: (h: Hotspot) => void }) {
  // Redrawn when the feed is read again, and every 10 minutes for the age.
  const slot = Math.floor(now / 600_000), { mode } = useLook();
  const shapes = useMemo(() => hotspotShapes(feed, now), [feed, slot]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!shapes.features.length) return null;
  return (
    <>
      <Images images={IMAGES} />
      <GeoJSONSource id="hotspots" data={shapes as never} {...(onPick ? { onPress: (e: NativeSyntheticEvent<PressEventWithFeatures>) => {
        e.stopPropagation?.(); // not also a tap away on the map (D33)
        const i = Number(e.nativeEvent.features[0]?.properties?.i);
        if (feed && feed.items[i]) onPick(feed.items[i]);
      } } : {})}>
        <Layer type="symbol" id="hotspot-marks" {...(under ? { beforeId: under } : {})}
          layout={{ 'icon-image': ['case', ['get', 'old'], `hotspot-old-${mode}`, `hotspot-new-${mode}`], 'icon-allow-overlap': true, 'icon-ignore-placement': true }} />
      </GeoJSONSource>
    </>
  );
});
