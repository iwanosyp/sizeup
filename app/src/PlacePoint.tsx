// Placing the point: the map moves under a fixed pin in the middle, and Done keeps
// wherever the pin is. Cancel changes nothing.
import { Camera, GeoJSONSource, Layer, Map, type MapRef } from '@maplibre/maplibre-react-native';
import { type ComponentProps, useRef } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Point } from './location.ts';
import { MapCredit, Pin, useMapStyle, noMap } from './mapParts.tsx';
import { font, themed } from './theme.ts';
import { Tick, useLook, Warning } from './ui.tsx';

const BELLARINE: Point = { lat: -38.2, lon: 144.6 };

type Props = {
  point: Point | null;
  /** Where to open when there is no point yet: the suburb found, or the member's area. */
  start: Point | null;
  /** Where the point came in, marked with a ring once it has been moved. */
  original?: Point | null;
  /** What the pin is for: the job unless told otherwise. */
  what?: string;
  onDone: (p: Point) => void;
  onCancel: () => void;
};

export function PlacePoint({ point, start, original, what = 'the job', onDone, onCancel }: Props) {
  const now = useLook();
  // It keeps the look it opened with: a new map would lose the member's place.
  const mode = useRef(now.mode).current;
  const { c, ui } = now;
  const s = sheet(now.mode);
  const { style, error, src } = useMapStyle(point ?? start, mode);
  const map = useRef<MapRef>(null);
  const centre = useRef(point ?? start ?? BELLARINE).current;
  const from = original ?? point;

  async function done() {
    const ll = await map.current?.getCenter();
    if (ll) onDone({ lat: Math.round(ll[1] * 1e6) / 1e6, lon: Math.round(ll[0] * 1e6) / 1e6 });
  }

  return (
    <View style={s.wrap}>
      {error ? <Text style={s.msg}>The offline map did not load: {error}</Text>
        : !style ? <ActivityIndicator color={c.ink} style={{ flex: 1 }} />
        : (
          <Map ref={map} style={{ flex: 1 }} mapStyle={style as never} logo={false} attribution={false} touchRotate={false} touchPitch={false} compass={false}>
            <Camera initialViewState={{ center: [centre.lon, centre.lat], zoom: point ? 16 : start ? 13 : 11 }} />
            {from && (
              <GeoJSONSource id="orig" data={{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [from.lon, from.lat] } } as never}>
                <Layer type="circle" id="orig-ring" paint={{ 'circle-radius': 7, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': c.quiet, 'circle-stroke-width': 2 }} />
              </GeoJSONSource>
            )}
          </Map>
        )}
      {style && <View pointerEvents="none" style={s.pin}><Pin /></View>}
      {/* The bar covers the foot of the map here, so the credit goes top left. */}
      {style && <MapCredit style={{ top: 8, bottom: undefined }} />}
      <View style={s.bar}>
        {noMap(src) && <Warning>{noMap(src)}</Warning>}
        <Text style={ui.body}>Move the map until the pin is on {what}.</Text>
        <View style={s.row}>
          <Pressable style={[ui.btn, s.grow]} onPress={onCancel} accessibilityRole="button"><Text style={ui.btnText}>Cancel</Text></Pressable>
          <Pressable style={[ui.btn, s.grow, ui.main]} onPress={done} accessibilityRole="button"><Text style={[ui.btnText, ui.mainText]}>Done</Text></Pressable>
        </View>
      </View>
    </View>
  );
}

const sheet = themed((c) => StyleSheet.create({
  wrap: { flex: 1, overflow: 'hidden', backgroundColor: c.page },
  msg: { flex: 1, color: c.ink, fontFamily: font.regular, fontSize: 17, padding: 16 },
  pin: { position: 'absolute', left: '50%', top: '50%', marginLeft: -17, marginTop: -41 },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: c.page, borderTopWidth: 1, borderTopColor: c.rule, padding: 16, gap: 12 },
  row: { flexDirection: 'row', gap: 8 },
  grow: { flex: 1 },
}));
