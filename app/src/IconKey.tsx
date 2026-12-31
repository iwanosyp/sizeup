// "What the icons mean" (D95, U17): every icon Sizeup's maps use, drawn by the same code or the same
// pictures as on the map, so the two can't drift apart. Opened from the last line of the map's layers
// and from Sources and about. It covers the screen; the job, or the drive, carries on under it.
import { type ReactNode } from 'react';
import { Image, type ImageSourcePropType, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Arrow } from './Conditions.tsx';
import { HOTSPOT_IMAGES } from './HotspotLayer.tsx';
import { Tile, WaterGlyph } from './MapIcons.tsx';
import { Pin } from './mapParts.tsx';
import { PLACE_IMAGES } from './PlaceLayer.tsx';
import { ROAD_IMAGES } from './RoadMarksLayer.tsx';
import type { Marker } from './settings.ts';
import { font, themed } from './theme.ts';
import { PageTop, useLook } from './ui.tsx';
import { WarningIcon } from './WarningParts.tsx';
import { STRONG_KMH } from './WindDot.tsx';
import { You } from './You.tsx';

export function IconKey({ marker, onBack }: { marker: Marker; onBack: () => void }) {
  const { mode, c, ui } = useLook();
  const s = sheet(mode);
  const pic = (src: ImageSourcePropType) => <Image source={src} style={s.pic} resizeMode="contain" accessibilityIgnoresInvertColors />;
  const group = (title: string, note: string | null, items: [string, ReactNode][]) => (
    <View key={title} style={ui.section}>
      <View style={{ gap: 2 }}>
        <Text style={ui.h2} accessibilityRole="header">{title}</Text>
        {note && <Text style={ui.small}>{note}</Text>}
      </View>
      <View style={s.items}>
        {items.map(([name, icon]) => (
          <View key={name} style={s.item} accessible accessibilityLabel={name}>
            <View style={s.icon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{icon}</View>
            <Text style={[ui.body, s.name]}>{name}</Text>
          </View>
        ))}
      </View>
    </View>
  );
  const ring = (kind: 'tank' | 'dam') => <View style={s.ring}><WaterGlyph kind={kind} color={c.ink} /></View>;
  const yellow = mode === 'night' ? '#FFD23F' : '#7A5C00';
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={ui.page} testID="icon-key">
      <PageTop title="What the icons mean" onBack={onBack} />
      <View style={s.items}>
        {([['The job', <View key="p" style={{ transform: [{ scale: 0.8 }] }}><Pin /></View>], ['You', <You key="y" marker={marker} turn={0} small />]] as [string, ReactNode][]).map(([name, icon]) => (
          <View key={name} style={s.item} accessible accessibilityLabel={name}>
            <View style={s.icon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{icon}</View>
            <Text style={[ui.body, s.name]}>{name}</Text>
          </View>
        ))}
      </View>
      {group('Water', 'Numbers are the nearest hydrants to the job. Tanks and dams have never been checked.', [
        ['Hydrant', <View key="h" style={s.hydrant} />],
        ['Tank, unverified', ring('tank')],
        ['Dam, unverified', ring('dam')],
      ])}
      {group('Warnings, from VicEmergency', null, [
        ['Emergency Warning', <WarningIcon key="e" level="Emergency Warning" size={30} />],
        ['Watch and Act', <WarningIcon key="w" level="Watch and Act" size={30} />],
        ['Advice', <WarningIcon key="a" level="Advice" size={30} />],
      ])}
      {group('Incidents, from CFA', 'Filled is still going. An outline is under control or contained. A bigger one is large.', [
        ['Fire, going', <Tile key="f" g="fire" />],
        ['Fire, under control', <Tile key="c" g="fire" held />],
        ['Building fire', <Tile key="b" g="building" />],
        ['Vehicle fire', <Tile key="v" g="vehicle" />],
        ['Medical', <Tile key="m" g="medical" />],
        ['Washaway', <Tile key="s" g="washaway" />],
        ['Anything else', <Tile key="o" g="other" />],
      ])}
      {group('Satellite hotspots', 'An estimate: something a satellite saw as hot, which may not be a fire.', [
        ['Under 3 hours old', pic(HOTSPOT_IMAGES[`hotspot-new-${mode}`])],
        ['Older', pic(HOTSPOT_IMAGES[`hotspot-old-${mode}`])],
      ])}
      {group('Roads', null, [
        ['Closed', pic(ROAD_IMAGES['road-closed'])],
        ['Hazard, not closed', pic(ROAD_IMAGES['road-hazard'])],
        ['Ford', pic(ROAD_IMAGES['road-ford'])],
        ['Height limit', pic(ROAD_IMAGES['road-height-key'])],
        ['Load limit', pic(ROAD_IMAGES['road-load-key'])],
        ['Power line', <Svg key="l" width={30} height={30} viewBox="0 0 30 30"><Path d="M1 24 L29 6" stroke={c.quiet} strokeWidth={2} strokeDasharray="9 3 1.5 3" /></Svg>],
      ])}
      {group('Wind', null, [
        ['Wind, km/h', <Dot key="n" edge={c.ink} speed="24" />],
        [`${STRONG_KMH} km/h or more`, <Dot key="s" edge={yellow} speed="40" />],
        ['Wind change due', <Dot key="d" edge={c.ink} speed="24" spot />],
      ])}
      {group('Places', null, [
        ['Emergency services', pic(PLACE_IMAGES['place-emergency'])],
        ['Safer place or fire refuge', pic(PLACE_IMAGES['place-safer'])],
        ['Health or aged care', pic(PLACE_IMAGES['place-health'])],
        ['School or child care', pic(PLACE_IMAGES['place-education'])],
        ['Hall, club, library or church', pic(PLACE_IMAGES['place-community'])],
        ['Council, court or office', pic(PLACE_IMAGES['place-government'])],
        ['Camp', pic(PLACE_IMAGES['place-camp'])],
      ])}
    </ScrollView>
  );
}

/** The wind dot, small. */
function Dot({ edge, speed, spot = false }: { edge: string; speed: string; spot?: boolean }) {
  const { mode } = useLook();
  const s = sheet(mode);
  return (
    <View style={[s.dot, { borderColor: edge }]}>
      <Arrow from={315} size={12} />
      <Text style={s.speed} maxFontSizeMultiplier={1}>{speed}</Text>
      {spot && <View style={s.spot} />}
    </View>
  );
}

const sheet = themed((c) => StyleSheet.create({
  // Two to a row on a phone, so the whole key is about two screens.
  items: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 10 },
  item: { flexBasis: '46%', flexGrow: 1, minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 40, alignItems: 'center', justifyContent: 'center' },
  name: { flex: 1 },
  pic: { width: 30, height: 30 },
  hydrant: { width: 16, height: 16, borderRadius: 8, backgroundColor: c.turquoise, borderWidth: 2, borderColor: c.black },
  ring: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderStyle: 'dashed', borderColor: c.ink, backgroundColor: c.page, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, backgroundColor: c.page, alignItems: 'center', justifyContent: 'center' },
  speed: { color: c.ink, fontFamily: font.bold, fontSize: 12, lineHeight: 14 },
  spot: { position: 'absolute', right: -4, top: -4, width: 12, height: 12, borderRadius: 6, backgroundColor: c.magenta, borderWidth: 2, borderColor: c.page },
}));
