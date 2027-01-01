// Settings (roadmap N6, D21): the area, the truck, the maps and the look. What Sizeup is and
// isn't, where each thing comes from and what leaves the phone are in Sources and about.
import { ALERTS_READY } from './incidentPush.ts';
import { type ReactNode, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SHORT } from './safety.ts';
import { nice } from './job.ts';
import type { Marker, View as ViewKind } from './settings.ts';
import type { Look } from './theme.ts';
import { HAS_SATELLITE, useSatellite } from './Satellite.tsx';
import { checkTruck, KINDS, type Truck, TRUCKS, typical } from './truck.ts';
import { Choices, PageTop, Switch, useLook } from './ui.tsx';
import { markerName, You } from './You.tsx';

const MARKERS: [Marker, string][] = [['arrow', markerName.arrow], ['dot', markerName.dot]];
const VIEWS: [ViewKind, string][] = [['ahead', 'Ahead'], ['overhead', 'Overhead']];
const LOOKS: [Look, string][] = [['night', 'Night'], ['day', 'Day'], ['phone', 'Same as phone']];

type Props = { area: string | null; /** The station's name (D54). */ station?: string | null; onStation?: () => void; /** Missing while a job is open. */ onArea?: () => void; onSources?: () => void; view?: ViewKind; onView?: (v: ViewKind) => void; arrows?: boolean; onArrows?: (on: boolean) => void; topo?: boolean; onTopo?: (on: boolean) => void; crashReports?: boolean; onCrashReports?: (on: boolean) => void; incidentAlerts?: boolean; onIncidentAlerts?: (on: boolean) => void; look: Look; onLook: (l: Look) => void; marker: Marker; onMarker: (m: Marker) => void; truck?: Truck | null; onTruck?: (t: Truck | null) => void; onBack: () => void };

export function SettingsScreen({ area, station = null, onStation = () => {}, onArea, onSources = () => {}, view = 'ahead', onView = () => {}, arrows = true, onArrows = () => {}, topo = false, onTopo = () => {}, crashReports = true, onCrashReports = () => {}, incidentAlerts = false, onIncidentAlerts = () => {}, look, onLook, marker, onMarker, truck = null, onTruck = () => {}, onBack }: Props) {
  const { ui } = useLook();
  const satellite = useSatellite();
  const row = (name: string, value: string, says: string, onPress?: () => void) => (onPress ? (
    <Pressable style={s.row} onPress={onPress} accessibilityRole="button" accessibilityLabel={says}>
      <Text style={ui.name}>{name}</Text>
      <Text style={[ui.detail, s.value]} numberOfLines={2}>{value} ›</Text>
    </Pressable>
  ) : (
    <View style={s.row}>
      <Text style={ui.name}>{name}</Text>
      <Text style={[ui.detail, s.value]} selectable>{value}</Text>
    </View>
  ));
  const choice = (name: string, children: ReactNode) => <View style={{ gap: 6 }}><Text style={ui.name}>{name}</Text>{children}</View>;
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={[ui.page, { gap: 16 }]} keyboardShouldPersistTaps="handled">
      <PageTop title="Settings" onBack={onBack} />
      <View style={{ gap: 10 }}>
        <Text style={ui.h2} accessibilityRole="header">Your truck and brigade</Text>
        <TruckSetting truck={truck} onTruck={onTruck} />
        <View>
          {row('Your station', station ?? 'Not set', `Your station: ${station ?? 'not set'}. Change`, onStation)}
          {row('Your area', area ? nice(area) : 'Not set', `Your area: ${area ? nice(area) : 'not set'}. Change`, onArea)}
          {!onArea && <Text style={ui.small}>Change your area once this job is finished.</Text>}
          {ALERTS_READY && <Switch name="Incident alerts" on={incidentAlerts} onChange={onIncidentAlerts} note="Alerts for new CFA incidents in your area. Tapping opens directions straight away. From CFA and VicEmergency. Not an official warning service." />}
        </View>
      </View>
      <View style={ui.section}>
        <Text style={ui.h2} accessibilityRole="header">Map and directions</Text>
        {choice('Look', <Choices of={LOOKS} value={look} onPick={onLook} />)}
        {choice('Directions map', <Choices of={VIEWS} value={view} onPick={onView} />)}
        {choice('You on the map', <Choices of={MARKERS} value={marker} onPick={onMarker} pic={(m) => <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><You marker={m} turn={0} small /></View>} />)}
        <View>
          <Switch name="Wind arrows" on={arrows} onChange={onArrows} note="The forecast for the area, not the wind at the fire." />
          <Switch name="Contours and tracks" on={topo} onChange={onTopo} note="A track on the map may be shut, or too narrow for a truck." />
          {HAS_SATELLITE && <Switch name="Satellite" on={satellite.on} onChange={satellite.set} note="An aerial photo, which may be out of date. While it's on, Sizeup's server can see roughly where the map is looking. Close up, it needs signal." />}
        </View>
      </View>
      <View style={ui.section}>
        <Text style={ui.h2} accessibilityRole="header">Privacy and about</Text>
        <Switch name="Crash reports" on={crashReports} onChange={onCrashReports} note="If Sizeup closes by itself, it tells us what went wrong. Never a job, an address or where you are." />
        {row('Sources and about', '', 'Sources and about', onSources)}
        <Text style={ui.small} selectable>{SHORT}</Text>
      </View>
    </ScrollView>
  );
}

