// CFA's incidents on the job map and the directions map (D22, docs/map-icons.md): the same
// icons as the incidents map, made from iconPaths.ts by tools/incident-icons.mjs. Drawn by the
// map, under the pin, the hydrants and the labels; going ones on top. Tapping one on the job
// map says what it is in CFA's words.
import { GeoJSONSource, Images, Layer, type PressEventWithFeatures } from '@maplibre/maplibre-react-native';
import { memo, useMemo } from 'react';
import type { NativeSyntheticEvent } from 'react-native';
import { type Incident, type IncidentFeed, incidentShapes } from './incidents.ts';

const IMAGES = {
  'incident-fire-going': require('../assets/incident/fire-going.png'),
  'incident-fire-held': require('../assets/incident/fire-held.png'),
  'incident-building-going': require('../assets/incident/building-going.png'),
  'incident-building-held': require('../assets/incident/building-held.png'),
  'incident-vehicle-going': require('../assets/incident/vehicle-going.png'),
  'incident-vehicle-held': require('../assets/incident/vehicle-held.png'),
  'incident-medical-going': require('../assets/incident/medical-going.png'),
  'incident-medical-held': require('../assets/incident/medical-held.png'),
  'incident-washaway-going': require('../assets/incident/washaway-going.png'),
  'incident-washaway-held': require('../assets/incident/washaway-held.png'),
  'incident-other-going': require('../assets/incident/other-going.png'),
  'incident-other-held': require('../assets/incident/other-held.png'),
};

export const IncidentLayer = memo(function IncidentLayer({ feed, under, onPick }: { feed: IncidentFeed | null; under?: string; onPick?: (i: Incident) => void }) {
  const shapes = useMemo(() => incidentShapes(feed), [feed]);
  if (!shapes.features.length) return null;
  return (
    <>
      <Images images={IMAGES} />
      <GeoJSONSource id="incidents" data={shapes as never} {...(onPick ? { onPress: (e: NativeSyntheticEvent<PressEventWithFeatures>) => {
        e.stopPropagation?.(); // not also a tap away on the map (D33)
        const i = Number(e.nativeEvent.features[0]?.properties?.i);
        if (feed && feed.items[i]) onPick(feed.items[i]);
      } } : {})}>
        <Layer type="symbol" id="incident-marks" {...(under ? { beforeId: under } : {})}
          layout={{ 'icon-image': ['get', 'image'], 'icon-size': ['get', 'size'], 'symbol-sort-key': ['get', 'top'], 'icon-allow-overlap': true, 'icon-ignore-placement': true }} />
      </GeoJSONSource>
    </>
  );
});
