// The wind moving on a map: thin streaks with a fading tail, white by night and black by day
// (D21, W2), drawn by the map itself so they go under the pin, the hydrants, the marker and
// every box. They turn with the map. Each streak fades in, drifts and fades out on its own
// clock, so they never all jump back at once. Sums in wind.ts.
import { GeoJSONSource, Images, Layer } from '@maplibre/maplibre-react-native';
import { memo, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, AppState } from 'react-native';
import type { Point } from './location.ts';
import { metresPer } from './mapView.ts';
import { useLook } from './ui.tsx';
import type { Forecast } from './weather.ts';
import { type Flow, flowOf, streaks } from './wind.ts';

const IMAGES = { 'wind-night': require('../assets/wind/night.png'), 'wind-day': require('../assets/wind/day.png') };
/** About 12 steps a second: smooth enough at these speeds, and light on the phone. */
export const STEP_MS = 80;

/** The phone's own "remove animations" setting. */
export function useStill(): boolean {
  const [still, setStill] = useState(false);
  useEffect(() => {
    let on = true;
    AccessibilityInfo.isReduceMotionEnabled?.().then((x) => { if (on) setStill(x); }, () => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setStill);
    return () => { on = false; sub?.remove(); };
  }, []);
  return still;
}

type Props = {
  f: Forecast | null; now: number;
  /** The job: the streaks' grid is fixed to it. */
  anchor: Point;
  /** Where the map is looking, and its zoom, roughly: the set is made again when it moves far. */
  centre: Point; zoom: number;
  /** How far from the centre to cover, in screen points. A tilted map sees further. */
  reach: number;
  /** The first label layer of the style, to go under the words. */
  under?: string;
  /** The member's Wind arrows switch (D21). */
  on?: boolean;
};

export const WindLayer = memo(function WindLayer({ f, now, anchor, centre, zoom, reach, under, on = true }: Props) {
  const flow = flowOf(f, now, useStill());
  if (!flow || !on) return null;
  return <Streaks flow={flow} anchor={anchor} centre={centre} zoom={zoom} reach={reach} under={under} />;
});

function Streaks({ flow, anchor, centre, zoom, reach, under }: { flow: NonNullable<Flow> } & Omit<Props, 'f' | 'now' | 'on'>) {
  const { mode } = useLook();
  // The window they cover moves in steps: a third of the reach, or half a zoom level.
  const z = Math.round(zoom * 2) / 2, step = (reach / 3) * metresPer(anchor.lat, z) / 111_320;
  const cLat = Math.round(centre.lat / step) * step, cLon = Math.round(centre.lon / step) * step;

  const [ms, setMs] = useState(0);
  const [awake, setAwake] = useState(AppState.currentState !== 'background');
  useEffect(() => { const s = AppState.addEventListener('change', (x) => setAwake(x === 'active')); return () => s.remove(); }, []);
  useEffect(() => {
    if (!flow.moving || !awake) return;
    const start = Date.now() - ms;
    const t = setInterval(() => setMs(Date.now() - start), STEP_MS);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow.moving, awake]);

  const points = useMemo(() => ({
    type: 'FeatureCollection',
    features: streaks(anchor, { lat: cLat, lon: cLon }, z, flow.to, reach, ms, flow.pace, flow.moving)
      .map((p) => ({ type: 'Feature', properties: { a: p.a }, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } })),
  }), [anchor, cLat, cLon, z, flow.to, flow.pace, flow.moving, reach, ms]);

  return (
    <>
      <Images images={IMAGES} />
      <GeoJSONSource id="wind" data={points as never}>
        <Layer type="symbol" id="wind-arrows" {...(under ? { beforeId: under } : {})}
          layout={{
            'icon-image': `wind-${mode}`, 'icon-allow-overlap': true, 'icon-ignore-placement': true,
            'icon-rotate': flow.to, 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map',
          }}
          paint={{ 'icon-opacity': ['get', 'a'] as never }} />
      </GeoJSONSource>
    </>
  );
}
