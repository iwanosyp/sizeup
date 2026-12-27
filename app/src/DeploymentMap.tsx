// The deployment map (N17 step 2, docs/strike-team-plan.md): full screen, north up, topo always
// on (D36), with the wind, CFA's incidents and the satellite hotspots (D30), closures, limits
// and fords (D47), and the truck. The crew's marks (step 3), and the water in view, with what
// the crew marked crossed out (step 4). Kept apart from the job map: a job opens on top of it.
import { Camera, type CameraRef, GeoJSONSource, Layer, Map, Marker, type PressEventWithFeatures, type ViewStateChangeEvent } from '@maplibre/maplibre-react-native';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, type NativeSyntheticEvent, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useDeploymentRoads } from './deploymentRoads.ts';
import { HotspotLayer } from './HotspotLayer.tsx';
import { type Hotspot, type HotspotFeed, hotspotWords } from './hotspots.ts';
import { IncidentLayer } from './IncidentLayer.tsx';
import { feedRead, type Incident, type IncidentFeed, incidentWords } from './incidents.ts';
import type { Point } from './location.ts';
import { MapCredit, NorthUp, useMapStyle, noMap } from './mapParts.tsx';
import { BESIDE_STACK, LocationButton, MapStack, ROUND, type StackItem } from './MapStack.tsx';
import { boundsOf, fitView, type Size, type View as MapView, viewOf } from './mapView.ts';
import { type Mark, waterNote, type WaterNote } from './deployment.ts';
import { WaterGlyph } from './MapIcons.tsx';
import { MarkedWaterLayer } from './MarkedWater.tsx';
import { metresBetween, type WaterPoint } from './water.ts';
import { useWaterIn } from './waterStore.ts';
import { crowd } from './marks.ts';
import { MarkTag } from './MarkTag.tsx';
import type { You } from './nav/useDrive.ts';
import { countWords, markWords, reach } from './roadMarks.ts';
import { RoadMarksLayer } from './RoadMarksLayer.tsx';
import type { Marker as MarkerKind } from './settings.ts';
import { font, themed } from './theme.ts';
import { TopoLayer } from './TopoLayer.tsx';
import type { Truck } from './truck.ts';
import { useLook, Warning } from './ui.tsx';
import type { Forecast } from './weather.ts';
import { WindLayer } from './WindLayer.tsx';
import { You as YouMark } from './You.tsx';

/** About a few kilometres across: enough to see the country round the truck. */
export const DEPLOYMENT_ZOOM = 13;
/** Water shows from this close in; further out it would be a smear. */
export const WATER_ZOOM = 12.5;
/** At most this many tanks and dams drawn, nearest the middle first. */
const RINGS = 60;

type Props = {
  /** Where the map opens and the location button goes back to: the truck, else the Staging mark, else the member's area. */
  home: Point;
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
  stack: StackItem[];
  /** False while the menu or a question is over it. */
  shown: boolean;
  /** The wind box, top left. */
  children?: ReactNode;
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
};

