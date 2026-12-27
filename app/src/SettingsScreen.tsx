// Settings (roadmap N6, D21): the area, the truck, the maps and the look. What Sizeup is and
// isn't, where each thing comes from and what leaves the phone are in Sources and about.
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { NOT_WARNINGS, UNOFFICIAL } from './safety.ts';
import { nice } from './job.ts';
import type { Marker, View as ViewKind } from './settings.ts';
import type { Look } from './theme.ts';
import { checkTruck, KINDS, type Truck, TRUCKS, typical } from './truck.ts';
import { Tick, useLook } from './ui.tsx';
import { markerName, You } from './You.tsx';

const MARKERS: Marker[] = ['arrow', 'dot'];
const VIEWS: [ViewKind, string][] = [['ahead', 'Ahead'], ['overhead', 'Overhead']];
const LOOKS: [Look, string][] = [['night', 'Night'], ['day', 'Day'], ['phone', 'Same as this phone']];

type Props = { area: string | null; /** The station's name (D54). */ station?: string | null; onStation?: () => void; /** Missing while a job is open. */ onArea?: () => void; onSources?: () => void; view?: ViewKind; onView?: (v: ViewKind) => void; arrows?: boolean; onArrows?: (on: boolean) => void; topo?: boolean; onTopo?: (on: boolean) => void; look: Look; onLook: (l: Look) => void; marker: Marker; onMarker: (m: Marker) => void; truck?: Truck | null; onTruck?: (t: Truck | null) => void; onBack: () => void };

