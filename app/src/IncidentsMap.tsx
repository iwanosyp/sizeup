// The incidents map (D21, docs/pages-wind-map.md, Incidents map): every incident in CFA's
// feed that isn't Safe or a false alarm, around the job, with the ones in view listed under
// it, nearest the job first. Each has its icon (D22, MapIcons.tsx). The feed is read
// when the page opens and every 2 minutes while it is open (JobScreen); nothing about the
// job is sent (D19). CC BY 4.0, published by CFA on DataVic (D34).
import { Camera, type CameraRef, Map, Marker, type ViewStateChangeEvent } from '@maplibre/maplibre-react-native';
import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, type NativeSyntheticEvent, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { feedRead, type Incident, incidentsIn, incidentWords } from './incidents.ts';
import type { IncidentsState } from './incidentsStore.ts';
import type { Point } from './location.ts';
import { MapCredit, NorthUp, Pin, useMapStyle } from './mapParts.tsx';
import { boundsOf, type Size, type View as MapView, zoomAcross } from './mapView.ts';
import { IncidentTile } from './MapIcons.tsx';
import { PageTop } from './Pages.tsx';
import { font, themed } from './theme.ts';
import { useLook, Warning } from './ui.tsx';

export { FIRE, OTHER } from './MapIcons.tsx';
/** The view it opens on, across. */
const ACROSS_KM = 20;
/** Rows in the list at most: the rest are on the map. */
const LISTED = 30;

export function IncidentsMap({ job, now, state, onBack }: { job: Point; now: number; state: IncidentsState; onBack: () => void }) {
  const { mode, c, ui } = useLook();
  const s = sheet(mode);
  const { style, error } = useMapStyle(job, mode, true);
  const camera = useRef<CameraRef>(null);
  const win = useWindowDimensions();
  const [size, setSize] = useState<Size>({ w: win.width, h: Math.round(win.height * 0.45) });
  const home = useMemo<MapView>(() => ({ ...job, zoom: zoomAcross(job.lat, size.w, ACROSS_KM * 1000), bearing: 0 }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [job.lat, job.lon]);
  const [view, setView] = useState<MapView>(home);
  const opening = useMemo(() => ({ center: [home.lon, home.lat] as [number, number], zoom: home.zoom }), [home]);
  const { feed, failed } = state;
  const shown = useMemo(() => incidentsIn(feed, job, boundsOf(view, size)), [feed, job, view, size]);
  const old = feed ? feedRead(feed, now).old : false;
  const stopped = (e: NativeSyntheticEvent<ViewStateChangeEvent>) => {
    const { center, zoom, bearing } = e.nativeEvent;
    setView({ lon: center[0], lat: center[1], zoom, bearing });
  };
  const centre = (i: Incident) => camera.current?.easeTo({ center: [i.lon, i.lat], zoom: Math.max(view.zoom, 12), duration: 400 });

  return (
    <View style={{ flex: 1 }}>
      <View style={s.top}>
        <PageTop title="Incidents map" onBack={onBack} />
        {feed ? (old
          ? <Warning>{feedRead(feed, now).text}</Warning>
          : <Text style={ui.detail}>{feedRead(feed, now).text}</Text>)
          : <Text style={ui.detail}>{failed ? 'Can\'t read the CFA feed. No signal?' : 'Reading the CFA feed...'}</Text>}
        {feed && failed && <Text style={ui.small}>Can't read the CFA feed now. No signal? Showing the last read.</Text>}
      </View>
      <View style={{ height: size.h }} onLayout={(e) => { const { width: w, height: h } = e.nativeEvent.layout; if (w && h && (w !== size.w || h !== size.h)) setSize({ w, h }); }}>
        {error ? <Text style={s.msg}>The offline map did not load: {error}</Text>
          : !style ? <ActivityIndicator color={c.ink} style={{ flex: 1 }} />
          : (
            <Map key={mode} style={{ flex: 1 }} mapStyle={style as never} logo={false} attribution={false} touchRotate touchPitch={false} compass={false} onRegionDidChange={stopped}>
              <Camera ref={camera} initialViewState={opening} />
              {(feed?.items ?? []).map((i) => (
                <Marker key={i.id} id={`inc${i.id}`} lngLat={[i.lon, i.lat]} anchor="center" onPress={() => centre(i)}>
                  <View accessible accessibilityLabel={incidentWords(i, job).name}><IncidentTile i={i} /></View>
                </Marker>
              ))}
              <Marker id="job" lngLat={[job.lon, job.lat]} anchor="bottom"><Pin /></Marker>
            </Map>
          )}
        {style && <MapCredit />}
        {!!view.bearing && Math.abs(((view.bearing + 180) % 360) - 180) > 1 && (
          <NorthUp bearing={view.bearing} style={s.north} onPress={() => { camera.current?.easeTo({ center: [view.lon, view.lat], zoom: view.zoom, bearing: 0, duration: 300 }); setView({ ...view, bearing: 0 }); }} />
        )}
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={ui.page}>
        {feed && !shown.length && <Text style={ui.body}>No incidents in the CFA feed in this view.</Text>}
        {shown.slice(0, LISTED).map((i) => {
          const w = incidentWords(i, job, now);
          return (
            <Pressable key={i.id} style={s.row} onPress={() => centre(i)} accessibilityRole="button" accessibilityLabel={`${w.name}, ${w.how}. ${w.where}`}>
              <View style={s.key}><IncidentTile i={i} list /></View>
              <View style={{ flex: 1 }}>
                <Text style={ui.body}><Text style={s.name}>{w.name}</Text>{w.how ? `, ${w.how}` : ''}</Text>
                <Text style={ui.detail}>{w.where}</Text>
              </View>
            </Pressable>
          );
        })}
        {shown.length > LISTED && <Text style={ui.small}>{shown.length - LISTED} more in view. Zoom in to list them.</Text>}
        <Text style={ui.small}>From CFA's incidents feed (CC BY 4.0), data.emergency.vic.gov.au, in CFA's own words. Points only, not fire areas. Not warnings: for those, use VicEmergency.</Text>
      </ScrollView>
    </View>
  );
}

const sheet = themed((c) => StyleSheet.create({
  top: { paddingHorizontal: 16, paddingBottom: 10, gap: 6 },
  msg: { color: c.ink, fontFamily: font.regular, fontSize: 17, padding: 16 },
  key: { marginTop: 1 },
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', minHeight: 48, paddingVertical: 4 },
  name: { fontFamily: font.bold },
  north: { position: 'absolute', right: 12, top: 12 },
}));
