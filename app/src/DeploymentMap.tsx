// The deployment map (N17 step 2, docs/strike-team-plan.md): full screen, north up, topo always
// on (D36), with the wind, CFA's incidents and the satellite hotspots (D30), closures, limits
// and fords (D47), and the truck. The crew's marks (step 3), and the water in view, with what
// the crew marked crossed out (step 4). Kept apart from the job map: a job opens on top of it.
import { Camera, type CameraRef, GeoJSONSource, Layer, Map, Marker, type PressEventWithFeatures, type ViewStateChangeEvent } from '@maplibre/maplibre-react-native';
import { NoMap } from './GetDistrict.tsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, type NativeSyntheticEvent, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { NO_LIMITS, useDeploymentRoads } from './deploymentRoads.ts';
import { HotspotLayer } from './HotspotLayer.tsx';
import { WarningLayer } from './WarningLayer.tsx';
import { WarningIcon, WarningPage, WarningStrip } from './WarningParts.tsx';
import { jobLine, readWords, type Warning as VicWarning, type WarningFeed } from './warnings.ts';
import { type Hotspot, type HotspotFeed, hotspotWords } from './hotspots.ts';
import { burnLine } from './fireDanger.ts';
import { IncidentLayer } from './IncidentLayer.tsx';
import { feedRead, type Incident, type IncidentFeed, incidentMore, incidentName, incidentWords } from './incidents.ts';
import type { Point } from './location.ts';
import { MapCredit, NorthUp, ROUGH, shapeOf, useMapStyle, noMap, usePastMap } from './mapParts.tsx';
import { BESIDE_STACK_WIDE, LocationButton, MapStack, ROUND, type StackItem, WARNINGS_OFF } from './MapStack.tsx';
import { victoriaHere } from './basemap.ts';
import { apart, boundsOf, fitView, type Size, type View as MapView, viewOf } from './mapView.ts';
import { type Mark, waterNote, type WaterNote } from './deployment.ts';
import { WaterGlyph } from './MapIcons.tsx';
import { MarkedWaterLayer } from './MarkedWater.tsx';
import { metresBetween, type WaterPoint } from './water.ts';
import { useWaterIn } from './waterStore.ts';
import { crowd } from './marks.ts';
import { MarkTag } from './MarkTag.tsx';
import type { You } from './nav/useDrive.ts';
import { countWords, markLevel, marksAt, markWords, reach } from './roadMarks.ts';
import { RoadMarksLayer } from './RoadMarksLayer.tsx';
import type { Marker as MarkerKind } from './settings.ts';
import { font, themed } from './theme.ts';
import { SatelliteLayer } from './Satellite.tsx';
import { TopoLayer } from './TopoLayer.tsx';
import type { Truck } from './truck.ts';
import { justClosed } from './anyTap.ts';
import { type FolderItem, WindDot } from './WindDot.tsx';
import { warningSig, without } from './messages.ts';
import { foldMessage, forgetMessages, messageEnds, useDismissed, useFresh } from './useMessages.ts';
import { useLook, Warning } from './ui.tsx';
import type { Forecast } from './weather.ts';
import { WindLayer } from './WindLayer.tsx';
import { PowerLayer } from './PowerLayer.tsx';
import { PlaceLayer, PlaceStrip } from './PlaceLayer.tsx';
import type { Place } from './places.ts';
import { SpotMark } from './SpotStrip.tsx';
import { You as YouMark } from './You.tsx';

/** About a few kilometres across: enough to see the country round the truck. */
export const DEPLOYMENT_ZOOM = 13;
/** Water shows from this close in; further out it would be a smear. */
export const WATER_ZOOM = 12.5;
/** At most this many tanks and dams drawn, nearest the middle first. */
const RINGS = 60;
/** After the map moves by itself, a tap or hold this soon was aimed at what was there before, so it does nothing. */
const SETTLE_MS = 600;