export function SettingsScreen({ area, station = null, onStation = () => {}, onArea, onSources = () => {}, view = 'ahead', onView = () => {}, arrows = true, onArrows = () => {}, topo = false, onTopo = () => {}, look, onLook, marker, onMarker, truck = null, onTruck = () => {}, onBack }: Props) {
  const { ui } = useLook();
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={ui.page}>
      <Pressable onPress={onBack} accessibilityRole="button" style={ui.link}><Text style={ui.linkText}>Back</Text></Pressable>
      <Text style={ui.h1} accessibilityRole="header">Settings</Text>

      <View style={ui.section}>
        <Text style={ui.h2}>Your area</Text>
        {onArea ? (
          <Pressable style={[ui.btn, s.choice]} onPress={onArea} accessibilityRole="button" accessibilityLabel={`Your area: ${area ? nice(area) : 'not set'}. Change`}>
            <Text style={ui.btnText}>{area ? nice(area) : 'Not set'}</Text>
          </Pressable>
        ) : <Text style={ui.name}>{area ? nice(area) : 'Not set'}</Text>}
        <Text style={ui.small}>Addresses nearest your area are listed first. Kept on this phone.{onArea ? '' : ' Change it once this job is finished.'}</Text>
      </View>

      <View style={ui.section}>
        <Text style={ui.h2}>Your station</Text>
        <Pressable style={[ui.btn, s.choice]} onPress={onStation} accessibilityRole="button" accessibilityLabel={`Your station: ${station ?? 'not set'}. Change`}>
          <Text style={ui.btnText}>{station ?? 'Not set'}</Text>
        </Pressable>
        <Text style={ui.small}>When the phone gives no position, the job map shows the way from here. Kept on this phone.</Text>
      </View>

      <View style={ui.section}>
        <Text style={ui.h2}>Ways to get a job in</Text>
        <Text style={ui.body}>Type part of the address and tap it in the list. Or copy the job from a message and tap Paste, share text or a map link to Sizeup from another app, or open a geo: map link with Sizeup. Later: pick Sizeup in SAS's navigation setting, if EMV adds "Other app".</Text>
        <Text style={ui.small}>Directions start by themselves only when the job comes with exact coordinates in Victoria, or you tap an exact address in the list. Anything else shows the job map first, so you can check the point.</Text>
      </View>

      <TruckSetting truck={truck} onTruck={onTruck} />

      <View style={ui.section}>
        <Text style={ui.h2}>You on the map</Text>
        {MARKERS.map((m) => (
          <Pressable key={m} style={[ui.btn, s.choice, s.marker, marker === m && ui.on]} onPress={() => onMarker(m)}
            accessibilityRole="radio" accessibilityLabel={markerName[m]} accessibilityState={{ checked: marker === m }}>
            <View style={s.picture} pointerEvents="none"><You marker={m} turn={0} /></View>
            {marker === m && <Tick />}
            <Text style={[ui.btnText, marker === m && ui.onText]}>{markerName[m]}</Text>
          </Pressable>
        ))}
        <Text style={ui.small}>The arrow turns the way you are going. Until you have moved, a dot shows.</Text>
      </View>

      <View style={ui.section}>
        <Text style={ui.h2}>The directions map</Text>
        {VIEWS.map(([v, name]) => (
          <Pressable key={v} style={[ui.btn, s.choice, view === v && ui.on]} onPress={() => onView(v)}
            accessibilityRole="radio" accessibilityLabel={name} accessibilityState={{ checked: view === v }}>
            {view === v && <Tick />}
            <Text style={[ui.btnText, view === v && ui.onText]}>{name}</Text>
          </Pressable>
        ))}
        <Text style={ui.small}>Ahead is tilted and turns with you. Overhead is flat with north up. The button on the directions map swaps them too.</Text>
      </View>

      <View style={ui.section}>
        <Text style={ui.h2}>Wind on the map</Text>
        <Pressable style={[ui.btn, s.choice, arrows && ui.on]} onPress={() => onArrows(!arrows)}
          accessibilityRole="switch" accessibilityLabel="Wind arrows" accessibilityState={{ checked: arrows }}>
          {arrows && <Tick />}
          <Text style={[ui.btnText, arrows && ui.onText]}>Wind arrows</Text>
        </Pressable>
        <Text style={ui.small}>The wind box always shows. The arrows show the forecast for the area, not the wind at the fire. Tapping the wind box on a map turns them on and off too.</Text>
      </View>

      <View style={ui.section}>
        <Text style={ui.h2}>Topo on the map</Text>
        <Pressable style={[ui.btn, s.choice, topo && ui.on]} onPress={() => onTopo(!topo)}
          accessibilityRole="switch" accessibilityLabel="Topo" accessibilityState={{ checked: topo }}>
          {topo && <Tick />}
          <Text style={[ui.btnText, topo && ui.onText]}>Topo</Text>
        </Pressable>
        <Text style={ui.small}>Contours, with the height on every 50 m line. Dashes are 4WD and unsealed tracks, dots are trails not for vehicles. A track on the map may be shut, or too narrow for a truck.</Text>
      </View>

      <View style={ui.section}>
        <Text style={ui.h2}>Night or day</Text>
        {LOOKS.map(([l, name]) => (
          <Pressable key={l} style={[ui.btn, s.choice, look === l && ui.on]} onPress={() => onLook(l)}
            accessibilityRole="radio" accessibilityLabel={name} accessibilityState={{ checked: look === l }}>
            {look === l && <Tick />}
            <Text style={[ui.btnText, look === l && ui.onText]}>{name}</Text>
          </Pressable>
        ))}
        <Text style={ui.small}>Night is light text on black. Day is black text on a light background, with a light map, for bright sun. Same as this phone follows the phone's own dark theme setting.</Text>
      </View>

      <View style={ui.section}>
        <Text style={ui.small}>{UNOFFICIAL} {NOT_WARNINGS}</Text>
        <Pressable style={ui.btn} onPress={onSources} accessibilityRole="button" accessibilityLabel="Sources and about">
          <Text style={ui.btnText}>Sources and about</Text>
        </Pressable>
        <Text style={ui.small}>Where each thing comes from, what leaves this phone, and the version.</Text>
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
  const pick = (k: Truck['kind'] | null) => (
    <Pressable key={k ?? 'none'} style={[ui.btn, s.choice, (truck?.kind ?? null) === k && ui.on]} onPress={() => onTruck(k ? typical(k) : null)}
      accessibilityRole="radio" accessibilityLabel={k ? TRUCKS[k].name : 'Not set'} accessibilityState={{ checked: (truck?.kind ?? null) === k }}>
      {(truck?.kind ?? null) === k && <Tick />}
      <Text style={[ui.btnText, (truck?.kind ?? null) === k && ui.onText]}>{k ? TRUCKS[k].name : 'Not set'}</Text>
    </Pressable>
  );
  return (
    <View style={ui.section}>
      <Text style={ui.h2}>Your truck</Text>
      {pick(null)}
      {KINDS.map(pick)}
      {truck && (
        <View style={s.sizes}>
          <View style={s.size}>
            <Text style={ui.name}>Weight, t</Text>
            <TextInput style={ui.input} value={t} onChangeText={setT} onBlur={save} onSubmitEditing={save} keyboardType="decimal-pad" accessibilityLabel="Truck weight in tonnes" placeholderTextColor={c.quiet} />
          </View>
          <View style={s.size}>
            <Text style={ui.name}>Height, m</Text>
            <TextInput style={ui.input} value={m} onChangeText={setM} onBlur={save} onSubmitEditing={save} keyboardType="decimal-pad" accessibilityLabel="Truck height in metres" placeholderTextColor={c.quiet} />
          </View>
        </View>
      )}
      <Text style={ui.small}>{truck
        ? 'Typical figures. Check them against the compliance plate. Directions keep off bridges with a load limit under this weight, and structures less than 0.2 m above this height. Closures and everything else are only flagged. Kept on this phone.'
        : 'With no truck set, every load and height limit on the way is flagged, and none is kept off by itself.'}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  choice: { justifyContent: 'flex-start' },
  sizes: { flexDirection: 'row', gap: 12 },
  size: { flex: 1, gap: 4 },
  marker: { minHeight: 104 },
  picture: { width: 88, alignItems: 'center' },
  item: { gap: 2 },
});
