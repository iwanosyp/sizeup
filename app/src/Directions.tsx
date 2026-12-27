// Directions, full screen (docs/directions-first.md, Directions): the next turn, the map
// turned the way the truck is going, the wind or what is ahead, and time and distance left.
// Finding the way, following it and speaking are in nav/useDrive.ts.
import { Camera, type CameraRef, GeoJSONSource, Layer, Map, Marker, type ViewStateChangeEvent } from '@maplibre/maplibre-react-native';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, type NativeSyntheticEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Point } from './location.ts';
import { TopoLayer } from './TopoLayer.tsx';
import { MapCredit, NorthUp, Pin, useMapStyle } from './mapParts.tsx';
import { headline, phrase, showDistance } from './nav/route.ts';
import type { Drive } from './nav/useDrive.ts';
import { type Block, blockText } from './nav/way.ts';
import type { Marker as MarkerKind, View as ViewKind } from './settings.ts';
import { font, themed } from './theme.ts';
import { TurnIcon } from './TurnIcon.tsx';
import { useLook, Warning } from './ui.tsx';
import type { Ranked } from './water.ts';
import type { Forecast } from './weather.ts';
import { WindBox } from './WindBox.tsx';
import { BESIDE_STACK, LocationButton, MapStack, ROUND, type StackItem } from './MapStack.tsx';
import { WindLayer } from './WindLayer.tsx';
import { HotspotLayer } from './HotspotLayer.tsx';
import { IncidentLayer } from './IncidentLayer.tsx';
import type { RoadMark } from './roadMarks.ts';
import { RoadMarksLayer } from './RoadMarksLayer.tsx';
import type { IncidentFeed } from './incidents.ts';
import type { HotspotFeed } from './hotspots.ts';
import { You } from './You.tsx';
import { MarkedWaterLayer } from './MarkedWater.tsx';
import { useMarkedWater } from './markedWaterStore.ts';

