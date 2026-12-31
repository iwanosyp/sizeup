// Power lines of 66 kV and up on the maps (data points plan, step 11), close in only: a thin dashed
// line in the quiet grey, so it is never taken for a road or a track, with its voltage written along
// it, so the colour never carries the meaning alone. Under the places, hydrants and marks.
import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';
import { memo } from 'react';
import { type Power, powerShapes, readPower } from './power.ts';
import { useLook } from './ui.tsx';

/** From this zoom on: about 3 km across a phone. */
export const POWER_ZOOM = 13;

let carried: Power | null = null;
/** The lines carried in the app, read once. */
export const power = (): Power => (carried ??= readPower(require('../assets/power.json')));
let shapes: ReturnType<typeof powerShapes> | null = null;

export const PowerLayer = memo(function PowerLayer({ under }: { under?: string }) {
  const { c } = useLook();
  return (
    <GeoJSONSource id="power" data={(shapes ??= powerShapes(power())) as never}>
      <Layer type="line" id="power-lines" minzoom={POWER_ZOOM} {...(under ? { beforeId: under } : {})}
        paint={{ 'line-color': c.quiet, 'line-width': 1.5, 'line-dasharray': [6, 2, 1, 2] }} />
      <Layer type="symbol" id="power-kv" minzoom={14} {...(under ? { beforeId: under } : {})}
        layout={{ 'symbol-placement': 'line', 'text-field': ['get', 'kv'] as never, 'text-font': ['NotoSansRegular'], 'text-size': 11, 'symbol-spacing': 400 }}
        paint={{ 'text-color': c.quiet, 'text-halo-color': c.page, 'text-halo-width': 1.5 }} />
    </GeoJSONSource>
  );
});
