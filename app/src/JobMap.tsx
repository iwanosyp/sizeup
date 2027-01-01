// The job map: full screen, north up. Drag it, pinch it, tap a hydrant
// (docs/directions-first.md, Job map). Where labels go is worked out in mapView.ts.
import { Camera, type CameraRef, GeoJSONSource, Layer, Map, Marker, type PressEventWithFeatures, type ViewStateChangeEvent } from '@maplibre/maplibre-react-native';
import { NoMap } from './GetDistrict.tsx';
import { type ComponentProps, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, type NativeSyntheticEvent, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { Point } from './location.ts';
import { hydrantDistance, hydrantHow, type Picked } from './mapNotes.ts';
import { MapCredit, NorthUp, Pin, ROUGH, useMapStyle, noMap } from './mapParts.tsx';
import { arrowAt, type Box, boundsOf, dropFor, fitView, LABEL_H, labelWidth, placeLabels, type Side, type Size, startZoom, type View as MapView, viewOf } from './mapView.ts';
import type { You } from './nav/useDrive.ts';
import type { Marker as MarkerKind } from './settings.ts';
import { font, themed } from './theme.ts';
import { thing } from './tablet.ts';
import { SatelliteLayer } from './Satellite.tsx';
import { TopoLayer } from './TopoLayer.tsx';
import { useLook, Warning } from './ui.tsx';
import type { Forecast } from './weather.ts';
import { WindLayer } from './WindLayer.tsx';
import { HotspotLayer } from './HotspotLayer.tsx';
import { IncidentLayer } from './IncidentLayer.tsx';
import { WarningLayer } from './WarningLayer.tsx';
import { WarningIcon, WarningPage, WarningStrip } from './WarningParts.tsx';
import { jobLine, OLD_MS, readAt, readWords, type Warning as VicWarning, type WarningFeed } from './warnings.ts';
import { countWords, markLevel, marksAt, reach, type RoadMark } from './roadMarks.ts';
import { RoadMarksLayer } from './RoadMarksLayer.tsx';
import { WaterGlyph } from './MapIcons.tsx';
import { BESIDE_STACK_WIDE, LocationButton, MapStack, ROUND, type StackItem } from './MapStack.tsx';
import { feedRead, type Incident, type IncidentFeed, incidentMore, incidentName, incidentWords } from './incidents.ts';
import { type Hotspot, type HotspotFeed, hotspotWords } from './hotspots.ts';
import { burnLine } from './fireDanger.ts';
import { bearing, metresBetween, type Ranked, type WaterPoint } from './water.ts';
import { useHydrantsIn, useRoadLines } from './waterStore.ts';
import { You as YouMark } from './You.tsx';
import { waterNote } from './deployment.ts';
import { MarkedWaterLayer } from './MarkedWater.tsx';
import { deploymentEdit, useDeploymentMarks, useMarkedWater } from './markedWaterStore.ts';
import { justClosed } from './anyTap.ts';
import { DeploymentMarks } from './DeploymentMarks.tsx';
import { type Deployment, type Mark as DepMark, markName, removeMark } from './deployment.ts';
import { clock as clockOf } from './time.ts';
import { PowerLayer } from './PowerLayer.tsx';
import { PlaceLayer, PlaceStrip } from './PlaceLayer.tsx';
import { type Place, placeGoTo } from './places.ts';
import { SpotMark, SpotStrip } from './SpotStrip.tsx';

/** Hydrants with a number and distance. The rest in view are plain dots. */
export const NUMBERED = 2;
/** On the Job page's close map: the nearest three, all in view, and no closer than zoom 17. */
const CLOSE = 3, CLOSE_ZOOM = 17;
/** Two taps this close together (ms) are one tap, heard twice. */
const SAME_TAP = 300;
const NO_MARKS: RoadMark[] = [];
/** How high the close map is. Its three hydrants are labelled with number and distance, as on the job map (D24). */
export const CLOSE_H = 240;

const ANCHOR = { right: 'left', left: 'right', below: 'top', above: 'bottom' } as const;
const offset = (side: Side, gap: number): [number, number] => (side === 'right' ? [gap, 0] : side === 'left' ? [-gap, 0] : side === 'below' ? [0, gap] : [0, -gap]);
const dot = (p: { lat: number; lon: number }) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } });
/** Two views that look the same to what follows the finger: the same half zoom level, and the same bearing to the degree. */
const sameShape = (a: MapView, b: MapView) => Math.round(a.zoom * 2) === Math.round(b.zoom * 2) && Math.round(a.bearing ?? 0) === Math.round(b.bearing ?? 0);
const lines = (all: Point[][]) => ({ type: 'FeatureCollection', features: all.map((l) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l.map((p) => [p.lon, p.lat]) } })) });

