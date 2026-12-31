// Place it (N17 step 3, docs/mockups/strike-team.html, "Place it"): for something seen from a
// distance, or when the GPS isn't good enough to mark at the truck. The map moves under a fixed
// pin; distance and direction from the truck help check the spot, and are left out with no
// position. The time is when it was seen: when this opened.
import { PlaceLayer } from './PlaceLayer.tsx';
import { Camera, Map, type MapRef, Marker, type ViewStateChangeEvent } from '@maplibre/maplibre-react-native';
import { NoMap } from './GetDistrict.tsx';
import { useRef, useState } from 'react';
import { ActivityIndicator, type NativeSyntheticEvent, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { type Mark, markName, type MarkKind } from './deployment.ts';
import type { Point } from './location.ts';
import { MapCredit, Pin, useMapAlong, noMap } from './mapParts.tsx';
import { fromTruck } from './marks.ts';
import { MarkGlyph, MarkTag } from './MarkTag.tsx';
import type { You } from './nav/useDrive.ts';
import type { Marker as MarkerKind } from './settings.ts';
import { font, themed } from './theme.ts';
import { SatelliteLayer } from './Satellite.tsx';
import { TopoLayer } from './TopoLayer.tsx';
import { clock, when } from './time.ts';
import { useLook, Warning } from './ui.tsx';
import { You as YouMark } from './You.tsx';

type Props = {
  kind: MarkKind;
  /** What the crew called an Other mark. */
  name?: string;
  /** When the one it takes the place of was marked, for a kind with only one (Staging, Meeting point). */
  replaces?: number | null;
  /** Moving a mark that is already there: its name goes in the heading. */
  moving?: boolean;
  start: Point;
  you: You | null;
  marker: MarkerKind;
  /** The other marks, as icons, so the new one can be put beside them. */
  others: Mark[];
  /** Why it wasn't marked at the truck, when that was asked for. */
  why?: string | null;
  /** When it was seen. */
  seen: number;
  now: number;
  onSave: (p: Point) => void;
  onCancel: () => void;
};

export function PlaceMark({ kind, name, replaces = null, moving = false, start, you, marker, others, why, seen, now, onSave, onCancel }: Props) {
  const look = useLook();
  const mode = useRef(look.mode).current;
  const { c, ui } = look;
  const s = sheet(look.mode);
  const opened = useRef(start).current;
  const map = useRef<MapRef>(null);
  const [centre, setCentre] = useState<Point>(opened);
  const win = useWindowDimensions();
  const { style, error, src, past } = useMapAlong(opened, centre, mode, { w: win.width, h: win.height });
  const read = (e: NativeSyntheticEvent<ViewStateChangeEvent>) => { const [lon, lat] = e.nativeEvent.center; setCentre({ lat, lon }); };
  const away = fromTruck(you?.point ?? null, centre);

  async function save() {
    const ll = await map.current?.getCenter();
    const p = ll ? { lat: ll[1], lon: ll[0] } : centre;
    onSave({ lat: Math.round(p.lat * 1e6) / 1e6, lon: Math.round(p.lon * 1e6) / 1e6 });
  }

  return (
    <View style={{ flex: 1 }}>
      <View style={s.top}>
        <Text style={ui.h2} accessibilityRole="header">{moving ? `Move ${name ?? markName({ kind }).toLowerCase()}` : markName({ kind, name })}</Text>
        <Text style={ui.small}>Move the map under the pin</Text>
        {replaces !== null && <Text style={ui.name}>Replaces the one marked {when(replaces, now)}</Text>}
      </View>
      <View style={s.wrap}>
        {error ? <Text style={s.msg}>{error}</Text>
          : !style ? <ActivityIndicator color={c.ink} style={{ flex: 1 }} />
          : (
            <Map ref={map} style={{ flex: 1 }} mapStyle={style as never} logo={false} attribution={false} touchRotate={false} touchPitch={false} compass={false}
              onRegionIsChanging={read} onRegionDidChange={read}>
              <Camera initialViewState={{ center: [opened.lon, opened.lat], zoom: 15 }} />
              <TopoLayer on style={style} />
              <SatelliteLayer style={style} />
              <PlaceLayer />
              {others.map((m) => (
                <Marker key={m.id} id={`other-${m.id}`} lngLat={[m.point.lon, m.point.lat]} anchor="bottom">
                  <MarkTag m={m} now={now} words={false} chosen={false} onPress={() => {}} />
                </Marker>
              ))}
              {you && <Marker id="you" lngLat={[you.point.lon, you.point.lat]}><YouMark marker={marker} turn={you.heading} small /></Marker>}
            </Map>
          )}
        {style && (
          <View pointerEvents="none" style={s.pin}>
            <View style={s.glyph}><MarkGlyph kind={kind} color={c.ink} size={22} /></View>
            <Pin />
          </View>
        )}
        {style && <MapCredit map={style} style={{ top: 8, bottom: undefined }} />}
        {away && <View style={s.away} accessibilityLiveRegion="polite"><Text style={s.awayText}>{away}</Text></View>}
      </View>
      <View style={s.bar}>
        {why && <Warning>{why}</Warning>}
        <NoMap src={src} />
        {past && <Text style={ui.small} accessibilityLiveRegion="polite">{past}</Text>}
        <View style={s.row}>
          <Pressable style={[ui.btn, s.grow]} onPress={onCancel} accessibilityRole="button"><Text style={ui.btnText}>Cancel</Text></Pressable>
          <Pressable style={[ui.btn, s.grow, ui.main]} onPress={save} accessibilityRole="button" accessibilityLabel={`Save. Seen ${clock(seen)}`}>
            <Text style={[ui.btnText, ui.mainText]}>Save</Text>
            <Text style={[ui.small, { color: c.white }]}>{moving ? `Now ${clock(seen)}` : `Seen ${clock(seen)}`}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const sheet = themed((c) => StyleSheet.create({
  top: { paddingHorizontal: 16, paddingBottom: 8, gap: 2 },
  wrap: { flex: 1, overflow: 'hidden', backgroundColor: c.page },
  msg: { flex: 1, color: c.ink, fontFamily: font.regular, fontSize: 17, padding: 16 },
  pin: { position: 'absolute', left: '50%', top: '50%', marginLeft: -17, marginTop: -(41 + 32), alignItems: 'center' },
  glyph: { width: 34, height: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: c.page, borderRadius: 6, marginBottom: 2 },
  away: { position: 'absolute', left: 12, bottom: 12, backgroundColor: c.page, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  awayText: { color: c.ink, fontFamily: font.bold, fontSize: 18, lineHeight: 23 },
  bar: { backgroundColor: c.page, borderTopWidth: 1, borderTopColor: c.rule, padding: 16, gap: 12 },
  row: { flexDirection: 'row', gap: 8 },
  grow: { flex: 1, minHeight: 64, justifyContent: 'center', alignItems: 'center' },
}));
