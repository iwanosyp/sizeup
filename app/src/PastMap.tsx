// The final map of a past deployment (N24, docs/mockups/n24.html). Kept apart from the open
// deployment's map so that nothing live can be on it: no truck, wind, incidents, hotspots,
// closures or water of today. Every mark is an outline with its date.
import { PlaceLayer } from './PlaceLayer.tsx';
import { Camera, type CameraRef, Map, Marker, type ViewStateChangeEvent } from '@maplibre/maplibre-react-native';
import { NoMap } from './GetDistrict.tsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, type NativeSyntheticEvent, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { Deployment } from './deployment.ts';
import type { Point } from './location.ts';
import { MapCredit, useMapStyle } from './mapParts.tsx';
import { fitView, type Size, type View as MapView } from './mapView.ts';
import { CrossedWater } from './MarkedWater.tsx';
import { crowd } from './marks.ts';
import { MarkGlyph, MarkTag } from './MarkTag.tsx';
import { label } from './packs.ts';
import type { Line } from './pastDeployment.ts';
import { font, palettes, themed } from './theme.ts';
import { dated } from './time.ts';
import { SatelliteLayer } from './Satellite.tsx';
import { TopoLayer } from './TopoLayer.tsx';
import { useLook, Warning } from './ui.tsx';

/** No closer than this on opening, so one mark still has country round it. */
const CLOSEST = 14.5;

/** Half a tag's width clear at each side on opening. */
const TAG_ROOM = 90;

/** A line with a place: every one but a general note's. */
type Placed = Line & { point: Point; kind: Exclude<Line['kind'], 'note'> };
const placed = (l: Line | null): l is Placed => !!l?.point;

type Props = {
  d: Deployment;
  lines: Line[];
  /** The line looked at: where it was, even if since moved or removed. */
  picked: Line | null;
  now: number;
  /** A mark or marked water was tapped: its line. */
  onPick: (key: string) => void;
  onAway: () => void;
};

export function PastMap({ d, lines: every, picked: any, now, onPick, onAway }: Props) {
  const lines = every.filter(placed), picked = placed(any) ? any : null;
  const { mode, c } = useLook();
  const s = sheet(mode);
  const win = useWindowDimensions();
  const [size, setSize] = useState<Size>({ w: win.width, h: Math.max(200, win.height - 200) });
  const still = lines.filter((l) => l.still);
  const all = (sz: Size) => fitView((still.length ? still : lines).map((l) => l.point), { w: sz.w - TAG_ROOM, h: sz.h }, 70, 40, CLOSEST);
  const first = useRef(lines.length ? all(size) : null).current;
  const [view, setView] = useState<MapView | null>(first);
  const camera = useRef<CameraRef>(null);
  const { style, error, src } = useMapStyle(first && { lat: first.lat, lon: first.lon }, mode, true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const opening = useMemo(() => first && ({ center: [first.lon, first.lat] as [number, number], zoom: first.zoom }), [mode, !style]);
  useEffect(() => {
    if (picked) camera.current?.easeTo({ center: [picked.point.lon, picked.point.lat], zoom: Math.max(view?.zoom ?? 0, 13), bearing: 0, duration: 300 });
  }, [picked?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const tapped = useRef(0); // a tap on a mark can reach the map too: that is not a tap away
  const pick = (key: string) => { tapped.current = Date.now(); onPick(key); };
  const read = (e: NativeSyntheticEvent<ViewStateChangeEvent>) => { const { center, zoom, bearing } = e.nativeEvent; setView({ lon: center[0], lat: center[1], zoom, bearing }); };
  const tags = useMemo(() => new globalThis.Map(view ? crowd(d.marks, view, size, now, true).map((t) => [t.id, t]) : []), [d.marks, view, size, now]);
  const keyOf = (id: string) => still.find((l) => l.mark?.id === id)!.key;
  const ghost = picked && !picked.still ? picked : null; // since moved or removed
  if (!first || !opening) return <View style={s.wrap}><Text style={s.msg}>Nothing left to show on the map.</Text></View>;

  return (
    <View style={s.wrap} testID="past-map" onLayout={(e) => { const { width: w, height: h } = e.nativeEvent.layout; if (w && h && (w !== size.w || h !== size.h)) setSize({ w, h }); }}>
      {error ? <Text style={s.msg}>{error}</Text>
        : !style ? <ActivityIndicator color={c.ink} style={{ flex: 1 }} />
        : (
          <Map key={mode} style={{ flex: 1 }} mapStyle={style as never} logo={false} attribution={false} touchRotate={false} touchPitch={false} compass={false}
            onPress={() => { if (Date.now() - tapped.current >= 300) onAway(); }}
            onDidFinishLoadingMap={() => { const v = picked ? { ...picked.point, zoom: 14 } : all(size); camera.current?.jumpTo({ center: [v.lon, v.lat], zoom: v.zoom }); }}
            onRegionIsChanging={read} onRegionDidChange={read}>
            <Camera ref={camera} initialViewState={opening} />
            <TopoLayer on style={style} />
            <SatelliteLayer style={style} />
            <PlaceLayer />
            {still.filter((l) => l.water).map((l) => (
              <Marker key={l.key} id={`past-${l.key}`} lngLat={[l.point.lon, l.point.lat]} anchor="top" offset={[0, -16]}>
                <View style={ghost && s.back}><CrossedWater note={l.water!} time={dated(l.at, now)} chosen={picked?.key === l.key} onPress={() => pick(l.key)} /></View>
              </Marker>
            ))}
            {[...d.marks].sort((a, b) => a.at - b.at).filter((m) => !tags.get(m.id)?.held).map((m) => {
              const held = (tags.get(m.id)?.under ?? []).map((id) => d.marks.find((x) => x.id === id)!);
              return (
                <Marker key={m.id} id={`past-${m.id}`} lngLat={[m.point.lon, m.point.lat]} anchor="bottom">
                  <View style={ghost && s.back}>
                    <MarkTag m={m} now={now} past words={tags.get(m.id)?.words ?? false} held={held}
                      chosen={!!picked?.still && [m, ...held].some((x) => x === picked.mark)} onPress={() => pick(keyOf(m.id))} />
                  </View>
                </Marker>
              );
            })}
            {ghost && (
              <Marker id="past-was" lngLat={[ghost.point.lon, ghost.point.lat]}>
                <View style={s.ghost} testID="past-was" accessible accessibilityLabel={`${ghost.words}, ${dated(ghost.at, now)}. Not on the final map`}>
                  {ghost.kind === 'water' ? <CrossedWater note={ghost.water!} time={null} /> : <MarkGlyph kind={ghost.kind} color={palettes.night.ink} />}
                </View>
              </Marker>
            )}
          </Map>
        )}
      {style && <MapCredit map={style} style={{ top: 8, bottom: undefined }} />}
      {src?.missing && <View style={s.foot}><NoMap src={src} /></View>}
    </View>
  );
}

const sheet = themed((c) => StyleSheet.create({
  wrap: { flex: 1, overflow: 'hidden', backgroundColor: c.page },
  msg: { color: c.ink, fontFamily: font.regular, fontSize: 17, padding: 16 },
  back: { opacity: 0.45 },
  ghost: { minWidth: 44, minHeight: 44, borderRadius: 22, borderWidth: 3, borderStyle: 'dashed', borderColor: palettes.night.ink, backgroundColor: palettes.night.page, alignItems: 'center', justifyContent: 'center' },
  foot: { position: 'absolute', left: 12, right: 12, bottom: 8, backgroundColor: c.page, borderRadius: 4 },
}));
