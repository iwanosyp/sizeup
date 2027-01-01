// Directions, full screen (docs/directions-first.md, Directions): the next turn, the map
// turned the way the truck is going, the wind or what is ahead, and time and distance left.
// Finding the way, following it and speaking are in nav/useDrive.ts.
import { PowerLayer } from './PowerLayer.tsx';
import { PlaceLayer } from './PlaceLayer.tsx';
import { Camera, type CameraRef, GeoJSONSource, Layer, Map, Marker, type ViewStateChangeEvent } from '@maplibre/maplibre-react-native';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, type NativeSyntheticEvent, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { Point } from './location.ts';
import { SatelliteLayer } from './Satellite.tsx';
import { TopoLayer } from './TopoLayer.tsx';
import { MapCredit, NorthUp, Pin, ROUGH, useMapAlong } from './mapParts.tsx';
import { ONLINE } from './GetDistrict.tsx';
import { headline, phrase, showDistance } from './nav/route.ts';
import type { Drive } from './nav/useDrive.ts';
import { type Block, blockText } from './nav/way.ts';
import type { Marker as MarkerKind, View as ViewKind } from './settings.ts';
import { font, themed } from './theme.ts';
import { TurnIcon } from './TurnIcon.tsx';
import { useLook, Warning } from './ui.tsx';
import { dist, type Ranked } from './water.ts';
import type { Forecast } from './weather.ts';
import { CloseRing, type Ends, Swipe } from './Popup.tsx';
import { clock } from './time.ts';
import { type FolderItem, WindDot } from './WindDot.tsx';
import { openNow, REOPEN_M } from './messages.ts';
import { BESIDE_STACK, LocationButton, MapStack, ROUND, type StackItem } from './MapStack.tsx';
import { WindLayer } from './WindLayer.tsx';
import { HotspotLayer } from './HotspotLayer.tsx';
import { IncidentLayer } from './IncidentLayer.tsx';
import { WarningLayer } from './WarningLayer.tsx';
import { AHEAD_M, crossingText, type WarningFeed } from './warnings.ts';
import { LIMITS_FROM, markLevel, marksAt, type RoadMark } from './roadMarks.ts';
import { RoadMarksLayer } from './RoadMarksLayer.tsx';
import type { IncidentFeed } from './incidents.ts';
import type { HotspotFeed } from './hotspots.ts';
import { You } from './You.tsx';
import type { Tablet } from './tablet.ts';
import { MarkedWaterLayer } from './MarkedWater.tsx';
import { useMarkedWater } from './markedWaterStore.ts';

