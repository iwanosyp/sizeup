// Placing the point: the map moves under a fixed pin in the middle, and Done keeps
// wherever the pin is. Cancel changes nothing. With layers, CFA's incidents and the open
// deployment's marks and marked water are drawn too (F39); a tapped mark brings the pin to it.
// Public buildings are always drawn (D80), and a tapped one brings the pin to it too.
import { Camera, type CameraRef, GeoJSONSource, Layer, Map, type MapRef, type ViewStateChangeEvent } from '@maplibre/maplibre-react-native';
import { NoMap } from './GetDistrict.tsx';
import { type ComponentProps, useRef, useState } from 'react';
import { DeploymentMarks } from './DeploymentMarks.tsx';
import { markName, type Mark } from './deployment.ts';
import { IncidentLayer } from './IncidentLayer.tsx';
import { type Incident, incidentWords } from './incidents.ts';
import { useIncidents } from './incidentsStore.ts';
import { MarkedWaterLayer } from './MarkedWater.tsx';
import { useDeploymentMarks, useMarkedWater } from './markedWaterStore.ts';
import { clock } from './time.ts';
import { PlaceLayer } from './PlaceLayer.tsx';
import { KIND, type Place } from './places.ts';
import { ActivityIndicator, type NativeSyntheticEvent, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { Point } from './location.ts';
import { SatelliteLayer } from './Satellite.tsx';
import { MapCredit, Pin, useMapAlong } from './mapParts.tsx';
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
  /** The pin was moved before (D95, U10): how far, and the way to put it back exactly where it came in. */
  moved?: { metres: number; onPutBack: () => void } | null;
  /** Incidents and deployment marks on the map. Off when choosing a station. */
  layers?: boolean;
};

export function PlacePoint({ point, start, original, what = 'the job', onDone, onCancel, moved = null, layers = true }: Props) {
  const now = useLook();
  // It keeps the look it opened with: a new map would lose the member's place.
  const mode = useRef(now.mode).current;
  const { c, ui } = now;
  const s = sheet(now.mode);
  const win = useWindowDimensions();
  const [at, setAt] = useState<Point | null>(point ?? start);
  const { style, error, src, past } = useMapAlong(point ?? start, at, mode, { w: win.width, h: win.height });
  const map = useRef<MapRef>(null);
  const camera = useRef<CameraRef>(null);
  const centre = useRef(point ?? start ?? BELLARINE).current;
  const from = original ?? point;
  const feed = useIncidents(layers).feed, marks = useDeploymentMarks(), water = useMarkedWater();
  const [inc, setInc] = useState<Incident | null>(null);
  const [mark, setMark] = useState<Mark | null>(null);
  const [plc, setPlc] = useState<Place | null>(null);
  const toPlace = (p: Place) => { setInc(null); setMark(null); setPlc(p); camera.current?.easeTo({ center: [p.point.lon, p.point.lat], duration: 300 }); };
  const toMark = (m: Mark) => { setInc(null); setPlc(null); setMark(m); camera.current?.easeTo({ center: [m.point.lon, m.point.lat], duration: 300 }); };

  async function done() {
    const ll = await map.current?.getCenter();
    if (ll) onDone({ lat: Math.round(ll[1] * 1e6) / 1e6, lon: Math.round(ll[0] * 1e6) / 1e6 });
  }

  return (
    <View style={s.wrap}>
      {error ? <Text style={s.msg}>{error}</Text>
        : !style ? <ActivityIndicator color={c.ink} style={{ flex: 1 }} />
        : (
          <Map ref={map} style={{ flex: 1 }} mapStyle={style as never} logo={false} attribution={false} touchRotate={false} touchPitch={false} compass={false}
            onRegionDidChange={(e: NativeSyntheticEvent<ViewStateChangeEvent>) => { const [lon, lat] = e.nativeEvent.center; setAt({ lat, lon }); }}>
            <Camera ref={camera} initialViewState={{ center: [centre.lon, centre.lat], zoom: point ? 16 : start ? 13 : 11 }} />
            <SatelliteLayer style={style} />
            {from && (
              <GeoJSONSource id="orig" data={{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [from.lon, from.lat] } } as never}>
                <Layer type="circle" id="orig-ring" paint={{ 'circle-radius': 7, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': c.quiet, 'circle-stroke-width': 2 }} />
              </GeoJSONSource>
            )}
            <PlaceLayer onPick={toPlace} />
            {layers && <IncidentLayer feed={feed} onPick={(i) => { setMark(null); setPlc(null); setInc(i); }} />}
            {layers && <MarkedWaterLayer notes={water} />}
            {layers && <DeploymentMarks marks={marks} now={Date.now()} chosen={mark?.id ?? null} onPress={toMark} />}
          </Map>
        )}
      {style && <View pointerEvents="none" style={s.pin}><Pin /></View>}
      {/* The bar covers the foot of the map here, so the credit goes top left. */}
      {style && <MapCredit map={style} style={{ top: 8, bottom: undefined }} />}
      <View style={s.bar}>
        <NoMap src={src} />
        {past && <Text style={ui.small} accessibilityLiveRegion="polite">{past}</Text>}
        {inc && (() => { const w = incidentWords(inc, centre); return <Text style={ui.body} accessibilityLiveRegion="polite"><Text style={ui.name}>{w.name}</Text>{w.how ? `, ${w.how}` : ''}. CFA incidents.</Text>; })()}
        {plc && <Text style={ui.body} accessibilityLiveRegion="polite"><Text style={ui.name}>{plc.name}</Text>, {KIND[plc.kind].toLowerCase()}. The pin is on it.</Text>}
        {mark && <Text style={ui.body} accessibilityLiveRegion="polite"><Text style={ui.name}>{markName(mark)}</Text>, marked {clock(mark.at)}. The pin is on it.</Text>}
        <Text style={ui.body}>Move the map until the pin is on {what}.</Text>
        {moved && (
          <View style={s.moved}>
            <Text style={[ui.small, { flex: 1 }]}>Moved {Math.round(moved.metres)} m by you. The ring is where it came in.</Text>
            <Pressable style={ui.link} onPress={moved.onPutBack} accessibilityRole="button" accessibilityLabel="Put the pin back where it came in"><Text style={ui.linkText}>Put it back</Text></Pressable>
          </View>
        )}
        <View style={s.row}>
          <Pressable style={[ui.btn, s.grow]} onPress={onCancel} accessibilityRole="button"><Text style={ui.btnText}>Cancel</Text></Pressable>
          <Pressable style={[ui.btn, s.grow, ui.main]} onPress={done} accessibilityRole="button"><Text style={[ui.btnText, ui.mainText]}>Save pin</Text></Pressable>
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
  moved: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: -6 },
  grow: { flex: 1 },
}));
