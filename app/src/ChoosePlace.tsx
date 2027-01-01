// Choosing the station, in Settings, or where to start from when the phone gives no position
// (D54): an address in the list, coordinates, or a spot on the map. The station's pin is always
// looked at before it is kept, and so is any start that is not an exact address.
import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { placeNote, useRows } from './AddressScreen.tsx';
import { SHOWN } from './addressSearch.ts';
import { nice } from './job.ts';
import { findLocation, formatPoint, type Point } from './location.ts';
import { PlacePoint } from './PlacePoint.tsx';
import { thing } from './tablet.ts';
import { Back, useLook, Warning } from './ui.tsx';
import { findPlaces, nearestPlaces, placeAt, placeSource } from './places.ts';
import { places } from './placeRows.ts';
import { metresBetween } from './nav/route.ts';

/** Moved further than this from what was found, the pin is no longer that address. */
const SAME_M = 150;

export type Chosen = { name: string; point: Point };
type Props = {
  kind: 'station' | 'start'; area: string | null; /** Where the map opens. */ near: Point | null;
  /** The station is set: Clear is offered. */ onClear?: () => void;
  /** For a start: the member's station, one tap away (D113). */ station?: Chosen | null;
  onPick: (c: Chosen, isStation?: boolean) => void; onCancel: () => void;
  /** In setup (F4): the step it is, and leaving it for later. */ step?: string; onLater?: () => void;
};

export function ChoosePlace({ kind, area, near, station: own = null, onClear, onPick, onCancel, step, onLater }: Props) {
  const { ui, c } = useLook();
  const [typed, setTyped] = useState('');
  const [pin, setPin] = useState<{ name: string | null; point: Point | null } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const text = typed.trim(), direct = text ? findLocation(text) : null;
  const point = direct?.kind === 'point' ? direct.point : null;
  const found = useRows(point ? '' : text, area, null);
  const rows = text && !point ? found?.rows ?? [] : [];
  const station = kind === 'station';
  // Your station (F7): the fire stations that fit what is typed, or the nearest ones to start with.
  const stations = !station || point ? [] : text ? findPlaces(places(), text, near, 6, ['fire']) : near ? nearestPlaces(places(), near, ['fire'], 6) : [];
  /** A point picked on the map is called after the fire station there, if there is one (V7). */
  const nameAt = (p: Point) => (station ? placeAt(places(), p, ['fire'])?.name : null) ?? formatPoint(p);

  if (pin) {
    return (
      <PlacePoint layers={!station} point={pin.point} start={near} what={station ? 'your station' : 'where you are starting from'} onCancel={() => setPin(null)}
        onDone={(p) => onPick({ point: p, name: pin.name && pin.point && metresBetween(pin.point, p) <= SAME_M ? pin.name : nameAt(p) })} />
    );
  }
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={ui.page} keyboardShouldPersistTaps="handled">
      <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Back onPress={onCancel} />
        {/* Beside Back, so the keyboard never covers it. */}
        {onLater && <Pressable onPress={onLater} accessibilityRole="button" style={ui.link} testID="setup-later"><Text style={ui.linkText}>Not now</Text></Pressable>}
      </View>
      {step && <Text style={ui.small}>{step}</Text>}
      <Text style={ui.h1} accessibilityRole="header">{station ? 'Your station' : 'Where are you starting from?'}</Text>
      </View>
      <Text style={ui.body}>{station
        ? `${step ? 'It sets your area, so addresses near it come first. ' : ''}When the ${thing()} gives no position, you can choose to start from here. Kept on this ${thing()} only.`
        : `For this job only. Directions take over when the ${thing()} knows where it is.`}</Text>
      <TextInput style={ui.input} value={typed} onChangeText={(t) => { setTyped(t); setProblem(null); }} autoFocus placeholder={station ? "Drysdale, or 12 High St" : "12 High St"} placeholderTextColor={c.quiet}
        accessibilityLabel={station ? 'Your station. Station name or address' : 'Start. Address, street or corner'} autoCorrect={false} autoComplete="off" autoCapitalize="words" />
      {own && !text && (
        <Pressable style={ui.btn} onPress={() => onPick(own, true)} accessibilityRole="button" testID="start-station"><Text style={ui.btnText}>Your station: {own.name}</Text></Pressable>
      )}
      {point && (
        <Pressable style={ui.btn} onPress={() => (station ? setPin({ name: null, point }) : onPick({ name: formatPoint(point), point }))} accessibilityRole="button">
          <Text style={ui.btnText}>{formatPoint(point)}</Text>
        </Pressable>
      )}
      {stations.length > 0 && <Text style={ui.h2} accessibilityRole="header">{text ? 'Fire stations' : 'Fire stations near your area'}</Text>}
      {stations.map((f) => (
        <Pressable key={`${f.point.lat},${f.point.lon}`} style={{ minHeight: 60, justifyContent: 'center' }} accessibilityRole="button" accessibilityLabel={f.name}
          onPress={() => setPin({ name: f.name, point: f.point })}>
          <Text style={ui.name}>{f.name}</Text>
          <Text style={ui.small}>{placeSource(f)}</Text>
        </Pressable>
      ))}
      {stations.length > 0 && rows.length > 0 && <Text style={ui.h2} accessibilityRole="header">Addresses</Text>}
      {rows.filter((r) => !station || r.kind !== 'named').slice(0, SHOWN).map((r) => {
        const w = placeNote(r), street = nice(r.street), suburb = nice(r.suburb), name = [street, suburb].filter(Boolean).join(', ');
        return (
          <Pressable key={r.key} style={{ minHeight: 60, justifyContent: 'center' }} accessibilityRole="button" accessibilityLabel={[street, w, suburb].filter(Boolean).join(', ')}
            onPress={() => { r.match().then((m) => {
              if (!m.point) { setProblem(`That place has no point on this ${thing()}. Pick it on the map.`); return; }
              const p = { lat: m.point.lat, lon: m.point.lon };
              if (!station && r.kind === 'address') onPick({ name, point: p }); else setPin({ name, point: p });
            }, () => setProblem("Couldn't open that address. Pick it on the map.")); }}>
            <Text style={ui.name}>{street}{w ? `, ${w}` : ''}</Text>
            {!!suburb && <Text style={ui.small}>{suburb}</Text>}
          </Pressable>
        );
      })}
      {(problem ?? found?.problem) && <Warning>{problem ?? found!.problem}</Warning>}
      {!!text && !point && found?.text === text && !found.problem && !rows.length && !stations.length && <Text style={ui.name}>Not in the maps on this {thing()}.</Text>}
      <Pressable style={ui.btn} onPress={() => setPin({ name: null, point: null })} accessibilityRole="button"><Text style={ui.btnText}>Pick on the map</Text></Pressable>
      {onClear && <Pressable style={ui.btn} onPress={onClear} accessibilityRole="button"><Text style={ui.btnText}>Clear your station</Text></Pressable>}
    </ScrollView>
  );
}