/** "8 min", "1 h 5 min" */
export const minutes = (secs: number) => { const m = Math.max(1, Math.round(secs / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
/** The route starts from a rough position (D113). */
export const roughLine = (m: number) => `Your position is only good to about ${dist(m)}. The first turns may be wrong.`;
/** "8 min, 6.1 km" for the bar, or null before there is a route. */
export function left({ progress: p, step }: Drive): string | null {
  if (!p) return null;
  return p.arrived ? (step?.off ? `End of the route. ${step.to ? 'The hydrant' : 'The job'} is about ${showDistance(step.off)} off the road` : step?.to ? 'At the hydrant' : 'At the job') : `${minutes(p.secsLeft)}, ${showDistance(p.metresLeft)}`;
}

/** "Arrive about 16:41": the time left, from now. Not once it is there, nor while the way or the position is in doubt. */
export const arrival = ({ progress: p, lost }: Drive, now: number): string | null =>
  p && !p.arrived && !p.offRoute && !lost ? `Arrive about ${clock(now + p.secsLeft * 1000)}` : null;

/** Keeps a number and its unit on one line. */
const whole = (t: string) => t.replace(/(\d) (?=(m|km|t)\b)/g, '$1\u00a0');

/** The road's first label layer: the route goes under the words and over the roads. */
const UNDER = 'address_label';
/** Where the truck sits, from the top of the map: low, to leave room for the road ahead. The same in Ahead and Overhead (D23), so a swap moves only the map. */
export const TRUCK_AT = 0.72;

type Props = {
  drive: Drive;
  to: Point;
  /** The job itself, for the small map, even on the way to a hydrant. */
  job: Point;
  /** The numbered hydrants. */
  hydrants: Ranked[];
  /** What is ahead, and the buttons on it; what is in the folder, what was just dismissed, and the notices about missing data (D95). */
  coming: Coming; acts: RoadActs; items: FolderItem[]; undo: { words: string; go: () => void } | null; missing: string[];
  /** Show me, over the map and under the turn. */
  over?: ReactNode;
  /** VicEmergency's warnings, drawn under the route. */
  warnings?: WarningFeed | null;
  /** The Warnings switch, and the marks on the route, drawn at any zoom (D109). */
  warned?: boolean; onWay?: Set<string>;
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
  /** On a tablet (N27): sideways the turn and what is ahead are in the panel (DriveTop), not here. */
  tab?: Tablet | null;
};

const NO_MARKS: RoadMark[] = [];

/** Time and distance left, and the address and suburb, always there while directions run: nobody was made to check it. onStop ends directions and spoken turns; the job stays (D24). */
export function DirectionsBar({ drive: d, now, title, onStop, tab = null, menu = null }: { drive: Drive; now: number; title: string; onStop: () => void; tab?: Tablet | null; /** On a tablet, which has no strip. */ menu?: ReactNode }) {
  const { mode, ui } = useLook();
  const s = sheet(mode);
  const at = arrival(d, now);
  const time = !d.progress!.arrived && (
    <View>
      <Text style={[s.left, tab && { fontSize: tab.time, lineHeight: tab.time * 1.2 }]} maxFontSizeMultiplier={1.2}>{left(d)}</Text>
      {at && <Text style={ui.name} testID="arrival">{at}</Text>}
    </View>
  );
  // In a sideways tablet's panel the time has a line of its own: beside the buttons it wraps.
  return (
    <View style={s.bar}>
      {tab?.side && time}
      <View style={[s.barRow, tab?.side && { marginTop: -6 }]}>
        <View style={[s.grow, s.barText, tab && { gap: 2 }]}>
          {!tab?.side && time}
          <Text style={tab ? ui.body : ui.address} numberOfLines={2}>{title}</Text>
        </View>
        <Pressable style={[ui.btn, s.end]} onPress={onStop} accessibilityRole="button" accessibilityLabel="Stop directions"><Text style={ui.btnText}>Stop</Text></Pressable>
        {menu}
      </View>
    </View>
  );
}

/** What is ahead, and what the road message does with it (D95). */
export type Coming = {
  next: Block | undefined; after: Block | undefined; quiet: Block | null; area: Block | null;
  /** The road message is open: for its first seconds, and again within 1 km until the truck is past. Between them it is in the folder. */
  box: boolean;
  /** Within 1 km: it can be dismissed from here too. */
  near: boolean;
};
/** What is ahead: the next thing to warn of and the one after it, or else one quiet line. blocks and warnings: without what the crew dismissed. */
export function comingUp(d: Drive, blocks: Block[] | null | undefined, into: Block[], fresh: (b: Block) => boolean): Coming {
  const p = d.progress;
  if (!p) return { next: undefined, after: undefined, quiet: null, area: null, box: false, near: false };
  // Planned works (D81) are quiet: kept out of the warning, shown like an area ahead instead.
  const all = d.ahead(blocks), coming = all.filter((b) => !b.quiet), next = coming[0], after = coming[1];
  const near = !!next && next.at - p.along <= REOPEN_M, box = !!next && openNow(next, p.along, fresh(next));
  // Power lines are on the Job page and the maps, never a notice (D115).
  const quiet = !box ? all.find((b) => b.quiet && !b.power && b.at - p.along <= AHEAD_M) ?? null : null;
  // An area ahead, from 2 km before the edge until the truck is across: then the shaded map shows the rest.
  // It waits behind any road warning, is never spoken, and has no Go around it: the crew may be going there on purpose.
  const area = !box && !quiet ? into.find((b) => b.at - p.along > 0 && b.at - p.along <= AHEAD_M) ?? null : null;
  return { next, after, quiet, area, box, near };
}

/** The warning's words and its buttons: Show me, Go around it and, close to it, Dismiss. band: the buttons are in a row under the words. */
function useStop(d: Drive, { next, after, box, near }: Coming, band: boolean, acts: RoadActs) {
  const { mode, c, ui } = useLook();
  const s = sheet(mode);
  if (!next || !box) return null;
  const p = d.progress!, went = d.around(next.off);
  // Further off, the X folds it as its time would, and it opens again within 1 km. Close to it, the X dismisses it.
  const { ends, onFold } = acts.timed(next), away = near ? () => acts.onDismiss(next) : onFold;
  const small = [next.road, after && `then ${blockText(after, p.along).replace(/^./, (x) => x.toLowerCase())}`].filter(Boolean).join(', ');
  return {
    away,
    words: (
      <>
        <View style={s.stopTop}>
          <Text style={[ui.stopText, s.grow]}>{whole(blockText(next, p.along))}</Text>
          <CloseRing label={`${near ? 'Dismiss' : 'Close'}. ${next.text}`} onPress={away} ends={near ? null : ends} color={c.white} />
        </View>
        {!!next.detail && <Text style={ui.stopDetail}>{next.detail}</Text>}
        {!!next.keep && <Text style={ui.stopDetail}>{whole(`${next.keep}. ${went === 'finding' ? 'Finding another way...' : 'No other way found.'}`)}</Text>}
        {!!small && <Text style={ui.stopDetail}>{whole(small)}</Text>}
      </>
    ),
    buttons: (
      <View style={band ? s.aroundRow : { gap: 6 }}>
        <Pressable style={[s.around, band && s.aroundBand]} onPress={() => acts.onShow(next)} accessibilityRole="button"><Text style={s.aroundText}>Show me</Text></Pressable>
        <Pressable style={[s.around, band && s.aroundBand]} onPress={() => d.goAround(next.off)} disabled={went === 'finding'} accessibilityRole="button">
          <Text style={s.aroundText}>{went === 'finding' ? 'Finding another way...' : went === 'none' ? 'No other way found' : 'Go around it'}</Text>
        </Pressable>
      </View>
    ),
  };
}

/** What a road message's buttons do (D95). */
export type RoadActs = {
  onShow: (b: Block) => void; onDismiss: (b: Block) => void;
  /** In its first seconds: when it folds by itself, and folding it now (D115). */ timed: (b: Block) => { ends: Ends; onFold: () => void };
  /** A warning area ahead, dismissed. */ onArea: (b: Block) => void;
};

/** The next turn, over the map, or at the top of a tablet's panel. */
function TurnBand({ drive: d, tab }: { drive: Drive; tab: Tablet | null }) {
  const { mode, c, ui } = useLook();
  const s = sheet(mode);
  const p = d.progress!, step = d.step;
  const road = [s.road, tab && { fontSize: tab.road, lineHeight: tab.road * 1.2 }];
  const top = (label: string, onPress: (() => void) | null, children: ReactNode) => (
    <Pressable style={s.top} onPress={onPress ?? undefined} disabled={!onPress} accessibilityRole={onPress ? 'button' : 'text'} accessibilityLabel={label} accessibilityLiveRegion={onPress ? 'none' : 'polite'} testID="turn">{children}</Pressable>
  );
  return p.offRoute ? top('Off the route. Finding a new way', null, <><ActivityIndicator color={c.ink} size="large" /><Text style={[road, s.grow]}>Off the route. Finding a new way...</Text></>)
    : p.arrived ? top(left(d)!, null, <><TurnIcon turn="arrive" size={64} color={c.ink} back={c.page} /><Text style={[road, s.grow]}>{left(d)}</Text></>)
    : step ? top(`In ${showDistance(p.toNext)}, ${phrase(step)}. Tap to hear it.`, d.repeat, (
      <>
        <TurnIcon turn={step.turn} bend={step.bend} size={tab?.icon ?? 72} color={c.ink} back={c.page} />
        <View style={s.grow}>
          <Text style={[s.far, tab && { fontSize: tab.far, lineHeight: tab.far * 1.1 }]} maxFontSizeMultiplier={1.2}>{showDistance(p.toNext)}</Text>
          {step.turn === 'roundabout' && <Text style={ui.name}>Roundabout, exit {step.exit}</Text>}
          <Text style={road} numberOfLines={2} maxFontSizeMultiplier={1.2}>{headline(step)}</Text>
        </View>
        {d.then && <View style={s.then}><Text style={ui.name}>Then</Text><TurnIcon turn={d.then.turn} bend={d.then.bend} size={36} color={c.ink} back={c.page} /></View>}
      </>
    )) : null;
}

/** The top of a sideways tablet's panel (N27): the turn, then what is ahead, so neither covers the map. */
export function DriveTop({ drive: d, coming, acts, tab }: { drive: Drive; coming: Coming; acts: RoadActs; tab: Tablet }) {
  const { mode, ui } = useLook();
  const s = sheet(mode);
  const p = d.progress!, { quiet, area } = coming;
  const stop = useStop(d, coming, true, acts);
  return (
    <View>
      <TurnBand drive={d} tab={tab} />
      {stop && <Swipe style={s.panelStop} onAway={stop.away} testID="panel-stop">{stop.words}{stop.buttons}</Swipe>}
      {quiet && <Swipe style={s.panelQuiet} onAway={() => acts.onDismiss(quiet)} live testID="works-ahead"><View style={s.grow}><Text style={ui.name}>{whole(blockText(quiet, p.along))}</Text>{!!quiet.road && <Text style={ui.small} numberOfLines={1}>{quiet.road}</Text>}</View><CloseRing label={`Dismiss. ${quiet.text}`} onPress={() => acts.onDismiss(quiet)} /></Swipe>}
      {area && <Swipe style={s.panelQuiet} onAway={() => acts.onArea(area)} live testID="warning-ahead"><View style={s.grow}><Text style={ui.name}>{crossingText(area, p.along)}</Text>{!!area.detail && <Text style={ui.small} numberOfLines={2}>{area.detail}</Text>}</View><CloseRing label={`Dismiss. ${area.text}`} onPress={() => acts.onArea(area)} /></Swipe>}
    </View>
  );
}

export function Directions({ drive: d, to, job, hydrants, coming, acts, items, undo, missing, over: cover, forecast, windBusy, now, hotspots = null, incidents = null, warnings = null, warned = true, onWay, marker, view = 'ahead', onView = () => {}, arrows = true, onArrows = () => {}, topo = false, marks = NO_MARKS, mark = null, onMark = () => {}, stack, shown = true, tab = null }: Props) {
  const marked = useMarkedWater();
  const { mode, c, ui } = useLook();
  const s = sheet(mode);
  const win = useWindowDimensions();
  // The streets where the truck is, not only in the job's district (D78): it can start in another one.
  const { style, rough, online, error, past } = useMapAlong(to, d.you!.point, mode, { w: win.width, h: win.height });
  // On the rough map while the street map downloads (P13), said with the other notices.
  const notes = useMemo(() => [...missing, ...(rough ? [ROUGH] : []), ...(online ? [ONLINE] : []), ...(past && !rough ? [past] : [])], [rough, online, past, missing]);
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
  // Zoomed out by hand, only the marks on the route, and the one tapped (D109).
  const level = following ? LIMITS_FROM : markLevel(looked);
  const drawn = useMemo(() => marksAt(marks, level, (m) => m.id === mark || !!onWay?.has(m.id)), [marks, level, mark, onWay]);
  useEffect(() => {
    if (!following || !height || !loaded) return;
    camera.current?.easeTo({
      center: [you.point.lon, you.point.lat], bearing: facing, pitch: over ? 0 : 50, zoom,
      padding: { top: height * (2 * at - 1), bottom: 0, left: 0, right: 0 }, duration: 1000, easing: 'linear',
    });
  }, [following, height, loaded, you.point.lat, you.point.lon, facing, zoom, over, at]);

  const { next, after, quiet, area, box, near } = coming, side = !!tab?.side;

  // The warning floats beside the truck where there is room under the wind. On a short screen (a small phone, or
  // a browser's bars) it would cover the wind change, so it goes in a band above the map instead.
  const [room, setRoom] = useState(0);
  const [upperH, setUpperH] = useState(0);
  const [lowerH, setLowerH] = useState(0);
  const warning = box ? `${next!.id}|${after?.id}|${near}|${room}|${upperH}` : '';
  const [tight, setTight] = useState(''); // the warning that didn't fit
  useEffect(() => { if (warning && room && lowerH && 12 + upperH + 8 + lowerH + ABOVE_STACK > room) setTight(warning); }, [warning, room, upperH, lowerH]);
  const band = box && !side && (!!tab || tight === warning);
  const crowded = band && height > 0 && height < 12 + upperH + 8 + ABOVE_STACK; // the wind and the stack side by side
  const stop = useStop(d, coming, band, acts);

  const rawCentre = following || !looking ? you.point : looking;
  const cLat = Math.round(rawCentre.lat * 200) / 200, cLon = Math.round(rawCentre.lon * 200) / 200;
  const windCentre = useMemo(() => ({ lat: cLat, lon: cLon }), [cLat, cLon]);
  const pickMark = useCallback((id: string | null) => { markedAt.current = Date.now(); onMark(id); }, [onMark]);

  return (
    <View style={{ flex: 1 }}>
      {!side && <TurnBand drive={d} tab={tab} />}

      <View style={{ flex: 1 }} testID="directions-room" onLayout={(e) => setRoom(e.nativeEvent.layout.height)}>
      {band && <Swipe style={s.band} onAway={() => stop?.away()} testID="warning-band"><View style={{ gap: 2 }}>{stop?.words}</View>{stop?.buttons}</Swipe>}
      <View style={s.map} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
        {error ? <Text style={s.msg}>{error}</Text> : !style ? <ActivityIndicator color={c.ink} style={{ flex: 1 }} /> : (
          <Map key={mode} style={{ flex: 1 }} mapStyle={style as never} logo={false} attribution={false} compass={false} onPress={() => { if (mark && Date.now() - markedAt.current > 300) onMark(null); }}
            onDidFinishLoadingMap={() => setLoaded(true)}
            onRegionWillChange={(e: NativeSyntheticEvent<ViewStateChangeEvent>) => { if (e.nativeEvent.userInteraction) { setTouched((n) => n + 1); setTurned(Math.round(e.nativeEvent.bearing)); setFollowing(false); } }}
            onRegionIsChanging={(e: NativeSyntheticEvent<ViewStateChangeEvent>) => { bearingTo.current?.(e.nativeEvent.bearing); if (e.nativeEvent.userInteraction) { setTurned(Math.round(e.nativeEvent.bearing)); setFollowing(false); } }}
            onRegionDidChange={(e: NativeSyntheticEvent<ViewStateChangeEvent>) => { bearingTo.current?.(e.nativeEvent.bearing); setTurned(Math.round(e.nativeEvent.bearing)); setLooking({ lon: e.nativeEvent.center[0], lat: e.nativeEvent.center[1] }); setLooked(e.nativeEvent.zoom); }}>
            <Camera ref={camera} initialViewState={opening} />
            <TopoLayer on={topo} style={style} />
            <SatelliteLayer style={style} />
            <PowerLayer under={UNDER} />
            <PlaceLayer under={UNDER} box={[windCentre.lon - 0.15, windCentre.lat - 0.15, windCentre.lon + 0.15, windCentre.lat + 0.15]} />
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
            <WindLayer on={arrows} f={forecast} now={now} anchor={job} centre={windCentre} zoom={following || !looking ? zoom : looked} reach={Math.max(600, height * 2.2)} under={UNDER} />
            <WarningLayer feed={warnings} off={!warned} light under="route-edge" />
            <HotspotLayer feed={hotspots} now={now} under={UNDER} />
            <IncidentLayer feed={incidents} under={UNDER} />
            <RoadMarksLayer marks={drawn} picked={mark} under={UNDER} onPick={pickMark} />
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
          <WindDot f={forecast} busy={windBusy} now={now} bearing={following ? facing : turned} notes={notes} items={items} undo={undo} room={height > 0 ? height - 24 : undefined} />
          <View style={s.grow} pointerEvents="none">
            {!d.lost && d.rough !== null && <View style={s.back} testID="rough-start"><Warning>{roughLine(d.rough)}</Warning></View>}
            {d.lost && !p.arrived && <View style={s.back}><Warning>GPS lost. Showing your last position.</Warning></View>}
          </View>
          {!following && Math.abs(((turned + 540) % 360) - 180) > 1 && <NorthUp bearing={turned} onPress={() => { camera.current?.easeTo({ center: [(looking ?? you.point).lon, (looking ?? you.point).lat], zoom: looked, bearing: 0, duration: 300 }); setTurned(0); }} />}
        </View>

        {/* A warning on the way stays out of the stack, just above it. */}
        {quiet && !side && (
          <View pointerEvents="box-none" style={s.lower}>
            <Swipe style={s.area} onAway={() => acts.onDismiss(quiet)} live testID="works-ahead">
              <View style={s.areaIn}>
                <Text style={ui.name}>{whole(blockText(quiet, p.along))}</Text>
                {!!quiet.road && <Text style={ui.small} numberOfLines={1}>{quiet.road}</Text>}
              </View>
              <CloseRing label={`Dismiss. ${quiet.text}`} onPress={() => acts.onDismiss(quiet)} />
            </Swipe>
          </View>
        )}
        {area && !side && (
          <View pointerEvents="box-none" style={s.lower}>
            <Swipe style={s.area} onAway={() => acts.onArea(area)} live testID="warning-ahead">
              <View style={s.areaIn}>
                <Text style={ui.name}>{crossingText(area, p.along)}</Text>
                {!!area.detail && <Text style={ui.small} numberOfLines={2}>{area.detail}</Text>}
              </View>
              <CloseRing label={`Dismiss. ${area.text}`} onPress={() => acts.onArea(area)} />
            </Swipe>
          </View>
        )}
        {box && !band && !side && (
          <View pointerEvents="box-none" style={s.lower}>
            <View testID="warning-box" onLayout={(e) => setLowerH(e.nativeEvent.layout.height)} style={s.stopBox}><Swipe style={s.stop} onAway={() => stop?.away()}>{stop?.words}{stop?.buttons}</Swipe></View>
          </View>
        )}
        {style && <MapCredit map={style} style={crowded ? { ...BESIDE_STACK, left: undefined, right: 12 + ROUND + 8 } : BESIDE_STACK} touched={touched + (crowded ? 1 : 0)} />}
        <LocationButton next={!following ? 'centre' : over ? 'ahead' : 'overhead'} onPress={() => { if (!following) setFollowing(true); else onView(over ? 'ahead' : 'overhead'); }} />
      </View>
      <MapStack items={stack} shown={shown} />
      {cover}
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
  upper: { zIndex: 5, position: 'absolute', left: 12, right: 12, top: 12, flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  back: { backgroundColor: c.page, borderRadius: 4, alignSelf: 'flex-start' },
  // Above the stack, kept to the left, off the marker in the middle.
  lower: { position: 'absolute', left: 12, right: 12, bottom: 12 + ROUND + 12, alignItems: 'flex-start' },
  area: { maxWidth: '60%', backgroundColor: c.page, borderWidth: 2, borderColor: c.ink, borderRadius: 4, paddingLeft: 12, paddingRight: 4, paddingVertical: 8, gap: 6, flexDirection: 'row', alignItems: 'center' },
  areaIn: { flexShrink: 1, gap: 2 },
  stopTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 4, marginRight: -8 },
  stopBox: { maxWidth: '45%' },
  stop: { backgroundColor: c.magenta, borderRadius: 4, paddingHorizontal: 12, paddingVertical: 8, gap: 4 },
  band: { gap: 8, backgroundColor: c.magenta, paddingHorizontal: 16, paddingVertical: 8 },
  aroundRow: { flexDirection: 'row', gap: 8 },
  aroundBand: { flexGrow: 1, paddingHorizontal: 8 },
  around: { minHeight: 48, borderWidth: 2, borderColor: c.white, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  aroundText: { color: c.white, fontFamily: font.bold, fontSize: 17, textAlign: 'center' },
  panelStop: { backgroundColor: c.magenta, paddingHorizontal: 16, paddingVertical: 10, gap: 4 },
  panelQuiet: { paddingHorizontal: 16, paddingVertical: 8, gap: 8, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: c.rule },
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