export function DeploymentMap({ home, you, staging, hazards, limits, truck, marker, wind, arrows, hotspots, incidents, stack, shown, children, marks, chosen, onMark, now, water, pickedWater, onWater }: Props) {
  const { mode, c, ui } = useLook();
  const s = sheet(mode);
  // The map's pack is chosen where it opened: a moving truck doesn't reload it every 100 m.
  const opened = useRef(home).current;
  const { style, error, src } = useMapStyle(opened, mode);
  const camera = useRef<CameraRef>(null);
  const win = useWindowDimensions();
  const [size, setSize] = useState<Size>({ w: win.width, h: Math.max(200, win.height - 260) });
  const start = useMemo(() => viewOf(opened, DEPLOYMENT_ZOOM, 0), [opened]);
  const [view, setView] = useState<MapView>(start);
  const [rest, setRest] = useState<MapView>(start);
  const [dragged, setDragged] = useState(false);
  const [touched, setTouched] = useState(0);
  const [spot, setSpot] = useState<Hotspot | null>(null);
  const [inc, setInc] = useState<Incident | null>(null);
  const [marked, setMarked] = useState<string | null>(null); // a road mark tapped
  const [wide, setWide] = useState(false); // moved out to show every road mark near the truck
  const [top, setTop] = useState(0); // how far down the boxes in the corner come
  // Distances are from here, and only these are counted as near; not from the member's area, which is only where the map opens.
  const ref = you?.point ?? staging, refName = you ? 'the truck' as const : staging ? 'Staging' as const : null;
  const roads = useDeploymentRoads({ from: ref, view: rest, size, hazards, limits, truck, now: wind.now });
  const mark = roads.marks.find((m) => m.id === marked) ?? null, said = mark && markWords(mark, false, refName);
  const near = ref ? countWords(roads.marks) : null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const opening = useMemo(() => ({ center: [start.lon, start.lat] as [number, number], zoom: start.zoom }), [mode, !style]);

  const toHome = () => {
    setDragged(false); setWide(false);
    camera.current?.easeTo({ center: [home.lon, home.lat], zoom: Math.max(view.zoom, DEPLOYMENT_ZOOM), bearing: 0, duration: 300 });
  };
  const toAll = () => {
    if (!ref) return;
    const v = fitView(reach(ref, roads.marks), size, top + 40, 90);
    setView(v); setRest(v); setDragged(true); setWide(true);
    camera.current?.easeTo({ center: [v.lon, v.lat], zoom: v.zoom, bearing: 0, duration: 300 });
  };
  const read = (e: NativeSyntheticEvent<ViewStateChangeEvent>): MapView => {
    const { center, zoom, bearing } = e.nativeEvent;
    if (e.nativeEvent.userInteraction) { setDragged(true); setTouched((n) => n + 1); }
    return { lon: center[0], lat: center[1], zoom, bearing };
  };
  const tapped = useRef(0); // a tap on a point can reach the map too: that is not a tap away
  const away = () => { if (Date.now() - tapped.current < 300) return; setSpot(null); setInc(null); setMarked(null); onMark(null); onWater(null); };
  const pick = (w: WaterPoint) => { tapped.current = Date.now(); setSpot(null); setInc(null); setMarked(null); onMark(null); onWater(w); };
  const open = !!spot || !!inc || !!mark;
  useEffect(() => {
    if (!open || !shown) return;
    const h = BackHandler.addEventListener('hardwareBackPress', () => { setSpot(null); setInc(null); setMarked(null); return true; });
    return () => h.remove();
  }, [open, shown]);
  const box = useMemo(() => (rest.zoom >= WATER_ZOOM ? boundsOf(rest, size) : null), [rest, size]);
  const inView = useWaterIn(opened, box);
  const notMarked = useMemo(() => inView.list.filter((w) => !waterNote(water, w)), [inView.list, water]);
  const dots = useMemo(() => ({ type: 'FeatureCollection', features: notMarked.filter((w) => w.kind === 'hydrant').map((w) => ({ type: 'Feature', properties: { id: w.id }, geometry: { type: 'Point', coordinates: [w.lon, w.lat] } })) }), [notMarked]);
  const rings = useMemo(() => notMarked.filter((w) => w.kind !== 'hydrant').sort((a, b) => metresBetween(rest, a) - metresBetween(rest, b)).slice(0, RINGS), [notMarked, rest]);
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

  return (
    <View style={s.wrap} testID="deployment-map" onLayout={(e) => { const { width: w, height: h } = e.nativeEvent.layout; if (w && h && (w !== size.w || h !== size.h)) setSize({ w, h }); }}>
      {error ? <Text style={s.msg}>The offline map did not load: {error}</Text>
        : !style ? <ActivityIndicator color={c.ink} style={{ flex: 1 }} />
        : (
          <Map key={mode} style={{ flex: 1 }} mapStyle={style as never} logo={false} attribution={false}
            touchRotate touchPitch={false} compass={false} onPress={away}
            onDidFinishLoadingMap={() => { if (!dragged) camera.current?.jumpTo({ center: [home.lon, home.lat], zoom: DEPLOYMENT_ZOOM }); }}
            onRegionIsChanging={(e) => setView(read(e))} onRegionDidChange={(e) => { const v = read(e); setView(v); setRest(v); }}>
            <Camera ref={camera} initialViewState={opening} />
            {/* Always on here, with no switch (D36). */}
            <TopoLayer on style={style} />
            <WindLayer on={arrows} f={wind.f} now={wind.now} anchor={opened} centre={rest} zoom={view.zoom} reach={Math.hypot(win.width, win.height) / 2 + 120} under="address_label" />
            <HotspotLayer feed={hotspots} now={wind.now} under="address_label" onPick={(h) => { setInc(null); setMarked(null); onMark(null); onWater(null); setSpot(h); }} />
            <IncidentLayer feed={incidents} under="address_label" onPick={(i) => { setSpot(null); setMarked(null); onMark(null); onWater(null); setInc(i); }} />
            <RoadMarksLayer marks={roads.marks} picked={mark?.id ?? null} under="address_label" onPick={(id) => { setSpot(null); setInc(null); onMark(null); onWater(null); setMarked(id); }} />
            <GeoJSONSource id="dep-hydrants" data={dots as never} onPress={dotPressed}>
              <Layer type="circle" id="dep-hydrant-dot" paint={{
                'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 3, 15, 7] as never, 'circle-color': c.turquoise, 'circle-stroke-color': c.black,
                'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 12, 1, 15, 2] as never,
              }} />
            </GeoJSONSource>
            {pickedWater && (
              <GeoJSONSource id="dep-picked" data={{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [pickedWater.lon, pickedWater.lat] } } as never}>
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
                    onPress={() => { setSpot(null); setInc(null); setMarked(null); onMark(m.id, held.map((h) => h.id)); }} />
                </Marker>
              );
            })}
          </Map>
        )}

      {!!view.bearing && Math.abs(((view.bearing + 180) % 360) - 180) > 1 && (
        <NorthUp bearing={view.bearing} style={[s.north, near || roads.notes.length ? { top: top + 24 } : null]} onPress={() => { camera.current?.easeTo({ center: [view.lon, view.lat], zoom: view.zoom, bearing: 0, duration: 300 }); setView({ ...view, bearing: 0 }); setRest({ ...rest, bearing: 0 }); }} />
      )}
      <View pointerEvents="box-none" style={s.corner} onLayout={(e) => setTop(e.nativeEvent.layout.height)}>
        {children}
        {(!!near || roads.notes.length > 0) && (
          <View style={s.said}>
            {!!near && (
              <Pressable style={s.count} onPress={wide ? toHome : toAll} accessibilityRole="button" accessibilityLabel={wide ? `Back to ${refName}` : `Roads near ${refName}: ${near}. Show all`} testID="road-count">
                <Text style={ui.warningText}>{wide ? `Back to ${refName}` : `${near}. Show all`}</Text>
              </Pressable>
            )}
            {roads.notes.map((t) => <Warning key={t}>{t}</Warning>)}
          </View>
        )}
      </View>

      {style && <MapCredit style={BESIDE_STACK} touched={touched} />}
      <MapStack items={stack} shown={shown} />
      {dragged && <LocationButton next="centre" onPress={toHome} />}
      <View pointerEvents="box-none" style={s.foot}>
        {noMap(src) && <View style={[s.solid, { marginBottom: 12 + ROUND + 12 }]}><Warning>{noMap(src)}</Warning></View>}
        {style && !spot && !inc && !said && (!box || inView.tooMany) ? <View style={s.small}><Text style={ui.small}>Zoom in to see the water{roads.zoomIn ? ', limits and fords' : ''}</Text></View>
          : roads.zoomIn && <View style={s.small}><Text style={ui.small}>Zoom in to see every limit and ford</Text></View>}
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
                <Text style={ui.small}>Not for safety-of-life decisions.</Text>
              </View>
              <Pressable style={s.close} onPress={() => setSpot(null)} accessibilityRole="button" accessibilityLabel="Close"><Text style={ui.btnText}>Close</Text></Pressable>
            </View>
          </View>
        ); })()}
        {inc && incidents && !spot && (() => { const w = incidentWords(inc, from), r = feedRead(incidents, wind.now); return (
          <View style={s.strip} accessibilityLiveRegion="polite">
            <View style={s.stripHead}>
              <View style={{ flex: 1 }}>
                <Text style={ui.body}><Text style={ui.name}>{w.name}</Text>{w.how ? `, ${w.how}` : ''}</Text>
                <Text style={ui.detail}>{w.where.replace('at the job', 'here')}</Text>
                <Text style={ui.small}>{r.text}</Text>
              </View>
              <Pressable style={s.close} onPress={() => setInc(null)} accessibilityRole="button" accessibilityLabel="Close"><Text style={ui.btnText}>Close</Text></Pressable>
            </View>
          </View>
        ); })()}
      </View>
    </View>
  );
}

const sheet = themed((c) => StyleSheet.create({
  wrap: { flex: 1, overflow: 'hidden', backgroundColor: c.page },
  msg: { color: c.ink, fontFamily: font.regular, fontSize: 17, padding: 16 },
  corner: { position: 'absolute', left: 12, right: 12, top: 12, flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  said: { flexShrink: 1, alignItems: 'flex-start', gap: 6 },
  count: { minHeight: 48, justifyContent: 'center', backgroundColor: c.page, borderWidth: 2, borderColor: c.magenta, borderRadius: 4, paddingHorizontal: 12, paddingVertical: 6 },
  small: { backgroundColor: c.page, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4, marginBottom: 4 },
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