/** "8 min", "1 h 5 min" */
export const minutes = (secs: number) => { const m = Math.max(1, Math.round(secs / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
/** "8 min, 6.1 km" for the bar, or null before there is a route. */
export function left({ progress: p, step }: Drive): string | null {
  if (!p) return null;
  return p.arrived ? (step?.off ? `End of the route. ${step.to ? 'The hydrant' : 'The job'} is about ${showDistance(step.off)} off the road` : step?.to ? 'At the hydrant' : 'At the job') : `${minutes(p.secsLeft)}, ${showDistance(p.metresLeft)}`;
}

/** Keeps a number and its unit on one line. */
const whole = (t: string) => t.replace(/(\d) (?=(m|km|t)\b)/g, '$1\u00a0');

/** The road's first label layer: the route goes under the words and over the roads. */
const UNDER = 'address_label';
/** Where the truck sits, from the top of the map: low, to leave room for the road ahead. */
/** Where the dot sits down the screen, the same in Ahead and Overhead (D23), so a swap moves only the map. */
export const TRUCK_AT = 0.72;

type Props = {
  drive: Drive;
  to: Point;
  /** The job itself, for the small map, even on the way to a hydrant. */
  job: Point;
  /** The numbered hydrants. */
  hydrants: Ranked[];
  blocks: Block[] | null | undefined;
  forecast: Forecast | null; windBusy: boolean; now: number;
  hotspots?: HotspotFeed | null;
  /** CFA's incidents, with their icons (D22). */
  incidents?: IncidentFeed | null;
  marker: MarkerKind;
  /** Ahead: tilted, turning with the truck. Overhead: flat, north up (D21). */
  view?: ViewKind; onView?: (v: ViewKind) => void;
  /** The Wind arrows switch (D21): in the stack, and the wind box turns them on and off too. */
  arrows?: boolean; onArrows?: (on: boolean) => void;
  /** The Topo switch (D36), in the stack. */
  topo?: boolean;
  /** Closures, hazards, limits and fords (N22), and the one tapped, whose words are in the bar below. */
  marks?: RoadMark[]; mark?: string | null; onMark?: (id: string | null) => void;
  /** The map's layers and controls, bottom left (D46). */
  stack: StackItem[];
  /** False while the Job page is over it. */
  shown?: boolean;
};

const NO_MARKS: RoadMark[] = [];

/** Time and distance left, and the address and suburb, always there while directions run: nobody was made to check it. */
/** onStop ends directions and spoken turns; the job stays (D24). */
export function DirectionsBar({ drive: d, title, onStop }: { drive: Drive; title: string; onStop: () => void }) {
  const { mode, ui } = useLook();
  const s = sheet(mode);
  return (
    <View style={[s.bar, s.barRow]}>
      <View style={[s.grow, s.barText]}>
        {!d.progress!.arrived && <Text style={s.left} maxFontSizeMultiplier={1.2}>{left(d)}</Text>}
        <Text style={ui.address} numberOfLines={2}>{title}</Text>
      </View>
      <Pressable style={[ui.btn, s.end]} onPress={onStop} accessibilityRole="button" accessibilityLabel="Stop directions"><Text style={ui.btnText}>Stop</Text></Pressable>
    </View>
  );
}

export function Directions({ drive: d, to, job, hydrants, blocks, forecast, windBusy, now, hotspots = null, incidents = null, marker, view = 'ahead', onView = () => {}, arrows = true, onArrows = () => {}, topo = false, marks = NO_MARKS, mark = null, onMark = () => {}, stack, shown = true }: Props) {
  const marked = useMarkedWater();
  const { mode, c, ui } = useLook();
  const s = sheet(mode);
  const { style, error } = useMapStyle(to, mode);
  const camera = useRef<CameraRef>(null);
  const [height, setHeight] = useState(0);
  const markedAt = useRef(0); // a tap on a mark can also reach the map: that is not a tap away
  const [loaded, setLoaded] = useState(false);
  const [following, setFollowing] = useState(true);
  const [looking, setLooking] = useState<Point | null>(null); // where the map was left, once dragged
  const [touched, setTouched] = useState(0); // for the credit, which shrinks once the map is touched
  const [turned, setTurned] = useState(0); // the map's own angle, once a finger has moved it
  const p = d.progress!, route = d.route!, you = d.you!, off = p.offRoute;
  const over = view === 'overhead';
  // The way up the screen while following: the road ahead, or north when overhead.
  const facing = over ? 0 : off && you.heading !== null ? you.heading : p.bearing;
  const at = TRUCK_AT;
  // The map's angle as it turns, to the frame: the arrow turns with the map, never ahead of it (D23).
  const bearingTo = useRef<((b: number) => void) | null>(null);

  const line = useMemo(() => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route.points.map((q) => [q.lon, q.lat]) } }), [route]);
  const end = route.points[route.points.length - 1], offRoad = route.steps[route.steps.length - 1]?.off;
  const gap = useMemo(() => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[end.lon, end.lat], [to.lon, to.lat]] } }), [end, to]);

  // Fixed for as long as the map is drawn; every later move goes through the camera.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const opening = useMemo(() => ({ center: [you.point.lon, you.point.lat] as [number, number], zoom: 16, bearing: facing, pitch: over ? 0 : 50 }), [mode]);
  useEffect(() => { setLoaded(false); }, [mode]);
  const zoom = p.toNext < 300 ? 16.6 : p.toNext > 1500 ? 15 : 15.8;
  const [looked, setLooked] = useState(16); // the zoom the map was left at, once dragged
  useEffect(() => {
    if (!following || !height || !loaded) return;
    camera.current?.easeTo({
      center: [you.point.lon, you.point.lat], bearing: facing, pitch: over ? 0 : 50, zoom,
      padding: { top: height * (2 * at - 1), bottom: 0, left: 0, right: 0 }, duration: 1000, easing: 'linear',
    });
  }, [following, height, loaded, you.point.lat, you.point.lon, facing, zoom, over, at]);

  const coming = d.ahead(blocks), next = coming[0], after = coming[1];
  const small = (b: Block) => [b.road, after && after !== b && `then ${blockText(after, p.along).replace(/^./, (x) => x.toLowerCase())}`].filter(Boolean).join(', ');

  const top = (label: string, onPress: (() => void) | null, children: ReactNode) => (
    <Pressable style={s.top} onPress={onPress ?? undefined} disabled={!onPress} accessibilityRole={onPress ? 'button' : 'text'} accessibilityLabel={label} accessibilityLiveRegion={onPress ? 'none' : 'polite'}>{children}</Pressable>
  );
  const step = d.step;

  // The warning floats beside the truck where there is room under the wind. On a short screen (a small phone, or
  // a browser's bars) it would cover the wind change, so it goes in a band above the map instead.
  const [room, setRoom] = useState(0);
  const [upperH, setUpperH] = useState(0);
  const [lowerH, setLowerH] = useState(0);
  const warning = next ? `${next.id}|${after?.id}|${room}|${upperH}` : '';
  const [tight, setTight] = useState(''); // the warning that didn't fit
  useEffect(() => { if (warning && room && lowerH && 12 + upperH + 8 + lowerH + ABOVE_STACK > room) setTight(warning); }, [warning, room, upperH, lowerH]);
  const band = !!next && tight === warning;
  const crowded = band && height > 0 && height < 12 + upperH + 8 + ABOVE_STACK; // the wind and the stack side by side
  const went = next ? d.around(next.off) : null;
  const words = next && (
    <>
      <Text style={ui.stopText}>{whole(blockText(next, p.along))}</Text>
      {!!next.detail && <Text style={ui.stopDetail}>{next.detail}</Text>}
      {!!next.keep && <Text style={ui.stopDetail}>{whole(`${next.keep}. ${went === 'finding' ? 'Finding another way...' : 'No other way found.'}`)}</Text>}
      {!!small(next) && <Text style={ui.stopDetail}>{whole(small(next))}</Text>}
    </>
  );
  const goAround = next && (
    <Pressable style={[s.around, band && s.aroundBand]} onPress={() => d.goAround(next.off)} disabled={went === 'finding'} accessibilityRole="button">
      <Text style={s.aroundText}>{went === 'finding' ? 'Finding another way...' : went === 'none' ? 'No other way found' : 'Go around it'}</Text>
    </Pressable>
  );

  return (
    <View style={{ flex: 1 }}>
      {off ? top('Off the route. Finding a new way', null, <><ActivityIndicator color={c.ink} size="large" /><Text style={[s.road, s.grow]}>Off the route. Finding a new way...</Text></>)
        : p.arrived ? top(left(d)!, null, <><TurnIcon turn="arrive" size={64} color={c.ink} back={c.page} /><Text style={[s.road, s.grow]}>{left(d)}</Text></>)
        : step && top(`In ${showDistance(p.toNext)}, ${phrase(step)}. Tap to hear it.`, d.repeat, (
          <>
            <TurnIcon turn={step.turn} size={72} color={c.ink} back={c.page} />
            <View style={s.grow}>
              <Text style={s.far} maxFontSizeMultiplier={1.2}>{showDistance(p.toNext)}</Text>
              {step.turn === 'roundabout' && <Text style={ui.name}>Roundabout, exit {step.exit}</Text>}
              <Text style={s.road} numberOfLines={2} maxFontSizeMultiplier={1.2}>{headline(step)}</Text>
            </View>
            {d.then && <View style={s.then}><Text style={ui.name}>Then</Text><TurnIcon turn={d.then.turn} size={36} color={c.ink} back={c.page} /></View>}
          </>
        ))}

      <View style={{ flex: 1 }} testID="directions-room" onLayout={(e) => setRoom(e.nativeEvent.layout.height)}>
      {band && <View style={s.band} testID="warning-band"><View style={[s.grow, { gap: 2 }]}>{words}</View>{goAround}</View>}
      <View style={s.map} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
        {error ? <Text style={s.msg}>The offline map did not load: {error}</Text> : !style ? <ActivityIndicator color={c.ink} style={{ flex: 1 }} /> : (
          <Map key={mode} style={{ flex: 1 }} mapStyle={style as never} logo={false} attribution={false} compass={false} onPress={() => { if (mark && Date.now() - markedAt.current > 300) onMark(null); }}
            onDidFinishLoadingMap={() => setLoaded(true)}
            onRegionWillChange={(e: NativeSyntheticEvent<ViewStateChangeEvent>) => { if (e.nativeEvent.userInteraction) { setTouched((n) => n + 1); setTurned(e.nativeEvent.bearing); setFollowing(false); } }}
            onRegionIsChanging={(e: NativeSyntheticEvent<ViewStateChangeEvent>) => { bearingTo.current?.(e.nativeEvent.bearing); if (e.nativeEvent.userInteraction) { setTurned(e.nativeEvent.bearing); setFollowing(false); } }}
            onRegionDidChange={(e: NativeSyntheticEvent<ViewStateChangeEvent>) => { bearingTo.current?.(e.nativeEvent.bearing); setTurned(e.nativeEvent.bearing); setLooking({ lon: e.nativeEvent.center[0], lat: e.nativeEvent.center[1] }); setLooked(e.nativeEvent.zoom); }}>
            <Camera ref={camera} initialViewState={opening} />
            <TopoLayer on={topo} style={style} />
            <GeoJSONSource id="route" data={line as never}>
              <Layer type="line" id="route-edge" beforeId={UNDER} layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.white, 'line-width': 15 }} />
              <Layer type="line" id="route-line" beforeId={UNDER} layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.azure, 'line-width': 10 }} />
            </GeoJSONSource>
            {offRoad && (
              <GeoJSONSource id="gap" data={gap as never}>
                <Layer type="line" id="gap-line" paint={{ 'line-color': c.ink, 'line-width': 3, 'line-dasharray': [1, 2] }} />
              </GeoJSONSource>
            )}
            {/* A tilted map sees a long way up the screen. */}
            <WindLayer on={arrows} f={forecast} now={now} anchor={job} centre={following || !looking ? you.point : looking} zoom={following || !looking ? zoom : looked} reach={Math.max(600, height * 2.2)} under={UNDER} />
            <HotspotLayer feed={hotspots} now={now} under={UNDER} />
            <IncidentLayer feed={incidents} under={UNDER} />
            <RoadMarksLayer marks={marks} picked={mark} under={UNDER} onPick={(id) => { markedAt.current = Date.now(); onMark(id); }} />
            {/* Water the crew marked on a deployment, crossed out (N17). */}
            <MarkedWaterLayer notes={marked} />
            <Marker id="to" lngLat={[to.lon, to.lat]} anchor="bottom"><Pin /></Marker>
            {!following && <Marker id="you" lngLat={[you.point.lon, you.point.lat]}><You marker={marker} turn={you.heading === null ? null : you.heading - turned} /></Marker>}
          </Map>
        )}

        {/* While following, the marker stays put on the screen and the map moves under it, so it never jumps. */}
        {following && style && height > 0 && (
          <View pointerEvents="none" style={[s.you, { top: height * at - 26 }]}><Following marker={marker} heading={you.heading} facing={facing} sink={bearingTo} /></View>
        )}

        <View pointerEvents="box-none" style={[s.upper, crowded && { left: BESIDE_STACK.left }]} onLayout={(e) => setUpperH(e.nativeEvent.layout.height)}>
          <WindBox f={forecast} busy={windBusy} now={now} bearing={following ? facing : turned} arrows={arrows} full onPress={() => onArrows(!arrows)} />
          <View style={s.grow} pointerEvents="none">
            {d.lost && !p.arrived && <View style={s.back}><Warning>No GPS. You may not be where this shows.</Warning></View>}
          </View>
          {!following && Math.abs(((turned + 540) % 360) - 180) > 1 && <NorthUp bearing={turned} onPress={() => { camera.current?.easeTo({ center: [(looking ?? you.point).lon, (looking ?? you.point).lat], zoom: looked, bearing: 0, duration: 300 }); setTurned(0); }} />}
        </View>

        {/* A warning on the way stays out of the stack, just above it. */}
        {next && !band && (
          <View pointerEvents="box-none" style={s.lower}>
            <View style={s.stop} onLayout={(e) => setLowerH(e.nativeEvent.layout.height)}>{words}{goAround}</View>
          </View>
        )}
        {style && <MapCredit style={crowded ? { ...BESIDE_STACK, left: undefined, right: 12 + ROUND + 8 } : BESIDE_STACK} touched={touched + (crowded ? 1 : 0)} />}
        <LocationButton next={!following ? 'centre' : over ? 'ahead' : 'overhead'} onPress={() => { if (!following) setFollowing(true); else onView(over ? 'ahead' : 'overhead'); }} />
      </View>
      <MapStack items={stack} shown={shown} />
      </View>

    </View>
  );
}

