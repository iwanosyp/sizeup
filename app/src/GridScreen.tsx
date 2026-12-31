// A grid reference on the map (N17 step 5, docs/mockups/strike-team.html, "Check it"): a square,
// not a pin, because that is all six or eight digits can say. The crew checks it, then chooses
// Directions or Mark. Nothing starts by itself.
import { PlaceLayer } from './PlaceLayer.tsx';
import { Camera, GeoJSONSource, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import { NoMap } from './GetDistrict.tsx';
import { useRef } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { type Fit, type From, listFits, within } from './grid.ts';
import { MapCredit, Pin, useMapStyle, noMap } from './mapParts.tsx';
import type { Marker as MarkerKind } from './settings.ts';
import { font, themed } from './theme.ts';
import { SatelliteLayer } from './Satellite.tsx';
import { TopoLayer } from './TopoLayer.tsx';
import { Back, useLook, Warning } from './ui.tsx';
import { useHere } from './useHere.ts';
import { You as YouMark } from './You.tsx';

type Props = {
  /** The reference as read, such as "456 128". */
  text: string;
  fit: Fit;
  /** The nearest locality, if a pack on the phone has one near. */
  near: string | null;
  /** What it was measured from when found; the truck as it moves, once there is a fix. */
  from: From;
  marker: MarkerKind;
  onBack: () => void;
  onMark: () => void;
  onDirections: () => void;
};

export function GridScreen({ text, fit, near, from, marker, onBack, onMark, onDirections }: Props) {
  const look = useLook();
  const mode = useRef(look.mode).current;
  const { c, ui } = look;
  const s = sheet(look.mode);
  const { style, error, src } = useMapStyle(fit.middle, mode, true);
  const square = fit.corners && { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...fit.corners, fit.corners[0]].map((p) => [p.lon, p.lat])] } };
  const { you } = useHere(true);
  const words = listFits([fit], you ? { point: you.point, name: 'the truck' } : from).list[0].words;
  const where = [words, within(fit)].filter(Boolean).join(', ');

  return (
    <View style={{ flex: 1 }}>
      <View style={s.top}>
        <Back onPress={onBack} />
        <Text style={ui.h2} accessibilityRole="header">{text}</Text>
        <Text style={ui.small}>{fit.size ? 'Grid reference, somewhere in this square' : 'Grid reference, this point'} (zone {fit.zone})</Text>
      </View>
      <View style={s.wrap}>
        {error ? <Text style={s.msg}>{error}</Text>
          : !style ? <ActivityIndicator color={c.ink} style={{ flex: 1 }} />
          : (
            <Map style={{ flex: 1 }} mapStyle={style as never} logo={false} attribution={false} touchRotate={false} touchPitch={false} compass={false} testID="grid-map">
              <Camera initialViewState={{ center: [fit.middle.lon, fit.middle.lat], zoom: fit.size === 10 ? 17 : 15 }} />
              <TopoLayer on style={style} />
              <SatelliteLayer style={style} />
              <PlaceLayer />
              {square ? (
                <GeoJSONSource id="grid-square" data={square as never}>
                  <Layer type="line" id="grid-square-halo" paint={{ 'line-color': c.black, 'line-width': 7 }} />
                  <Layer type="line" id="grid-square-line" paint={{ 'line-color': c.white, 'line-width': 3 }} />
                </GeoJSONSource>
              ) : <Marker id="grid-point" lngLat={[fit.middle.lon, fit.middle.lat]} anchor="bottom"><Pin /></Marker>}
              {you && <Marker id="you" lngLat={[you.point.lon, you.point.lat]}><YouMark marker={marker} turn={you.heading} small /></Marker>}
            </Map>
          )}
        {style && <MapCredit map={style} style={{ top: 8, bottom: undefined }} />}
      </View>
      <View style={s.bar}>
        {!!where && <Text style={ui.name} testID="grid-where">{where}</Text>}
        {near && <Text style={ui.body}>Near {near}</Text>}
        <NoMap src={src} />
        <View style={s.row}>
          <Pressable style={[ui.btn, s.grow]} onPress={onMark} accessibilityRole="button" accessibilityLabel={`Mark something ${fit.size ? 'in this square' : 'here'}`}><Text style={ui.btnText}>Mark</Text></Pressable>
          <Pressable style={[ui.btn, ui.main, s.grow]} onPress={onDirections} accessibilityRole="button"
            accessibilityLabel={`Directions to ${fit.size ? 'the middle of the square' : 'this point'}`}>
            <Text style={[ui.btnText, ui.mainText]}>Directions</Text>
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
  bar: { backgroundColor: c.page, borderTopWidth: 1, borderTopColor: c.rule, padding: 16, gap: 8 },
  row: { flexDirection: 'row', gap: 8, marginTop: 4 },
  grow: { flex: 1, minHeight: 64, justifyContent: 'center', alignItems: 'center' },
}));