type Props = {
  /** Directions are being found: an empty spot tapped or held opens nothing (D112). */
  still?: boolean;
  /** Directions to a tapped incident (D77), as to a hydrant: the job stays the job. */
  onGoTo?: (p: Point, name: string, what?: string) => void;
  /** Other districts on the way to the job, offered with the job's own when it has no map (F36). */
  getAlso?: string[];
  /** The job, or null when only its suburb is known. */
  point: Point | null;
  /** Where to look when there is no point. */
  start: Point | null;
  original: Point | null;
  /** Nearest first. */
  hydrants: Ranked[];
  /** Unverified water, only when it is switched on (D8). */
  mapped: Ranked[];
  /** The Wind arrows switch (D21). */
  arrows?: boolean;
  /** The Topo switch (D36). */
  topo?: boolean;
  /** The wind, over the top left corner. */
  children?: ReactNode;
  /** Short words beside it. */
  said?: ReactNode;
  /** Closures, hazards, limits and fords (N22), and the one tapped, whose words are in the bar below. */
  marks?: RoadMark[]; mark?: string | null; onMark?: (id: string | null) => void;
  /** A route from the station or a chosen start (D54), what to call its start, and a count that goes up when it is asked for in full. */
  way?: Point[]; wayFrom?: string; showWay?: number;
  /** Told when a map strip with its own Directions button is open, so the job bar can hide (B30). */
  onStrip?: (open: boolean) => void;
  /** On scene (F18, D58): open on the job and its two nearest hydrants. */
  scene?: boolean;
  /** The truck, once the phone knows where it is. */
  you?: You | null;
  marker?: MarkerKind;
  /** The wind, moving on the map. */
  wind?: { f: Forecast | null; now: number };
  /** Satellite hotspots, as estimates (D20). */
  hotspots?: HotspotFeed | null;
  /** CFA's incidents, with their icons (D22). */
  incidents?: IncidentFeed | null;
  /** VicEmergency's warnings (`docs/warnings-spec.md` (not in the public copy)): its areas. The line when the job is inside one is in the folder (D95). Undefined where this map doesn't show them. */
  warnings?: WarningFeed | null;
  /** The Warnings switch (D109): off, they aren't drawn. */
  warned?: boolean;
  /** The marks on the route, drawn at any zoom (D109). */
  onWay?: Set<string>;
  /** One road in (D74): the single way from the job to where it joins, drawn thin so it can be seen. */
  single?: Point[] | null;
  /** The water tapped (D33): ringed here, and in words with directions in the bar below. Null once tapped away. */
  picked: Picked | null; onPicked: (p: Picked | null) => void;
  /** The crew has moved the map or opened a hydrant: they are using it, so don't swap it away. */
  onTouched?: () => void;
  /** The Job page's close map (D21): three hydrants numbered and all in view. */
  close?: boolean;
  /** The map's actions, in the stack bottom left (D23). Once the map is moved, the location button goes back to the job. */
  stack?: StackItem[];
  /** False while the Job page is over it. */
  shown?: boolean;
};