/** The stack's button, and the space above and below it. */
const ABOVE_STACK = 12 + ROUND + 12;

const sheet = themed((c) => StyleSheet.create({
  grow: { flex: 1 },
  top: { minHeight: 104, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.rule },
  far: { color: c.ink, fontFamily: font.bold, fontSize: 40, lineHeight: 46 },
  road: { color: c.ink, fontFamily: font.bold, fontSize: 22, lineHeight: 28 },
  then: { alignItems: 'center', borderLeftWidth: 1, borderLeftColor: c.rule, paddingLeft: 12 },
  map: { flex: 1, overflow: 'hidden', backgroundColor: c.page },
  msg: { color: c.ink, fontFamily: font.regular, fontSize: 17, padding: 16 },
  you: { position: 'absolute', left: 0, right: 0, height: 52, alignItems: 'center', justifyContent: 'center' },
  upper: { position: 'absolute', left: 12, right: 12, top: 12, flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  back: { backgroundColor: c.page, borderRadius: 4, alignSelf: 'flex-start' },
  // Above the stack, kept to the left, off the marker in the middle.
  lower: { position: 'absolute', left: 12, right: 12, bottom: 12 + ROUND + 12, alignItems: 'flex-start' },
  stop: { maxWidth: '41%', backgroundColor: c.magenta, borderRadius: 4, paddingHorizontal: 12, paddingVertical: 8, gap: 4 },
  band: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.magenta, paddingHorizontal: 16, paddingVertical: 8 },
  aroundBand: { maxWidth: '40%', paddingHorizontal: 10 },
  around: { minHeight: 48, borderWidth: 2, borderColor: c.white, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  aroundText: { color: c.white, fontFamily: font.bold, fontSize: 17, textAlign: 'center' },
  bar: { backgroundColor: c.page, borderTopWidth: 1, borderTopColor: c.rule, paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  barText: { gap: 10 },
  end: { minHeight: 56, minWidth: 84, justifyContent: 'center' },
  left: { color: c.ink, fontFamily: font.bold, fontSize: 28, lineHeight: 34 },
}));

/** The marker while following: it turns by the map's own angle as the map turns, so swapping Ahead and Overhead never leaves it pointing the wrong way. Its own state, so the map's frames don't redraw the screen. */
function Following({ marker, heading, facing, sink }: { marker: MarkerKind; heading: number | null; facing: number; sink: { current: ((b: number) => void) | null } }) {
  const [map, setMap] = useState<number | null>(null);
  useEffect(() => { sink.current = (b) => setMap((m) => (m !== null && Math.abs(m - b) < 0.5 ? m : b)); return () => { sink.current = null; }; }, [sink]);
  return <You marker={marker} turn={heading === null ? null : heading - (map ?? facing)} />;
}
