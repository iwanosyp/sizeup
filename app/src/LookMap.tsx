// The map from the menu (F46, `docs/mockups/f46-map.html` (not in the public copy)): everything on it, nothing started.
// The deployment map with Mark taken off: wind, CFA incidents, hotspots, closures, limits and
// fords, water, and an open deployment's marks, read only. A tapped spot offers a job there or
// directions to it. Nothing new leaves the phone: the forecast is asked for the map's area
// rounded to about 10 km, as on a deployment (D30); the rest are whole-state files.
import { useSatelliteItem } from './Satellite.tsx';
import { useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { DeploymentMap } from './DeploymentMap.tsx';
import { markName, type Mark } from './deployment.ts';
import { useHotspots } from './hotspotsStore.ts';
import { useWarnings } from './warningsStore.ts';
import { useDangerChip } from './FireDangerLine.tsx';
import { WarningsList } from './WarningsList.tsx';
import { burnLine } from './fireDanger.ts';
import { inside, isWarning, rank } from './warnings.ts';
import { useIncidents } from './incidentsStore.ts';
import type { Point } from './location.ts';
import { type StackItem, warningsItem } from './MapStack.tsx';
import { aboutWater } from './mapNotes.ts';
import { useDeploymentMarks, useMarkedWater } from './markedWaterStore.ts';
import type { Marker } from './settings.ts';
import { themed } from './theme.ts';
import { clock } from './time.ts';
import { SPOT_NAME, spotFrom, SpotStrip } from './SpotStrip.tsx';
import type { Truck } from './truck.ts';
import { Back, useLook } from './ui.tsx';
import { useHere } from './useHere.ts';
import { bearing, dist, kindLabel, metresBetween, verifiedText, type WaterPoint } from './water.ts';
import { useWaterFrom } from './waterFrom.ts';
import { compass } from './weather.ts';
import { useForecast } from './weatherStore.ts';

const VICTORIA: Point = { lat: -37.0, lon: 144.5 };

type Props = {
  now: number;
  /** The member's area, where the map opens with no position. */
  area: Point | null;
  marker: Marker;
  arrows: boolean; onArrows: (on: boolean) => void;
  hazards: boolean; onHazards: (on: boolean) => void;
  limits: boolean; onLimits: (on: boolean) => void;
  /** The Warnings switch (D109). */
  warned?: boolean; onWarned?: (on: boolean) => void;
  truck: Truck | null;
  onBack: () => void;
  onDirections: (p: Point, name: string) => void;
};

const fromYou = (you: Point | null, p: Point) => spotFrom(you, 'you', p);

export function LookMap({ now, area, marker, arrows, onArrows, hazards, onHazards, limits, onLimits, warned = true, onWarned = () => {}, truck, onBack, onDirections }: Props) {
  const { mode, ui } = useLook();
  const s = sheet(mode);
  const here = useHere(true);
  const you = here.you?.point ?? null;
  const home = you ?? area ?? VICTORIA;
  const opensOn = you ? 'you' : 'elsewhere';
  const wind = useForecast(you ?? area ?? null);
  const incidents = useIncidents(true);
  const hot = useHotspots(true).feed;
  const warnings = useWarnings(true);
  const [list, setList] = useState(false);
  const windNow = useMemo(() => ({ f: wind.forecast, now }), [wind.forecast, now]);
  const danger = useDangerChip(warnings.feed, you ?? area, now);
  const marks = useDeploymentMarks(), water = useMarkedWater();

  const [spot, setSpot] = useState<Point | null>(null);
  const [chosen, setChosen] = useState<Mark | null>(null);
  const [picked, setPicked] = useState<WaterPoint | null>(null);
  const from = useWaterFrom(picked && picked.kind !== 'hydrant' ? picked : null);
  const clear = () => { setSpot(null); setChosen(null); setPicked(null); };

  useEffect(() => {
    const h = BackHandler.addEventListener('hardwareBackPress', () => { if (list) setList(false); else if (spot || chosen || picked) clear(); else onBack(); return true; });
    return () => h.remove();
  }, [spot, chosen, picked, onBack, list]);

  const satellite = useSatelliteItem();
  const stack: StackItem[] = [
    { key: 'hazards', label: 'Road hazards', icon: 'hazards', on: hazards, onPress: () => onHazards(!hazards) },
    { key: 'limits', label: 'Height and load limits, fords', icon: 'limits', on: limits, onPress: () => onLimits(!limits) },
    warningsItem(warned, onWarned),
    { key: 'wind', label: 'Wind arrows', icon: 'wind', on: arrows, onPress: () => onArrows(!arrows) },
    ...satellite,
  ];

  const sheetFor = (title: string, lines: string[], p: Point, name: string) => (
    <View style={s.strip} accessibilityLiveRegion="polite" testID="look-strip">
      <View style={s.row}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={ui.name}>{title}</Text>
          {lines.map((l) => <Text key={l} style={ui.small} selectable>{l}</Text>)}
        </View>
        <Pressable style={s.close} onPress={clear} accessibilityRole="button" accessibilityLabel="Close"><Text style={ui.btnText}>Close</Text></Pressable>
      </View>
      <View style={s.row}>
        <Pressable style={[ui.btn, ui.main, s.grow]} onPress={() => { clear(); onDirections(p, name); }} accessibilityRole="button" accessibilityLabel={`Directions to ${name}`}><Text style={[ui.btnText, ui.mainText]}>Directions</Text></Pressable>
      </View>
    </View>
  );

  const waterTitle = picked ? (picked.kind === 'hydrant' ? 'Hydrant' : `Unverified ${kindLabel[picked.kind].toLowerCase()}`) : '';
  const waterLines = picked ? [
    ...(fromYou(you, picked) ? [fromYou(you, picked)!] : []),
    ...(picked.kind === 'hydrant' ? [`${verifiedText(picked.verified) ?? 'Listed by the water corporation'}. Vicmap Hydro.`] : [aboutWater(picked, from).what, aboutWater(picked, from).source]),
  ] : [];

  if (list) return <WarningsList from={you ?? area} fromName={you ? 'you' : 'your area'} warnings={warnings} incidents={incidents} now={now} onBack={() => setList(false)} back="Back to the map" />;

  return (
    <View style={{ flex: 1 }}>
      <View style={s.top}>
        <Back onPress={onBack} />
        <View style={{ flex: 1 }}>
          <Text style={ui.h2} accessibilityRole="header">Map</Text>
          {!you && <Text style={ui.small}>{area ? 'Your area: your position is not known yet.' : 'Your position is not known yet.'}</Text>}
        </View>
        {danger.chip}
        <Pressable style={ui.btn} onPress={() => setList(true)} accessibilityRole="button" accessibilityLabel="List of warnings and incidents"><Text style={ui.btnText}>List</Text></Pressable>
      </View>
      {danger.line && <View style={{ paddingHorizontal: 16, paddingBottom: 6 }}>{danger.line}</View>}
      <DeploymentMap warned={warned} opensOn={opensOn} home={home} you={here.you} staging={null} hazards={hazards} limits={limits} truck={truck} marker={marker}
        wind={windNow} busy={wind.busy} arrows={arrows} onDirections={(p, name) => onDirections(p, name)} hotspots={hot} incidents={incidents.feed} warnings={warnings.feed} stack={stack} shown
        marks={marks} dropped={spot} chosen={chosen?.id ?? null} onMark={(id) => { setSpot(null); setPicked(null); setChosen(id ? marks.find((m) => m.id === id) ?? null : null); }} now={now}
        water={water} pickedWater={picked} onWater={(w) => { setSpot(null); setChosen(null); setPicked(w); }}
        onTap={(p) => { setChosen(null); setPicked(null); setSpot(spot ? null : p); }}
        onHold={(p) => { setChosen(null); setPicked(null); setSpot(p); }}>
      </DeploymentMap>
      <View style={s.bar}>
        {spot ? <SpotStrip at={spot} from={you} fromName="you" warnings={warnings.feed} now={now} onClose={clear} onDirections={() => { clear(); onDirections(spot, SPOT_NAME); }} />
          : chosen ? sheetFor(markName(chosen), [`Marked ${clock(chosen.at)}, on the deployment.`, ...(chosen.note ? [chosen.note] : []), ...(fromYou(you, chosen.point) ? [fromYou(you, chosen.point)!] : [])], chosen.point, markName(chosen))
          : picked ? sheetFor(waterTitle, waterLines, { lat: picked.lat, lon: picked.lon }, `the ${waterTitle.toLowerCase()}`)
          : <Text style={ui.small}>Tap a spot for directions there.</Text>}
      </View>
    </View>
  );
}

const sheet = themed((c) => StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 8 },
  bar: { backgroundColor: c.page, borderTopWidth: 1, borderTopColor: c.rule, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, gap: 10 },
  strip: { gap: 10 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  grow: { flex: 1, minHeight: 60, justifyContent: 'center' },
  close: { minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center' },
}));