/** What zooming in would show, on one line: "Zoom in to see water, closures, limits and fords". */
export const zoomFor = (water: boolean, closures: boolean, limits: boolean) => {
  if (water && !closures && !limits) return 'Zoom in to see the water';
  const all = [...(water ? ['water'] : []), ...(closures ? ['closures'] : []), ...(limits ? ['limits', 'fords'] : [])];
  return `Zoom in to see ${all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0]}`;
};

type Props = {
  /** A long press on the map: mark something there (F37). */
  onHold?: (p: Point) => void;
  /** A tap on the map where nothing else is open or tapped: a spot (F46, D112). */
  onTap?: (p: Point) => void;
  /** The spot tapped, marked on the map. */
  dropped?: Point | null;
  /** Where the map opens and the location button goes back to: the truck, else the Staging mark, else the member's area. */
  home: Point;
  /** Where home came from, such as 'truck' or 'elsewhere'. When it changes, the map moves there, unless the member has moved it (speed plan, P2). */
  opensOn?: string;
  you: You | null;
  /** The Staging mark: distances are from it when the truck's place isn't known. */
  staging: Point | null;
  /** The Road hazards, and Limits and fords, switches (D47). */
  hazards: boolean;
  limits: boolean;
  /** The truck set in Settings, for limits it can't use. */
  truck: Truck | null;
  marker: MarkerKind;
  wind: { f: Forecast | null; now: number };
  arrows: boolean;
  hotspots: HotspotFeed | null;
  incidents: IncidentFeed | null;
  /** VicEmergency's warnings (`docs/warnings-spec.md` (not in the public copy)). */
  warnings?: WarningFeed | null;
  /** The Warnings switch (D109): off, they aren't drawn. Being inside one is still said. */
  warned?: boolean;
  stack: StackItem[];
  /** False while the menu or a question is over it. */
  shown: boolean;
  /** The forecast is being fetched: the wind dot, top left, shows it is coming (D75). */
  busy?: boolean;
  /** The crew's marks (step 3), each a tag; and the one tapped, if any. */
  marks: Mark[];
  chosen: string | null;
  /** also: the marks behind the one tapped, in the same tag. */
  onMark: (id: string | null, also?: string[]) => void;
  /** For the marks' ages. */
  now: number;
  /** The water the crew marked (step 4), crossed out; the water point tapped; and tapping one. */
  water: WaterNote[];
  pickedWater: WaterPoint | null;
  onWater: (w: WaterPoint | null) => void;
  /** Directions to a tapped incident (D77): a new job there. */
  onDirections?: (p: Point, name: string) => void;
  /** On a tablet (N27), where the map stays in sight while a mark is chosen: the spot held, ringed. */
  held?: Point | null;
  /** The warnings dismissed, kept with the deployment (D95). Without these, for as long as the map is open. */
  quieted?: readonly string[];
  onQuieted?: (sigs: string[]) => void;
  /** Move to this place: a mark tapped in the panel's list. A new object each tap. */
  goTo?: { point: Point } | null;
};