/** The truck (D18): bridges too light and structures too low for it are kept off by themselves. */
function TruckSetting({ truck, onTruck }: { truck: Truck | null; onTruck: (t: Truck | null) => void }) {
  const { c, ui } = useLook();
  const [t, setT] = useState(truck ? String(truck.tonnes) : ''), [m, setM] = useState(truck ? String(truck.metres) : '');
  useEffect(() => { setT(truck ? String(truck.tonnes) : ''); setM(truck ? String(truck.metres) : ''); }, [truck]);
  const save = () => { if (truck) onTruck(checkTruck({ ...truck, tonnes: Number(t.replace(',', '.')), metres: Number(m.replace(',', '.')) })); };
  const [sizes, setSizes] = useState(false);
  const usual = !!truck && truck.tonnes === TRUCKS[truck.kind].tonnes && truck.metres === TRUCKS[truck.kind].metres;
  return (
    <View style={{ gap: 6 }}>
      <Text style={ui.name}>Your truck</Text>
      <Choices of={KINDS.map((k) => [k, TRUCKS[k].name.split(' ')[0], TRUCKS[k].name] as const)} value={truck?.kind ?? null} onPick={(k) => onTruck(typical(k))} clear={() => onTruck(null)} />
      {truck ? (
        <Pressable style={ui.link} onPress={() => setSizes(!sizes)} accessibilityRole="button" accessibilityState={{ expanded: sizes }}
          accessibilityLabel={`${TRUCKS[truck.kind].name}, ${usual ? 'typical size' : `${truck.tonnes} tonnes, ${truck.metres} metres`}. Check it`}>
          <Text style={ui.detail}>{TRUCKS[truck.kind].name}, {usual ? 'typical size' : `${truck.tonnes} t, ${truck.metres} m`}. <Text style={ui.linkText}>Check it</Text> ›</Text>
        </Pressable>
      ) : <Text style={ui.small}>With no truck set, Sizeup warns you of every load and height limit on the way, but doesn't avoid any.</Text>}
      {truck && sizes && (
        <>
          <View style={s.sizes}>
            <View style={s.size}>
              <Text style={ui.name} selectable>Weight, t</Text>
              <TextInput style={ui.input} value={t} onChangeText={setT} onBlur={save} onSubmitEditing={save} keyboardType="decimal-pad" accessibilityLabel="Truck weight in tonnes" placeholderTextColor={c.quiet} />
            </View>
            <View style={s.size}>
              <Text style={ui.name} selectable>Height, m</Text>
              <TextInput style={ui.input} value={m} onChangeText={setM} onBlur={save} onSubmitEditing={save} keyboardType="decimal-pad" accessibilityLabel="Truck height in metres" placeholderTextColor={c.quiet} />
            </View>
          </View>
          <Text style={ui.small} selectable>Check these against the compliance plate. Directions avoid bridges and roads with a load limit under this weight. They also avoid anything with less than 0.2 m to spare above this height. Closures and everything else only show as warnings.</Text>
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
  value: { flexShrink: 1, textAlign: 'right' },
  sizes: { flexDirection: 'row', gap: 12 },
  size: { flex: 1, gap: 4 },
});