export function JobMap({ onGoTo, getAlso, point, start, original, hydrants, mapped, arrows = true, topo = false, children, said, marks = NO_MARKS, mark = null, onMark = () => {}, way, wayFrom = 'Start', showWay = 0, onStrip, you, marker = 'dot', wind, hotspots = null, incidents = null, warnings, warned = true, onWay, single = null, picked, onPicked, onTouched, still = false, close = false, scene = false, stack, shown = true }: Props) {
  const { mode, c, ui } = useLook();
  const s = sheet(mode);
  const job = point ?? start!;
  // With the rest of Victoria under it, so zooming out past the district's edge isn't black (V3).
  const { style, rough, online, error, src } = useMapStyle(job, mode, true);
  const camera = useRef<CameraRef>(null);
  const win = useWindowDimensions();
  const [size, setSize] = useState<Size>({ w: win.width, h: close ? CLOSE_H : Math.max(200, win.height - 260) });
  const [notes, setNotes] = useState<Size | null>(null); // the boxes in the corner, to keep labels off them
  const numbered = useMemo(() => (point ? hydrants.slice(0, close ? CLOSE : NUMBERED) : []), [point, hydrants, close]);
  const first = numbered[0] ?? null;

  const drop = point && notes ? dropFor(notes.h + 12, size) : 0;
  const home = useMemo(() => scene && point && numbered.length > 1 ? fitView([point, ...numbered.slice(0, 2)], size, (notes?.h ?? 0) + 40, 90, 18) : viewOf(job, !point ? 13
    : close ? Math.min(CLOSE_ZOOM, ...numbered.map((h) => startZoom(point, h, size, 0, CLOSE_ZOOM)))
    : startZoom(point, first, size, drop), drop),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [job.lat, job.lon, first?.id, numbered.length, close, size.w, size.h, drop, scene]);
  const [view, setView] = useState(home); // follows the finger
  const [rest, setRest] = useState(home); // once the map has stopped
  const [dragged, setDragged] = useState(false);
  const [wide, setWide] = useState(false); // moved out to show every road mark near the job
  const [touched, setTouched] = useState(0); // for the credit
  const inTouch = useRef(false);
  const [spot, setSpot] = useState<Hotspot | null>(null); // a satellite hotspot tapped
  const [inc, setInc] = useState<Incident | null>(null); // an incident tapped
  const [plc, setPlc] = useState<Place | null>(null); // a public building tapped (D80)
  // The warnings under the finger, highest first, and which is shown; and Full warning.
  const [picks, setPicks] = useState<{ ids: string[]; i: number } | null>(null);
  const [full, setFull] = useState<VicWarning | null>(null);
  const vic = picks && warned ? warnings?.items.find((w) => w.id === picks.ids[picks.i]) ?? null : null;
  const opened = useRef(home).current;

  // Fixed for as long as this map is drawn: a camera given new settings halfway through a
  // drag would take the map out of the crew's fingers. All later moves go through toHome.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const opening = useMemo(() => ({ center: [view.lon, view.lat] as [number, number], zoom: view.zoom }), [mode, !style]);

  const toHome = () => {
    setView(home); setRest(home); setDragged(false); setWide(false);
    camera.current?.easeTo({ center: [home.lon, home.lat], zoom: home.zoom, bearing: 0, duration: 300 });
  };
  const near = countWords(marks);
  // Zoomed out they would cover CFA's incidents (D109), but for the route's, the one tapped, and those Show has just fitted.
  const level = markLevel(view.zoom);
  const drawn = useMemo(() => marksAt(marks, level, (m) => m.id === mark || !!onWay?.has(m.id) || (wide && m.near)), [marks, level, mark, onWay, wide]);
  const toAll = () => { if (point) { onTouched?.(); fit(reach(point, marks)); } };
  const fit = (all: Point[]) => {
    const v = fitView(all, size, (notes?.h ?? 0) + 40, 90);
    setView(v); setRest(v); setDragged(true); setWide(true);
    camera.current?.easeTo({ center: [v.lon, v.lat], zoom: v.zoom, bearing: 0, duration: 300 });
  };
  useEffect(() => {
    if (showWay && way) fit(way);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showWay]);
  // Open wider once the nearest hydrant is known, unless the crew has already moved the map.
  useEffect(() => {
    if (!dragged && home !== opened) toHome();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [home]);

  // The map ignores moves until it has loaded, so put it where it should be by then.
  const loaded = () => { if (!dragged) camera.current?.jumpTo({ center: [home.lon, home.lat], zoom: home.zoom }); };

  const read = (e: NativeSyntheticEvent<ViewStateChangeEvent>): MapView => {
    const { center, zoom, bearing } = e.nativeEvent;
    // Once a touch, not each frame of it: the credit only needs to know one began (P6).
    if (e.nativeEvent.userInteraction && !inTouch.current) { inTouch.current = true; setDragged(true); setTouched((n) => n + 1); onTouched?.(); }
    return { lon: center[0], lat: center[1], zoom, bearing };
  };
  // While the map moves, only what follows the finger needs the screen again (speed plan step 6, P6):
  // the wind's grid, by half zoom levels, and the north arrow, by the degree. The rest waits for the stop.
  const moving = (e: NativeSyntheticEvent<ViewStateChangeEvent>) => { const v = read(e); setView((was) => (sameShape(was, v) ? was : v)); };
  const stopped = (e: NativeSyntheticEvent<ViewStateChangeEvent>) => { const v = read(e); inTouch.current = false; setView(v); setRest(v); };

  const box = useMemo(() => boundsOf(rest, size), [rest, size]);
  const inView = useHydrantsIn(point, box);
  const roads = useRoadLines(point, numbered);

  const labels = numbered.map((w) => ({ lat: w.lat, lon: w.lon, text: hydrantDistance(w) }));
  // The boxes in the corner, and the buttons and the map's credit along the bottom.
  const foot: Box = { x0: 0, y0: size.h - (stack ? 12 + ROUND : 36), x1: size.w, y1: size.h };
  const taken: Box[] = notes ? [{ x0: 0, y0: 0, x1: notes.w + 12, y1: notes.h + 12 }, foot] : [foot];
  const live = placeLabels(view, size, job, labels, taken);
  const settled = placeLabels(rest, size, job, labels, taken);

  // A label is drawn over the map, so a tap on one can also reach the map: that is not a tap away.
  const pickedAt = useRef(0);
  const pick = (w: WaterPoint | Ranked, n?: number) => { pickedAt.current = Date.now(); onTouched?.(); setPicks(null); setSpot(null); setInc(null); onPicked({ point: w, n, line: metresBetween(job, w), bearing: bearing(job, w) }); };
  /** A tap on the map itself puts everything back (D33). */
  const away = () => { if (Date.now() - pickedAt.current < SAME_TAP) return; setPlc(null); setPicks(null); setSpot(null); setInc(null); setDepMark(null); if (picked) onPicked(null); if (mark) onMark(null); };
  // By kind as well: hydrants, tanks and dams are numbered separately, so two can share an id.
  const on = (w: WaterPoint | Ranked) => picked?.point.id === w.id && picked.point.kind === w.kind;
  const wayOn = picked?.point.kind === 'hydrant' && roads.find((r) => r.id === picked.point.id)?.line;
  // Water the crew marked on a deployment is crossed out instead of drawn as a dot (N17).
  const marked = useMarkedWater();
  // The open deployment's marks, read only (F39): a job on a deployment still shows them.
  const depMarks = useDeploymentMarks();
  const [depMark, setDepMark] = useState<DepMark | null>(null);
  // Anything else tapped takes the building's place.
  useEffect(() => { if (inc || spot || picks || depMark || picked || mark) setPlc(null); }, [inc, spot, picks, depMark, picked, mark]);
  // Remove, saved before it shows, with Undo for a few seconds (F40), as on the deployment map.
  const [removed, setRemoved] = useState<{ said: string; before: Deployment } | null>(null);
  const [notSaved, setNotSaved] = useState(false);
  useEffect(() => { if (!removed) return; const t = setTimeout(() => setRemoved(null), 8000); return () => clearTimeout(t); }, [removed]);
  // An empty spot tapped or held (D112). Not on the Job page's small map, and not while directions are being
  // found (still): a bump then must not open anything, or keep the job map up.
  const [dropped, setDropped] = useState<Point | null>(null);
  const spots = !!onGoTo && !!point && !close;
  const other = !!(plc || vic || spot || inc || depMark || picked || mark);
  type At = { nativeEvent?: { lngLat?: [number, number] } };
  const setSpotAt = (e: At) => { const at = e?.nativeEvent?.lngLat; if (spots && !still && at) { onTouched?.(); setDropped({ lat: at[1], lon: at[0] }); } };
  const tap = (e: At) => { if (Date.now() - pickedAt.current < SAME_TAP) return; const open = other || !!dropped || justClosed(); away(); setDropped(null); if (!open) setSpotAt(e); };
  const held = (e: At) => { away(); pickedAt.current = Date.now(); setSpotAt(e); };
  useEffect(() => { if (other || still) setDropped(null); }, [other, still]); // eslint-disable-line react-hooks/exhaustive-deps
  const stripOpen = !!(dropped || depMark || plc || inc);
  useEffect(() => { onStrip?.(stripOpen); }, [stripOpen, onStrip]);
  useEffect(() => () => onStrip?.(false), [onStrip]);
  const anyStrip = !!(dropped || plc || vic || spot || inc || depMark);
  useEffect(() => {
    if (!anyStrip || !shown) return;
    const h = BackHandler.addEventListener('hardwareBackPress', () => {
      setDropped(null); setPlc(null); setPicks(null); setSpot(null); setInc(null); setDepMark(null);
      return true;
    });
    return () => h.remove();
  }, [anyStrip, shown]);
  const removeDep = async (m: DepMark) => {
    const e = deploymentEdit(), d = e?.now();
    if (!e || !d) return;
    const c = removeMark(d, m.id, Date.now());
    setDepMark(null); setNotSaved(false);
    if (!c) return;
    if (await e.change(c.after)) setRemoved({ said: `${markName(m)} removed`, before: c.before }); else setNotSaved(true);
  };
  const undoDep = async () => {
    const e = deploymentEdit();
    if (!removed || !e) return;
    const before = removed.before;
    setRemoved(null);
    if (!(await e.change(before))) setNotSaved(true);
  };
  const all = useMemo(() => {
    const by = new globalThis.Map<number, WaterPoint>(inView.list.filter((w) => !waterNote(marked, w)).map((w) => [w.id, w]));
    for (const w of numbered) by.set(w.id, w);
    return by;
  }, [inView.list, numbered, marked]);
  const dots = useMemo(() => ({ type: 'FeatureCollection', features: [...all.values()].map((w) => ({ type: 'Feature', properties: { id: w.id }, geometry: { type: 'Point', coordinates: [w.lon, w.lat] } })) }), [all]);
  const dotPressed = (e: NativeSyntheticEvent<PressEventWithFeatures>) => {
    e.stopPropagation?.(); // not also a tap away on the map
    const [lon, lat] = e.nativeEvent.lngLat;
    const hit = e.nativeEvent.features.map((f) => all.get(Number(f.properties?.id))).filter((w): w is WaterPoint => !!w)
      .sort((a, b) => metresBetween({ lat, lon }, a) - metresBetween({ lat, lon }, b))[0];
    if (!hit) return;
    const i = numbered.findIndex((w) => w.id === hit.id);
    if (i >= 0) pick(numbered[i], i + 1); else pick(hit);
  };

  const moved = point && original && (original.lat !== point.lat || original.lon !== point.lon);
  // The shapes handed to the map are made again only when they change, so the map isn't given them anew each time (P6).
  const plannedShape = useMemo(() => (way ? lines([way]) : null), [way]);
  const singleShape = useMemo(() => (single && single.length > 1 ? lines([single]) : null), [single]);
  const waysShape = useMemo(() => lines(roads.map((r) => r.line)), [roads]);
  const wayOnShape = useMemo(() => (wayOn ? lines([wayOn]) : null), [wayOn]);
  const pickedHydrant = picked?.point.kind === 'hydrant' ? picked.point : null;
  const pickedShape = useMemo(() => (pickedHydrant ? dot(pickedHydrant) : null), [pickedHydrant?.lat, pickedHydrant?.lon]); // eslint-disable-line react-hooks/exhaustive-deps
  const origShape = useMemo(() => (moved && original ? dot(original) : null), [moved, original?.lat, original?.lon]); // eslint-disable-line react-hooks/exhaustive-deps

  const chip = (w: Ranked, i: number) => (
    <Pressable style={on(w) && s.ringed} onPress={() => pick(w, i + 1)} accessibilityRole="button" accessibilityState={{ selected: on(w) }}
      accessibilityLabel={`Hydrant ${i + 1}: ${hydrantHow(w)}`}>
      <View style={on(w) && s.white}>
        <View style={[s.label, { width: labelWidth(hydrantDistance(w)) }]}>
          <View style={s.num}><Text style={s.numText} maxFontSizeMultiplier={1}>{String(i + 1)}</Text></View>
          <Text style={s.labelText} maxFontSizeMultiplier={1} numberOfLines={1}>{hydrantDistance(w)}</Text>
        </View>
      </View>
    </Pressable>
  );

  const pickPlace = useCallback((p: Parameters<typeof setPlc>[0]) => { pickedAt.current = Date.now(); onTouched?.(); onPicked(null); onMark(null); setPicks(null); setSpot(null); setInc(null); setDepMark(null); setPlc(p); }, [onTouched, onPicked, onMark]);
  const pickWarning = useCallback((ids: string[]) => { pickedAt.current = Date.now(); onTouched?.(); onPicked(null); onMark(null); setSpot(null); setInc(null); setDepMark(null); setPicks({ ids, i: 0 }); }, [onTouched, onPicked, onMark]);
  const pickSpot = useCallback((h: Parameters<typeof setSpot>[0]) => { onTouched?.(); onPicked(null); onMark(null); setPicks(null); setInc(null); setSpot(h); }, [onTouched, onPicked, onMark]);
  const pickInc = useCallback((i: Parameters<typeof setInc>[0]) => { onTouched?.(); onPicked(null); onMark(null); setPicks(null); setSpot(null); setDepMark(null); setInc(i); }, [onTouched, onPicked, onMark]);
  const pickRoadMark = useCallback((id: string | null) => { pickedAt.current = Date.now(); onTouched?.(); setPicks(null); setSpot(null); setInc(null); onMark(id); }, [onTouched, onMark]);
  const pickDepMark = useCallback((m: Parameters<typeof setDepMark>[0]) => { pickedAt.current = Date.now(); onTouched?.(); onPicked(null); onMark(null); setPicks(null); setSpot(null); setInc(null); setDepMark(m); }, [onTouched, onPicked, onMark]);

  return (
    <View style={s.wrap} onLayout={(e) => { const { width: w, height: h } = e.nativeEvent.layout; if (w && h && (w !== size.w || h !== size.h)) setSize({ w, h }); }}>
      {error ? <Text style={s.msg}>{error}</Text>
        : !style ? <ActivityIndicator color={c.ink} style={{ flex: 1 }} />
        : (
          <Map key={mode} style={{ flex: 1 }} mapStyle={style as never} logo={false} attribution={false}
            touchRotate touchPitch={false} compass={false} onPress={tap} onLongPress={held} onDidFinishLoadingMap={loaded} onRegionIsChanging={moving} onRegionDidChange={stopped}>
            <Camera ref={camera} initialViewState={opening} />
            <TopoLayer on={topo} style={style} />
            <SatelliteLayer style={style} />
            <PowerLayer under="address_label" />
            <PlaceLayer under="address_label" box={boundsOf(rest, size)} onPick={pickPlace} />
            {wind && <WindLayer on={arrows} f={wind.f} now={wind.now} anchor={job} centre={rest} zoom={view.zoom} reach={Math.hypot(size.w, size.h) / 2 + 120} under="address_label" />}
            {/* Lighter than on the wider maps, so the hydrants read through it. */}
            {warnings !== undefined && <WarningLayer feed={warnings} off={!warned} picked={vic?.id ?? null} light areasPick={!spots} under="address_label"
              onPick={pickWarning} />}
            {wind && <HotspotLayer feed={hotspots} now={wind.now} under="address_label" onPick={pickSpot} />}
            {point && <IncidentLayer feed={incidents} under="address_label" onPick={pickInc} />}
            {plannedShape && (
              <GeoJSONSource id="planned" data={plannedShape as never}>
                <Layer type="line" id="planned-edge" beforeId="address_label" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.white, 'line-width': 11 }} />
                <Layer type="line" id="planned-line" beforeId="address_label" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.azure, 'line-width': 7 }} />
              </GeoJSONSource>
            )}
            {singleShape && (
              <GeoJSONSource id="single-way" data={singleShape as never}>
                <Layer type="line" id="single-edge" beforeId="address_label" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.page, 'line-width': 6 }} />
                <Layer type="line" id="single-line" beforeId="address_label" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.ink, 'line-width': 2.5 }} />
              </GeoJSONSource>
            )}
            <GeoJSONSource id="ways" data={waysShape as never}>
              <Layer type="line" id="way-edge" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.black, 'line-width': 8 }} />
              <Layer type="line" id="way" layout={{ 'line-join': 'round' }} paint={{ 'line-color': c.turquoise, 'line-width': 4, 'line-dasharray': [1.5, 1.2] }} />
            </GeoJSONSource>
            {wayOnShape && (
              <GeoJSONSource id="way-on" data={wayOnShape as never}>
                <Layer type="line" id="way-on-edge" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.black, 'line-width': 14 }} />
                <Layer type="line" id="way-on-white" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.white, 'line-width': 11 }} />
                <Layer type="line" id="way-on-line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.turquoise, 'line-width': 6 }} />
              </GeoJSONSource>
            )}
            <GeoJSONSource id="hydrants" data={dots as never} onPress={dotPressed}>
              <Layer type="circle" id="hydrant-dot" paint={{
                'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 3, 15, 7] as never, 'circle-color': c.turquoise, 'circle-stroke-color': c.black,
                'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 12, 1, 15, 2] as never,
              }} />
            </GeoJSONSource>
            {pickedShape && (
              <GeoJSONSource id="picked" data={pickedShape as never}>
                <Layer type="circle" id="picked-edge" paint={{ 'circle-radius': 20, 'circle-color': c.black }} />
                <Layer type="circle" id="picked-white" paint={{ 'circle-radius': 17, 'circle-color': c.white }} />
                <Layer type="circle" id="picked-dot" paint={{ 'circle-radius': 10, 'circle-color': c.turquoise, 'circle-stroke-color': c.black, 'circle-stroke-width': 3 }} />
              </GeoJSONSource>
            )}
            {point && !close && <RoadMarksLayer marks={drawn} picked={mark} under="address_label" onPick={pickRoadMark} />}
            {origShape && (
              <GeoJSONSource id="orig" data={origShape as never}>
                <Layer type="circle" id="orig-ring" paint={{ 'circle-radius': 7, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': c.quiet, 'circle-stroke-width': 2 }} />
              </GeoJSONSource>
            )}
            {way && <Marker id="from" lngLat={[way[0].lon, way[0].lat]}><View style={s.from}><Text style={ui.warningText} maxFontSizeMultiplier={1}>{wayFrom}</Text></View></Marker>}
            {/* First, so the pin and the hydrant labels are drawn over the truck, above all on arriving. */}
            {you && <Marker id="you" lngLat={[you.point.lon, you.point.lat]}><YouMark marker={marker} turn={you.heading} small /></Marker>}
            <MarkedWaterLayer notes={marked} />
            <DeploymentMarks marks={depMarks} now={wind?.now ?? Date.now()} view={view} size={size} chosen={depMark?.id ?? null} onPress={pickDepMark} />
            {mapped.filter((w) => !waterNote(marked, w)).map((w) => (
              <Marker key={`m${w.id}`} id={`m${w.id}`} lngLat={[w.lon, w.lat]} anchor="top" offset={[0, -15]} onPress={() => pick(w)}>
                <Pressable style={s.unverified} onPress={() => pick(w)} accessibilityRole="button" accessibilityLabel={`Unverified ${w.kind}`} accessibilityState={{ selected: on(w) }}>
                  <View style={[s.ring, on(w) && s.ringOn]}><WaterGlyph kind={w.kind === 'dam' ? 'dam' : 'tank'} color={c.ink} /></View>
                  <Text style={s.unverifiedText} maxFontSizeMultiplier={1}>Unverified</Text>
                </Pressable>
              </Marker>
            ))}
            {numbered.map((w, i) => {
              const l = live[i], r = settled[i];
              if (!l.on) return null;
              const { side, gap } = r.on ? r : l; // so a label does not jump about during a drag
              return <Marker key={w.id} id={`h${w.id}`} lngLat={[w.lon, w.lat]} anchor={ANCHOR[side]} offset={offset(side, gap)} onPress={() => pick(w, i + 1)}>{chip(w, i)}</Marker>;
            })}
            {point && <Marker id="job" lngLat={[point.lon, point.lat]} anchor="bottom"><Pin /></Marker>}
            {dropped && <SpotMark at={dropped} />}
          </Map>
        )}

      {style && numbered.map((w, i) => {
        const l = live[i];
        if (l.on) return null;
        const a = arrowAt(l.angle, labelWidth(labels[i].text));
        return (
          <View key={w.id} pointerEvents="box-none" style={[s.edge, { left: l.x - 120, top: l.y - LABEL_H / 2 }]}>
            <View testID={`edge-${i + 1}`}>
              {chip(w, i)}
              <View pointerEvents="none" style={[s.arrow, { transform: [{ translateX: a.x }, { translateY: a.y }, { rotate: `${Math.round(l.angle)}deg` }] }]} />
            </View>
          </View>
        );
      })}

      {!!view.bearing && Math.abs(((view.bearing + 180) % 360) - 180) > 1 && (
        <NorthUp bearing={view.bearing} style={s.north} onPress={() => { camera.current?.easeTo({ center: [view.lon, view.lat], zoom: view.zoom, bearing: 0, duration: 300 }); setView({ ...view, bearing: 0 }); setRest({ ...rest, bearing: 0 }); }} />
      )}
      <View pointerEvents="box-none" style={s.corner}>
        <View pointerEvents="box-none" style={s.notes} onLayout={(e) => { const { width: w, height: h } = e.nativeEvent.layout; if (w !== notes?.w || h !== notes?.h) setNotes({ w, h }); }}>
          {children}
          {(!!near || !!said) && (
            <View style={s.said}>
              {!!near && (
                <Pressable style={s.count} onPress={wide ? toHome : toAll} accessibilityRole="button" accessibilityLabel={wide ? 'Back to the job' : `Roads near the job: ${near}. Show`} testID="road-count">
                  <Text style={ui.warningText}>{wide ? 'Back to the job' : `${near}. Show`}</Text>
                </Pressable>
              )}
              {said}
            </View>
          )}
        </View>
      </View>

      {/* The line isn't on the Job page's small map until it is moved: it opens wide, then fits, and the line flashed (R9). */}
      {style && <MapCredit map={style} style={stack ? BESIDE_STACK_WIDE : undefined} touched={touched}
        hint={inView.tooMany && !picked && !mark && (!close || dragged) ? 'Zoom in to see every hydrant' : null} />}
      {stack && <MapStack items={stack} shown={shown} />}
      {stack && dragged && <LocationButton next="job" onPress={toHome} />}
      <View pointerEvents="box-none" style={s.foot}>
        {noMap(src) && <View style={[s.solid, stack && { marginBottom: 12 + ROUND + 12 }]}><NoMap src={src} also={getAlso} online={!!online} /></View>}
        {rough && !noMap(src) && <View style={[s.solid, stack && { marginBottom: 12 + ROUND + 12 }]} testID="rough"><Warning>{ROUGH}</Warning></View>}
        {dragged && !stack && (
          <Pressable style={[ui.btn, s.back]} onPress={toHome} accessibilityRole="button"><Text style={ui.btnText}>Back to the job</Text></Pressable>
        )}
        {vic && warnings && !picked && !mark && !spot && !inc && !depMark && (
          <WarningStrip w={vic} feed={warnings} from={point} fromName="the job" now={wind?.now ?? Date.now()} more={picks!.ids.length - 1}
            onNext={() => setPicks({ ...picks!, i: (picks!.i + 1) % picks!.ids.length })} onFull={() => setFull(vic)} onClose={() => setPicks(null)} />
        )}
        {spot && !picked && !mark && (() => { const w = hotspotWords(spot, point, wind?.now ?? Date.now()); return (
          <View style={s.strip} accessibilityLiveRegion="polite">
            <View style={s.stripHead}>
              <View style={{ flex: 1 }}>
                <Text style={ui.name}>{w.title}</Text>
                <Text style={ui.body}>{w.how}</Text>
                {(() => { const b = burnLine(warnings ?? null, spot); return b ? <Text style={ui.body} selectable>{b}. From the state's land and fire department (DEECA), through VicEmergency.</Text> : null; })()}
                <Text style={ui.small}>Not for safety-of-life decisions.</Text>
              </View>
              <Pressable style={s.close} onPress={() => setSpot(null)} accessibilityRole="button" accessibilityLabel="Close"><Text style={ui.btnText}>Close</Text></Pressable>
            </View>
          </View>
        ); })()}
        {depMark && !inc && !picked && !mark && !spot && (
          <View style={s.strip} accessibilityLiveRegion="polite" testID="dep-mark-strip">
            <View style={s.stripHead}>
              <View style={{ flex: 1 }}>
                <Text style={ui.name}>{markName(depMark)}</Text>
                <Text style={ui.small}>Marked {clockOf(depMark.at)}, on the deployment. Move it on the deployment map.</Text>
                {!!depMark.note && <Text style={ui.body}>{depMark.note}</Text>}
              </View>
              <Pressable style={s.close} onPress={() => setDepMark(null)} accessibilityRole="button" accessibilityLabel="Close"><Text style={ui.btnText}>Close</Text></Pressable>
            </View>
            {onGoTo && (
              <Pressable style={[ui.btn, ui.main]} onPress={() => { setDepMark(null); onGoTo(depMark.point, markName(depMark), 'the mark'); }} accessibilityRole="button" accessibilityLabel={`Directions to ${markName(depMark)}`}>
                <Text style={[ui.btnText, ui.mainText]}>Directions to the mark</Text>
              </Pressable>
            )}
            {deploymentEdit() && (
              <Pressable style={ui.btn} onPress={() => removeDep(depMark)} accessibilityRole="button" accessibilityLabel={`Remove ${markName(depMark)}`}><Text style={ui.btnText}>Remove</Text></Pressable>
            )}
          </View>
        )}
        {(removed || notSaved) && !dropped && !depMark && !inc && !picked && !mark && !spot && (
          <View style={s.strip} accessibilityLiveRegion="polite" testID="dep-removed-strip">
            <View style={s.stripHead}>
              <View style={{ flex: 1 }}>
                <Text style={ui.name}>{notSaved ? `Not saved. Is the ${thing()} full?` : removed!.said}</Text>
                {!notSaved && <Text style={ui.small}>Saved on this {thing()}.</Text>}
              </View>
              {removed && <Pressable style={ui.btn} onPress={undoDep} accessibilityRole="button" accessibilityLabel={`Undo: ${removed.said}`}><Text style={ui.btnText}>Undo</Text></Pressable>}
              {notSaved && <Pressable style={s.close} onPress={() => setNotSaved(false)} accessibilityRole="button" accessibilityLabel="Close"><Text style={ui.btnText}>Close</Text></Pressable>}
            </View>
          </View>
        )}
        {dropped && !other && (
          <View style={s.strip}>
            <SpotStrip at={dropped} from={point} fromName="the job" named warnings={warnings ?? null} now={wind?.now ?? Date.now()} onClose={() => setDropped(null)}
              onDirections={() => { setDropped(null); onGoTo!(dropped, 'The spot', 'the spot'); }} />
          </View>
        )}
        {plc && !inc && !picked && !mark && !spot && !vic && !depMark && (
          <PlaceStrip place={plc} go={`Directions to ${placeGoTo(plc)}`} onClose={() => setPlc(null)} onDirections={onGoTo ? (p) => { setPlc(null); onGoTo(p.point, p.name, placeGoTo(p)); } : undefined} />
        )}
        {inc && point && incidents && !picked && !mark && !spot && (() => { const w = incidentWords(inc, point), r = feedRead(incidents, wind?.now ?? Date.now()); return (
          <View style={s.strip} accessibilityLiveRegion="polite">
            <View style={s.stripHead}>
              <View style={{ flex: 1 }}>
                <Text style={ui.body}><Text style={ui.name}>{w.name}</Text>{w.how ? `, ${w.how}` : ''}</Text>
                <Text style={ui.detail}>{w.where}</Text>
                {!!incidentMore(inc, wind?.now ?? Date.now()) && <Text style={ui.detail}>{incidentMore(inc, wind?.now ?? Date.now())}</Text>}
                <Text style={ui.small}>{r.text}</Text>
              </View>
              <Pressable style={s.close} onPress={() => setInc(null)} accessibilityRole="button" accessibilityLabel="Close"><Text style={ui.btnText}>Close</Text></Pressable>
            </View>
            {onGoTo && (
              <Pressable style={[ui.btn, ui.main]} onPress={() => { setInc(null); onGoTo(inc, incidentName(inc)); }} accessibilityRole="button" accessibilityLabel={`Directions to ${incidentName(inc)}`} testID="incident-directions">
                <Text style={[ui.btnText, ui.mainText]}>Directions to the incident</Text>
              </Pressable>
            )}
          </View>
        ); })()}
      </View>
      {warnings !== undefined && <WarningPage w={full} feed={warnings} now={wind?.now ?? Date.now()} onBack={() => setFull(null)} />}
    </View>
  );
}

const sheet = themed((c) => StyleSheet.create({
  inside: { minHeight: 48, flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: c.page, borderWidth: 2, borderColor: c.ink, borderRadius: 4, paddingHorizontal: 10, paddingVertical: 6 },
  quiet: { backgroundColor: c.page, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4 },
  from: { backgroundColor: c.page, borderWidth: 2, borderColor: c.azure, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 2 },
  wrap: { flex: 1, overflow: 'hidden', backgroundColor: c.page },
  msg: { color: c.ink, fontFamily: font.regular, fontSize: 17, padding: 16 },
  // The one tapped (D33): a white ring with a black edge, so it reads by night and by day.
  ringed: { backgroundColor: c.black, padding: 3, borderRadius: LABEL_H / 2 + 7 },
  white: { backgroundColor: c.white, padding: 4, borderRadius: LABEL_H / 2 + 4 },
  label: { height: LABEL_H, borderRadius: LABEL_H / 2, backgroundColor: c.turquoise, borderWidth: 3, borderColor: c.black, flexDirection: 'row', alignItems: 'center', paddingLeft: 3, paddingRight: 8 },
  num: { width: 36, height: 36, borderRadius: 18, backgroundColor: c.black, alignItems: 'center', justifyContent: 'center' },
  numText: { color: c.turquoise, fontFamily: font.bold, fontSize: 20, lineHeight: 26 },
  labelText: { flex: 1, textAlign: 'center', color: c.black, fontFamily: font.bold, fontSize: 20, lineHeight: 26 },
  // Centred on its spot whatever the words are.
  edge: { position: 'absolute', width: 240, alignItems: 'center' },
  // Drawn at the middle of the label, then moved just outside it the way it points.
  arrow: { position: 'absolute', left: '50%', top: LABEL_H / 2 - 6, marginLeft: -9, width: 0, height: 0, borderLeftWidth: 9, borderRightWidth: 9, borderBottomWidth: 11, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: c.turquoise },
  badge: { width: 34, height: 34, borderRadius: 17, backgroundColor: c.turquoise, borderWidth: 3, borderColor: c.black, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: c.black, fontFamily: font.bold, fontSize: 18, lineHeight: 22 },
  unverified: { alignItems: 'center' },
  ring: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderStyle: 'dashed', borderColor: c.ink, backgroundColor: c.page, alignItems: 'center', justifyContent: 'center' },
  ringOn: { borderWidth: 4, borderStyle: 'solid' },
  unverifiedText: { color: c.ink, backgroundColor: c.page, fontFamily: font.bold, fontSize: 14, lineHeight: 18, paddingHorizontal: 4 },
  corner: { zIndex: 5, position: 'absolute', left: 12, right: 12, top: 12, flexDirection: 'row' },
  notes: { flexWrap: 'wrap', flexDirection: 'row', alignItems: 'flex-start', gap: 8, flexShrink: 1 },
  // Beside the wind, not under it, to leave the middle of the map clear.
  said: { flexShrink: 1, alignItems: 'flex-start', gap: 6 },
  count: { minHeight: 48, justifyContent: 'center', backgroundColor: c.page, borderWidth: 2, borderColor: c.magenta, borderRadius: 4, paddingHorizontal: 12, paddingVertical: 6 },
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: 8, alignItems: 'center' },
  back: { backgroundColor: c.page, marginBottom: 12 },
  north: { position: 'absolute', right: 12, top: 12 },
  solid: { alignSelf: 'stretch', marginHorizontal: 12, marginBottom: 4, backgroundColor: c.page, borderRadius: 4 },
  strip: { alignSelf: 'stretch', backgroundColor: c.page, borderTopWidth: 1, borderTopColor: c.rule, paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
  stripHead: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  close: { minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center' },
}));