export function DeploymentMap({ onHold, onTap, dropped = null, home, opensOn, you, staging, hazards, limits, truck, marker, wind, arrows, hotspots, incidents, warnings = null, warned = true, stack, shown, busy = false, marks, chosen, onMark, now, water, pickedWater, onWater, onDirections, held = null, goTo = null, quieted, onQuieted }: Props) {
  const { mode, c, ui } = useLook();
  const s = sheet(mode);
  // The map's pack is chosen where it opened: a moving truck doesn't reload it every 100 m.
  // Chosen again once, when the first position comes in after it opened elsewhere (opensOn).
  const [opened, setOpened] = useState(home);
  // With the rest of Victoria under it: a deployment crosses district edges, and past them the map
  // would be black (V1). The rough state map, and a line saying so, stand in there.
  const { style, rough, online, error, src } = useMapStyle(opened, mode, true);
  const camera = useRef<CameraRef>(null);
  const win = useWindowDimensions();
  const [size, setSize] = useState<Size>({ w: win.width, h: Math.max(200, win.height - 260) });
  const start = useMemo(() => viewOf(opened, DEPLOYMENT_ZOOM, 0), [opened]);
  // While the map moves, the screen runs again only when the zoom or the bearing changes (speed plan step 6, P6):
  // what follows the finger (the tags' spacing, the wind, the north arrow) doesn't change in a pan.
  // The middle is still right in `rest`, once the map stops.
  const [view, setViewNow] = useState<MapView>(start);
  const setView = (v: MapView) => setViewNow((was) => (Math.round(was.zoom * 20) === Math.round(v.zoom * 20) && Math.round(was.bearing ?? 0) === Math.round(v.bearing ?? 0) ? was : v));
  const [rest, setRest] = useState<MapView>(start);
  const [dragged, setDragged] = useState(false);
  const [touched, setTouched] = useState(0);
  const [spot, setSpot] = useState<Hotspot | null>(null);
  const [inc, setInc] = useState<Incident | null>(null);
  const [plc, setPlc] = useState<Place | null>(null); // a public building tapped (D80)
  // The warnings under the finger, highest first, and which of them is shown; and Full warning.
  const [picks, setPicks] = useState<{ ids: string[]; i: number } | null>(null);
  const [full, setFull] = useState<VicWarning | null>(null);
  const picked = picks && warned ? warnings?.items.find((w) => w.id === picks.ids[picks.i]) ?? null : null;
  const [marked, setMarked] = useState<string | null>(null); // a road mark tapped
  const [wide, setWide] = useState(false); // moved out to show every road mark near the truck
  const [top, setTop] = useState(0); // how far down the boxes in the corner come
  // Distances are from here, and only these are counted as near; not from the member's area, which is only where the map opens.
  const ref = you?.point ?? staging, refName = you ? 'the truck' as const : staging ? 'Staging' as const : null;
  // Inside a warning: a line for its first seconds, then in the folder, until it is dismissed (D95).
  useState(forgetMessages);
  const dismissed = useDismissed(quieted, onQuieted), { has: isGone } = dismissed;
  const heard = useMemo(() => without(warnings, isGone), [warnings, isGone]);
  const inWarning = useMemo(() => jobLine(heard, ref, you ? 'Truck' : 'Staging'), [heard, ref, you]);
  const key = inWarning ? warningSig(inWarning.warning) : null, fresh = useFresh(key ? [key] : []);
  const items: FolderItem[] = inWarning ? [{
    key: `warning:${key}`, icon: (px) => <WarningIcon level={inWarning.warning.level} size={px} />, text: inWarning.text, small: `VicEmergency, ${readWords(warnings!, wind.now)}`, message: fresh(key!), ends: messageEnds(key!), onFold: () => foldMessage(key!),
    actions: [{ text: 'Full warning', onPress: () => setFull(inWarning.warning), stay: true },
      { text: 'Dismiss', onPress: () => dismissed.dismiss(inWarning.all.map(warningSig), `${inWarning.more ? 'Warnings' : 'Warning'} dismissed${onQuieted ? ' for this deployment' : ''}`), stay: true }],
  }] : [];
  const roads = useDeploymentRoads({ from: ref, view: rest, size, hazards, limits, truck, now: wind.now });
  const pastHere = usePastMap(rest, size), past = rough ? ROUGH : pastHere;
  // The missing-map notice the crew put away (D75), until the map is somewhere else that lacks one.
  const [putAway, setPutAway] = useState<string | null>(null);
  const hidden = putAway && putAway === noMap(src) ? putAway : null;
  const land = useMemo(() => victoriaHere(rest, boundsOf(rest, size)), [rest, size]);
  // Further out they would cover CFA's incidents (D109), but for those Show has just fitted to the screen.
  const level = markLevel(view.zoom);
  const drawn = useMemo(() => marksAt(roads.marks, level, (m) => wide && m.near), [roads.marks, level, wide]);
  const waits = useMemo(() => { const gone = roads.marks.filter((m) => !drawn.includes(m)); return { closures: gone.some((m) => m.id.startsWith('c')), limits: gone.some((m) => !m.id.startsWith('c')) }; }, [roads.marks, drawn]);
  const mark = drawn.find((m) => m.id === marked) ?? null, said = mark && markWords(mark, false, refName);
  const near = ref ? countWords(roads.marks) : null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const opening = useMemo(() => ({ center: [start.lon, start.lat] as [number, number], zoom: start.zoom }), [mode, !style, shapeOf(style)]);

  // The first position, after the map opened elsewhere: the same map moves there, rather than a new
  // one being built (P2, measured 0.3 s apart). Not if the member has already moved it.
  // Nor once a spot has been tapped or held: it stays in sight, and the location button goes back.
  const was = useRef(opensOn), jumped = useRef(0), used = useRef(false);
  const settling = () => Date.now() - jumped.current < SETTLE_MS;
  useEffect(() => {
    if (was.current === opensOn) return;
    was.current = opensOn;
    if (dragged) return;
    if (used.current) { setDragged(true); return; }
    jumped.current = Date.now();
    const v = viewOf(home, DEPLOYMENT_ZOOM, 0);
    setOpened(home); setView(v); setRest(v);
    camera.current?.jumpTo({ center: [home.lon, home.lat], zoom: DEPLOYMENT_ZOOM });
  }, [opensOn]); // eslint-disable-line react-hooks/exhaustive-deps

  const toHome = () => {
    setDragged(false); setWide(false);
    camera.current?.easeTo({ center: [home.lon, home.lat], zoom: Math.max(view.zoom, DEPLOYMENT_ZOOM), bearing: 0, duration: 300 });
  };
  useEffect(() => {
    if (!goTo) return;
    setPicks(null); setSpot(null); setInc(null); setMarked(null); setPlc(null); setDragged(true); setWide(false);
    camera.current?.easeTo({ center: [goTo.point.lon, goTo.point.lat], zoom: Math.max(view.zoom, DEPLOYMENT_ZOOM), bearing: 0, duration: 300 });
  }, [goTo]); // eslint-disable-line react-hooks/exhaustive-deps
  const ringed = held ?? pickedWater;
  const ringedShape = useMemo(() => (ringed ? { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [ringed.lon, ringed.lat] } } : null), [ringed?.lat, ringed?.lon]); // eslint-disable-line react-hooks/exhaustive-deps
  const toAll = () => {
    if (!ref) return;
    const v = fitView(reach(ref, roads.marks), size, top + 40, 90);
    setView(v); setRest(v); setDragged(true); setWide(true);
    camera.current?.easeTo({ center: [v.lon, v.lat], zoom: v.zoom, bearing: 0, duration: 300 });
  };
  const read = (e: NativeSyntheticEvent<ViewStateChangeEvent>): MapView => {
    const { center, zoom, bearing } = e.nativeEvent;
    // The credit needs to know a touch began, not each frame of it (P6).
    if (e.nativeEvent.userInteraction) { if (Date.now() - lastTouch.current > 500) { setDragged(true); setTouched((n) => n + 1); } lastTouch.current = Date.now(); }
    return { lon: center[0], lat: center[1], zoom, bearing };
  };
  const lastTouch = useRef(0);
  const tapped = useRef(0); // a tap on a point can reach the map too: that is not a tap away
  // Anything else tapped takes the building's place.
  useEffect(() => { if (inc || spot || picks || mark || chosen || pickedWater) setPlc(null); }, [inc, spot, picks, mark, chosen, pickedWater]);
  const away = () => { if (Date.now() - tapped.current < 300) return; setPlc(null); setPicks(null); setSpot(null); setInc(null); setMarked(null); onMark(null); onWater(null); };
  const pick = (w: WaterPoint) => { tapped.current = Date.now(); setPicks(null); setSpot(null); setInc(null); setMarked(null); onMark(null); onWater(w); };
  const open = !!plc || !!spot || !!inc || !!mark || !!picked;
  useEffect(() => {
    if (!open || !shown) return;
    const h = BackHandler.addEventListener('hardwareBackPress', () => { setPlc(null); setPicks(null); setSpot(null); setInc(null); setMarked(null); return true; });
    return () => h.remove();
  }, [open, shown]);
  const box = useMemo(() => (rest.zoom >= WATER_ZOOM ? boundsOf(rest, size) : null), [rest, size]);
  const inView = useWaterIn(rest, box);
  const notMarked = useMemo(() => inView.list.filter((w) => !waterNote(water, w)), [inView.list, water]);
  const dots = useMemo(() => ({ type: 'FeatureCollection', features: notMarked.filter((w) => w.kind === 'hydrant').map((w) => ({ type: 'Feature', properties: { id: w.id }, geometry: { type: 'Point', coordinates: [w.lon, w.lat] } })) }), [notMarked]);
  // Nearest the middle first; one whose ring would sit on another's waits for a closer zoom (V8).
  const spread = useMemo(() => apart(notMarked.filter((w) => w.kind !== 'hydrant').sort((a, b) => metresBetween(rest, a) - metresBetween(rest, b)).slice(0, RINGS), rest, size), [notMarked, rest, size]);
  const rings = spread.kept;
  const dotPressed = (e: NativeSyntheticEvent<PressEventWithFeatures>) => {
    e.stopPropagation?.();
    const [lon, lat] = e.nativeEvent.lngLat;
    const hit = e.nativeEvent.features.map((f) => notMarked.find((w) => w.kind === 'hydrant' && w.id === Number(f.properties?.id))).filter((w): w is WaterPoint => !!w)
      .sort((a, b) => metresBetween({ lat, lon }, a) - metresBetween({ lat, lon }, b))[0];
    if (hit) pick(hit);
  };
  // Newest keeps its words where tags would overlap; every mark is still drawn (plan, Crowding).
  const tags = useMemo(() => new globalThis.Map(crowd(marks, view, size, now).map((t) => [t.id, t])), [marks, view, size, now]);
  // Distances in the words are from the truck when it is known, else from where the map opened.
  const from = you?.point ?? home;

  const pickPlace = useCallback((p: Parameters<typeof setPlc>[0]) => { tapped.current = Date.now(); setPicks(null); setSpot(null); setInc(null); setMarked(null); onMark(null); onWater(null); setPlc(p); }, [onMark, onWater]);
  const pickWarning = useCallback((ids: string[]) => { tapped.current = Date.now(); setSpot(null); setInc(null); setMarked(null); onMark(null); onWater(null); setPicks({ ids, i: 0 }); }, [onMark, onWater]);
  const pickSpot = useCallback((h: Parameters<typeof setSpot>[0]) => { setPicks(null); setInc(null); setMarked(null); onMark(null); onWater(null); setSpot(h); }, [onMark, onWater]);
  const pickInc = useCallback((i: Parameters<typeof setInc>[0]) => { setPicks(null); setSpot(null); setMarked(null); onMark(null); onWater(null); setInc(i); }, [onMark, onWater]);
  const pickRoadMark = useCallback((id: string | null) => { setPicks(null); setSpot(null); setInc(null); onMark(null); onWater(null); setMarked(id); }, [onMark, onWater]);

  return (
    <View style={s.wrap} testID="deployment-map" onLayout={(e) => { const { width: w, height: h } = e.nativeEvent.layout; if (w && h && (w !== size.w || h !== size.h)) setSize({ w, h }); }}>
      {error ? <Text style={s.msg}>{error}</Text>
        : !style ? <ActivityIndicator color={c.ink} style={{ flex: 1 }} />
        : (
          <Map key={`${mode}:${shapeOf(style)}`} style={{ flex: 1 }} mapStyle={style as never} logo={false} attribution={false}
            touchRotate touchPitch={false} compass={false} onPress={(e: { nativeEvent?: { lngLat?: [number, number] } }) => {
              const open = !!(spot || plc || inc || marked || chosen || pickedWater || picked) || Date.now() - tapped.current < 300 || justClosed();
              away();
              const at = e?.nativeEvent?.lngLat;
              if (!open && onTap && at && !settling()) { used.current = true; onTap({ lat: at[1], lon: at[0] }); }
            }}
            onLongPress={(e: { nativeEvent: { lngLat: [number, number] } }) => { if (settling()) return; tapped.current = Date.now(); used.current = true; onHold?.({ lat: e.nativeEvent.lngLat[1], lon: e.nativeEvent.lngLat[0] }); }}
            onDidFinishLoadingMap={() => { if (!dragged && !used.current) camera.current?.jumpTo({ center: [home.lon, home.lat], zoom: DEPLOYMENT_ZOOM }); }}
            onRegionIsChanging={(e) => setView(read(e))} onRegionDidChange={(e) => { const v = read(e); setView(v); setRest(v); }}>
            <Camera ref={camera} initialViewState={opening} />
            {/* Always on here, with no switch (D36). */}
            <TopoLayer on style={style} />
            <SatelliteLayer style={style} />
            <PowerLayer under="address_label" />
            <PlaceLayer under="address_label" box={boundsOf(rest, size)} onPick={pickPlace} />
            <WindLayer on={arrows} f={wind.f} now={wind.now} anchor={opened} centre={rest} zoom={view.zoom} reach={Math.hypot(win.width, win.height) / 2 + 120} under="address_label" />
            {/* Over the roads and under the hotspots, incidents, hydrants and labels. A tap in an area is a spot there, which names the warning (D112): only the triangle picks it. */}
            <WarningLayer feed={warnings} off={!warned} picked={picked?.id ?? null} under="address_label" areasPick={false}
              onPick={pickWarning} />
            <HotspotLayer feed={hotspots} now={wind.now} under="address_label" onPick={pickSpot} />
            <IncidentLayer feed={incidents} under="address_label" onPick={pickInc} />
            <RoadMarksLayer marks={drawn} picked={mark?.id ?? null} under="address_label" onPick={pickRoadMark} />
            <GeoJSONSource id="dep-hydrants" data={dots as never} onPress={dotPressed}>
              <Layer type="circle" id="dep-hydrant-dot" paint={{
                'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 3, 15, 7] as never, 'circle-color': c.turquoise, 'circle-stroke-color': c.black,
                'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 12, 1, 15, 2] as never,
              }} />
            </GeoJSONSource>
            {ringed && (
              <GeoJSONSource id="dep-picked" data={ringedShape as never}>
                <Layer type="circle" id="dep-picked-ring" paint={{ 'circle-radius': 22, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': c.white, 'circle-stroke-width': 4 }} />
              </GeoJSONSource>
            )}
            {rings.map((w) => (
              <Marker key={`r${w.kind}${w.id}`} id={`ring-${w.kind}${w.id}`} lngLat={[w.lon, w.lat]} anchor="top" offset={[0, -15]}>
                <Pressable style={s.unverified} onPress={() => pick(w)} accessibilityRole="button" accessibilityLabel={`Unverified ${w.kind}`}>
                  <View style={s.ring}><WaterGlyph kind={w.kind === 'dam' ? 'dam' : 'tank'} color={c.ink} /></View>
                  <Text style={s.unverifiedText} maxFontSizeMultiplier={1}>Unverified</Text>
                </Pressable>
              </Marker>
            ))}
            <MarkedWaterLayer notes={water} onPress={(n) => pick({ id: n.id, kind: n.kind, lat: n.point.lat, lon: n.point.lon, verified: null, substance: null })} />
            {you && <Marker id="you" lngLat={[you.point.lon, you.point.lat]}><YouMark marker={marker} turn={you.heading} small /></Marker>}
            {/* Oldest first, so the newest is drawn on top. All of them over the water, which can load after them. */}
            {[...marks].sort((a, b) => a.at - b.at).filter((m) => !tags.get(m.id)?.held).map((m, i) => {
              const held = (tags.get(m.id)?.under ?? []).map((id) => marks.find((x) => x.id === id)!);
              return (
                <Marker key={m.id} id={`mark-${m.id}`} lngLat={[m.point.lon, m.point.lat]} anchor="bottom" style={{ zIndex: 10 + i }}>
                  <MarkTag m={m} now={now} words={tags.get(m.id)?.words ?? false} held={held} chosen={chosen === m.id || held.some((h) => h.id === chosen)}
                    onPress={() => { setPicks(null); setSpot(null); setInc(null); setMarked(null); onMark(m.id, held.map((h) => h.id)); }} />
                </Marker>
              );
            })}
            {dropped && <SpotMark at={dropped} />}
          </Map>
        )}

      {!!view.bearing && Math.abs(((view.bearing + 180) % 360) - 180) > 1 && (
        <NorthUp bearing={view.bearing} style={[s.north, near ? { top: top + 24 } : null]} onPress={() => { camera.current?.easeTo({ center: [rest.lon, rest.lat], zoom: view.zoom, bearing: 0, duration: 300 }); setView({ ...view, bearing: 0 }); setRest({ ...rest, bearing: 0 }); }} />
      )}
      <View pointerEvents="box-none" style={s.corner} onLayout={(e) => setTop(e.nativeEvent.layout.height)}>
        {/* The wind as a dot, and the notices about missing data tucked behind it once they have shown (D75). Where the
            map already says the district is missing, or that it is outside Victoria, not said again for limits. */}
        <WindDot f={wind.f} busy={busy} now={wind.now} items={items} undo={dismissed.undo}
          notes={[...(noMap(src) ? roads.notes.filter((t) => !t.startsWith(NO_LIMITS)) : roads.notes), ...(warned ? [] : [WARNINGS_OFF]), ...(hidden ? [hidden] : [])]}
          extra={hidden && src?.missing ? <NoMap src={src} online={!!online} /> : null} extraNote={hidden} />
        {!!near && (
          <View style={s.said}>
            {!!near && (
              <Pressable style={s.count} onPress={wide ? toHome : toAll} accessibilityRole="button" accessibilityLabel={wide ? `Back to ${refName}` : `Roads near ${refName}: ${near}. Show`} testID="road-count">
                <Text style={ui.warningText}>{wide ? `Back to ${refName}` : near}</Text>
              </Pressable>
            )}
          </View>
        )}
      </View>

      {style && <MapCredit map={style} style={BESIDE_STACK_WIDE} touched={touched}
        hint={land && !spot && !inc && !said && !picked && (!box || inView.tooMany) ? zoomFor(true, waits.closures, roads.zoomIn || waits.limits) : waits.closures || waits.limits ? zoomFor(false, waits.closures, true) : roads.zoomIn ? 'Zoom in to see every limit and ford' : spread.others > 0 ? 'Zoom in to see every dam and tank' : null} />}
      <MapStack items={stack} shown={shown} />
      {dragged && <LocationButton next="centre" onPress={toHome} />}
      <View pointerEvents="box-none" style={s.foot}>
        {((noMap(src) && !hidden) || (!noMap(src) && past)) && (
          <View style={[s.solid, { marginBottom: 12 + ROUND + 12 }]}>
            {noMap(src) ? <NoMap src={src} online={!!online} /> : <Warning>{past}</Warning>}
            {/* It can be put away: then it waits with the other notices behind the wind dot, its button on the card (D75). */}
            {noMap(src) && <Pressable style={s.hide} onPress={() => setPutAway(noMap(src))} accessibilityRole="button" accessibilityLabel="Hide this notice" testID="hide-nomap"><Text style={ui.btnText}>Hide</Text></Pressable>}
          </View>
        )}
        {said && !chosen && (
          <View style={s.strip} accessibilityLiveRegion="polite" testID="mark-bar">
            <View style={s.stripHead}>
              <View style={{ flex: 1 }}>
                <Text style={ui.name}>{said.title}</Text>
                {!!said.where && <Text style={ui.body}>{said.where}</Text>}
                {said.detail && <Text style={ui.body} numberOfLines={6}>{said.detail}</Text>}
                <Text style={ui.small}>{said.source}</Text>
              </View>
              <Pressable style={s.close} onPress={() => setMarked(null)} accessibilityRole="button" accessibilityLabel="Close"><Text style={ui.btnText}>Close</Text></Pressable>
            </View>
          </View>
        )}
        {spot && (() => { const w = hotspotWords(spot, null, wind.now); return (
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
        {plc && !inc && !spot && !picks && (
          <PlaceStrip place={plc} onClose={() => setPlc(null)} onDirections={onDirections ? (p) => { setPlc(null); onDirections(p.point, p.name); } : undefined} />
        )}
        {inc && incidents && !spot && (() => { const w = incidentWords(inc, from), r = feedRead(incidents, wind.now); return (
          <View style={s.strip} accessibilityLiveRegion="polite">
            <View style={s.stripHead}>
              <View style={{ flex: 1 }}>
                <Text style={ui.body}><Text style={ui.name}>{w.name}</Text>{w.how ? `, ${w.how}` : ''}</Text>
                <Text style={ui.detail}>{w.where.replace('at the job', 'here')}</Text>
                {!!incidentMore(inc, wind.now) && <Text style={ui.detail}>{incidentMore(inc, wind.now)}</Text>}
                <Text style={ui.small}>{r.text}</Text>
              </View>
              <Pressable style={s.close} onPress={() => setInc(null)} accessibilityRole="button" accessibilityLabel="Close"><Text style={ui.btnText}>Close</Text></Pressable>
            </View>
            {onDirections && (
              <Pressable style={[ui.btn, ui.main]} onPress={() => { setInc(null); onDirections(inc, incidentName(inc)); }} accessibilityRole="button" accessibilityLabel={`Directions to ${incidentName(inc)}`} testID="incident-directions">
                <Text style={[ui.btnText, ui.mainText]}>Directions</Text>
              </Pressable>
            )}
          </View>
        ); })()}
        {picked && warnings && !spot && !inc && !said && (
          <WarningStrip w={picked} feed={warnings} from={ref ?? null} fromName={refName ?? 'here'} now={wind.now} more={picks!.ids.length - 1}
            onNext={() => setPicks({ ...picks!, i: (picks!.i + 1) % picks!.ids.length })} onFull={() => setFull(picked)} onClose={() => setPicks(null)} />
        )}
      </View>
      <WarningPage w={full} feed={warnings} now={wind.now} onBack={() => setFull(null)} />
    </View>
  );
}

const sheet = themed((c) => StyleSheet.create({
  wrap: { flex: 1, overflow: 'hidden', backgroundColor: c.page },
  msg: { color: c.ink, fontFamily: font.regular, fontSize: 17, padding: 16 },
  corner: { zIndex: 5, flexWrap: 'wrap', position: 'absolute', left: 12, right: 12, top: 12, flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  said: { flexShrink: 1, alignItems: 'flex-start', gap: 6 },
  count: { minHeight: 48, justifyContent: 'center', backgroundColor: c.page, borderWidth: 2, borderColor: c.magenta, borderRadius: 4, paddingHorizontal: 12, paddingVertical: 6 },
  hide: { position: 'absolute', right: 4, top: 4, minHeight: 48, minWidth: 64, alignItems: 'center', justifyContent: 'center' },
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: 8, alignItems: 'center' },
  north: { position: 'absolute', right: 12, top: 12 },
  solid: { alignSelf: 'stretch', marginHorizontal: 12, marginBottom: 4, backgroundColor: c.page, borderRadius: 4 },
  strip: { alignSelf: 'stretch', backgroundColor: c.page, borderTopWidth: 1, borderTopColor: c.rule, paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
  stripHead: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  close: { minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center' },
  unverified: { alignItems: 'center' },
  ring: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderStyle: 'dashed', borderColor: c.ink, backgroundColor: c.page, alignItems: 'center', justifyContent: 'center' },
  unverifiedText: { color: c.ink, backgroundColor: c.page, fontFamily: font.bold, fontSize: 14, lineHeight: 18, paddingHorizontal: 4 },
}));
