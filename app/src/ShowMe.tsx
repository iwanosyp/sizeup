// Show me (D95, U5): the place a road message is about, on a map of its own over the drive, north up,
// with everything known about it, so the crew can decide for themselves whether to go around it. The
// turn above stays, and is still spoken. Facts only; DTP's words are quoted as DTP's.
import { Camera, type CameraRef, GeoJSONSource, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BlockIcon } from './BlockIcon.tsx';
import type { Point } from './location.ts';
import { MapCredit, useMapStyle } from './mapParts.tsx';
import { fitView } from './mapView.ts';
import { BACK_M, kindOf, longer } from './messages.ts';
import type { Route } from './nav/route.ts';
import type { Drive } from './nav/useDrive.ts';
import { type Block, blockText } from './nav/way.ts';
import { PlaceLayer } from './PlaceLayer.tsx';
import { SatelliteLayer } from './Satellite.tsx';
import type { Marker as MarkerKind } from './settings.ts';
import { font, themed } from './theme.ts';
import { useLook } from './ui.tsx';
import { metresBetween } from './water.ts';
import { You } from './You.tsx';

const UNDER = 'address_label';
/** The way round is drawn in view this far from the place. */
const ROUND_M = 1500;
/** Shown at least this far each way, so one spot isn't all there is on the map. */
const LEAST = 0.004;
const TRIES = 5;

type Props = {
  block: Block; place: { line: Point[] | null; at: Point }; rows: [string, string][];
  drive: Drive; route: Point[]; marker: MarkerKind;
  onAround: () => void; onDismiss: () => void; onBack: () => void;
  /** "Back to the drive", or "Back to the map" before directions. */
  back: string;
};

const feature = (points: Point[]) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: points.map((p) => [p.lon, p.lat]) } });

export function ShowMe({ block, place, rows, drive: d, route, marker, onAround, onDismiss, onBack, back }: Props) {
  const { mode, c, ui } = useLook();
  const s = sheet(mode);
  const { style, error } = useMapStyle(place.at, mode, true);
  const camera = useRef<CameraRef>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [touched, setTouched] = useState(0);
  const p = d.progress, live = !!p && !!d.route;

  // The way round, worked out on the phone. Not taken until it is asked for.
  const [round, setRound] = useState<Route | null | undefined>(undefined);
  const { tryAround } = d;
  useEffect(() => {
    if (!live) return;
    let on = true, timer: ReturnType<typeof setTimeout> | undefined, left = TRIES;
    const go = () => tryAround(block.off).then((r) => { if (!on) return; if (r === undefined && --left) timer = setTimeout(go, 1000); else setRound(r ?? null); });
    go();
    return () => { on = false; clearTimeout(timer); };
  }, [block.id, live, tryAround]); // eslint-disable-line react-hooks/exhaustive-deps

  // Back to the drive by itself before the next turn. Opened closer than that, it waits for the turn after.
  const toNext = p && p.next !== null && !p.arrived ? p.toNext : Infinity, was = useRef(toNext);
  useEffect(() => { if (was.current > BACK_M && toNext <= BACK_M) onBack(); was.current = toNext; }, [toNext]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const h = BackHandler.addEventListener('hardwareBackPress', () => { onBack(); return true; }); return () => h.remove(); }, [onBack]);

  const view = useMemo(() => {
    if (!size) return null;
    const near = [...(place.line ?? [place.at]), ...(round?.points.filter((q) => metresBetween(q, place.at) < ROUND_M) ?? [])];
    const wide = LEAST / Math.cos((place.at.lat * Math.PI) / 180);
    return fitView([...near, { lat: place.at.lat + LEAST, lon: place.at.lon + wide }, { lat: place.at.lat - LEAST, lon: place.at.lon - wide }], size, 12, 24);
  }, [size, place, round]);
  const opening = useMemo(() => view && { center: [view.lon, view.lat] as [number, number], zoom: view.zoom }, [!view, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const move = () => { if (view && !touched) camera.current?.easeTo({ center: [view.lon, view.lat], zoom: view.zoom, bearing: 0, duration: 300 }); };
  useEffect(move, [view]); // eslint-disable-line react-hooks/exhaustive-deps

  const way = useMemo(() => feature(route), [route]), other = useMemo(() => round && feature(round.points), [round]), shut = useMemo(() => place.line && feature(place.line), [place]);
  // A short screen: the three buttons share a row, so what is known has room above them.
  const [tall, setTall] = useState(0), short = tall > 0 && tall < 480;
  const kind = kindOf(block), went = d.around(block.off);
  const more = round && p ? longer(round.time - p.secsLeft) : null;
  const around = went === 'finding' || (live && round === undefined) ? 'Finding another way...' : went === 'none' || round === null ? 'No other way found' : 'Go around it';
  return (
    <View style={s.all} onLayout={(e) => setTall(e.nativeEvent.layout.height)} testID="show-me" accessibilityViewIsModal>
      <View style={s.map} onLayout={(e) => { const { width: w, height: h } = e.nativeEvent.layout; if (w && h && (w !== size?.w || h !== size?.h)) setSize({ w, h }); }}>
        {error ? <Text style={ui.body}>{error}</Text> : !style || !opening ? <ActivityIndicator color={c.ink} style={{ flex: 1 }} /> : (
          <Map key={mode} style={{ flex: 1 }} mapStyle={style as never} logo={false} attribution={false} compass={false} touchRotate={false} touchPitch={false} onDidFinishLoadingMap={move}
            onRegionWillChange={(e) => { if (e.nativeEvent.userInteraction) setTouched((n) => n + 1); }}>
            <Camera ref={camera} initialViewState={opening} />
            <SatelliteLayer style={style} />
            <PlaceLayer under={UNDER} />
            <GeoJSONSource id="show-route" data={way as never}>
              <Layer type="line" id="show-route-edge" beforeId={UNDER} layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.white, 'line-width': 11 }} />
              <Layer type="line" id="show-route-line" beforeId={UNDER} layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.azure, 'line-width': 7 }} />
            </GeoJSONSource>
            {other && (
              <GeoJSONSource id="show-round" data={other as never}>
                <Layer type="line" id="show-round-edge" beforeId={UNDER} layout={{ 'line-join': 'round' }} paint={{ 'line-color': c.black, 'line-width': 8 }} />
                <Layer type="line" id="show-round-line" beforeId={UNDER} layout={{ 'line-join': 'round' }} paint={{ 'line-color': c.white, 'line-width': 4, 'line-dasharray': [2, 1.4] }} />
              </GeoJSONSource>
            )}
            {shut && (
              <GeoJSONSource id="show-shut" data={shut as never}>
                <Layer type="line" id="show-shut-edge" beforeId={UNDER} layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.white, 'line-width': 12 }} />
                <Layer type="line" id="show-shut-line" beforeId={UNDER} layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.magenta, 'line-width': 8 }} />
              </GeoJSONSource>
            )}
            {d.you && <Marker id="you" lngLat={[d.you.point.lon, d.you.point.lat]}><You marker={marker} turn={d.you.heading} /></Marker>}
            <Marker id="place" lngLat={[place.at.lon, place.at.lat]}><BlockIcon kind={kind} size={34} /></Marker>
          </Map>
        )}
        {/* What each line is, since the way round is only here. */}
        <View style={s.keys} pointerEvents="none">
          <View style={s.key}><View style={[s.dash, { backgroundColor: c.azure }]} /><Text style={ui.small}>Your route</Text></View>
          {other && <View style={s.key} testID="show-round-key"><View style={s.dash}><View style={[s.bit, { backgroundColor: c.ink }]} /><View style={[s.bit, { backgroundColor: c.ink }]} /></View><Text style={ui.small}>Way round</Text></View>}
        </View>
        {style && <MapCredit map={style} style={{ right: 8, bottom: 8 }} touched={touched} />}
      </View>
      <View style={[s.foot, short && s.footShort]}>
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 6 }}>
          <View style={s.head}>
            <BlockIcon kind={kind} size={30} />
            <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
              <Text style={s.title}>{blockText(block, p?.along ?? 0).replace(/(\d) (?=(m|km|t)\b)/g, '$1\u00a0')}</Text>
              {!!block.road && <Text style={ui.body}>{block.road}</Text>}
              {!!block.keep && <Text style={ui.name}>{block.keep}</Text>}
            </View>
          </View>
          {rows.map(([k, v]) => (
            <View key={k} style={s.row}>
              <Text style={[ui.small, s.label]}>{k}</Text>
              <Text style={[ui.body, { flex: 1 }]} selectable>{v}</Text>
            </View>
          ))}
        </ScrollView>
        <View style={s.buttons}>
          <Pressable style={[ui.btn, s.btn, short && { flex: 1.7 }, s.main, around !== 'Go around it' && s.off]} disabled={around !== 'Go around it'} onPress={onAround} accessibilityRole="button" accessibilityState={{ disabled: around !== 'Go around it' }}
            accessibilityLabel={more && around === 'Go around it' ? `Go around it, ${more}` : around}>
            <Text style={[ui.btnText, { color: c.white, textAlign: 'center' }]}>{around}{more && around === 'Go around it' ? `\n${more}` : ''}</Text>
          </Pressable>
          <Pressable style={[ui.btn, s.btn]} onPress={onDismiss} accessibilityRole="button"><Text style={ui.btnText}>Dismiss</Text></Pressable>
          {short && <Pressable style={[ui.btn, s.btn, { flex: 0.7 }]} onPress={onBack} accessibilityRole="button" accessibilityLabel={back}><Text style={ui.btnText}>Back</Text></Pressable>}
        </View>
        {!short && <Pressable style={ui.btn} onPress={onBack} accessibilityRole="button"><Text style={ui.btnText}>{back}</Text></Pressable>}
      </View>
    </View>
  );
}

const sheet = themed((c) => StyleSheet.create({
  all: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 20, backgroundColor: c.page },
  map: { flex: 1, minHeight: 100, overflow: 'hidden' },
  footShort: { paddingVertical: 8, gap: 8 },
  keys: { position: 'absolute', left: 8, top: 8, gap: 4, backgroundColor: c.page, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 4 },
  key: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dash: { width: 24, height: 5, flexDirection: 'row', gap: 4 },
  bit: { width: 10, height: 5 },
  foot: { maxHeight: '66%', paddingHorizontal: 16, paddingVertical: 12, gap: 10, borderTopWidth: 1, borderTopColor: c.rule },
  head: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  title: { color: c.ink, fontFamily: font.bold, fontSize: 22, lineHeight: 28 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'baseline' },
  label: { width: 84 },
  buttons: { flexDirection: 'row', gap: 10 },
  btn: { flex: 1, minHeight: 56, paddingHorizontal: 8 },
  main: { backgroundColor: c.azure, borderColor: c.azure },
  off: { opacity: 0.6 },
}));
