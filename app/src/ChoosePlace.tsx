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
import { useLook, Warning } from './ui.tsx';
import { metresBetween } from './nav/route.ts';

/** Moved further than this from what was found, the pin is no longer that address. */
const SAME_M = 150;

export type Chosen = { name: string; point: Point };
type Props = {
  kind: 'station' | 'start'; area: string | null; /** Where the map opens. */ near: Point | null;
  /** The station is set: Clear is offered. */ onClear?: () => void;
  onPick: (c: Chosen) => void; onCancel: () => void;
};

export function ChoosePlace({ kind, area, near, onClear, onPick, onCancel }: Props) {
  const { ui, c } = useLook();
  const [typed, setTyped] = useState('');
  const [pin, setPin] = useState<{ name: string | null; point: Point | null } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const text = typed.trim(), direct = text ? findLocation(text) : null;
  const point = direct?.kind === 'point' ? direct.point : null;
  const found = useRows(point ? '' : text, area, null);
  const rows = text && !point ? found?.rows ?? [] : [];
  const station = kind === 'station';

  if (pin) {
    return (
      <PlacePoint point={pin.point} start={near} what={station ? 'your station' : 'where you are starting from'} onCancel={() => setPin(null)}
        onDone={(p) => onPick({ point: p, name: pin.name && pin.point && metresBetween(pin.point, p) <= SAME_M ? pin.name : formatPoint(p) })} />
    );
  }
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={ui.page} keyboardShouldPersistTaps="handled">
      <Pressable onPress={onCancel} accessibilityRole="button" style={ui.link}><Text style={ui.linkText}>Back</Text></Pressable>
      <Text style={ui.h1} accessibilityRole="header">{station ? 'Your station' : 'Where are you starting from?'}</Text>
      <Text style={ui.body}>{station
        ? 'When the phone gives no position, Sizeup shows the way from here. Kept on this phone only.'
        : 'For this job only. Directions take over when the phone knows where it is.'}</Text>
      <TextInput style={ui.input} value={typed} onChangeText={(t) => { setTyped(t); setProblem(null); }} autoFocus placeholder="12 High St" placeholderTextColor={c.quiet}
        accessibilityLabel={station ? 'Your station. Address, street or corner' : 'Start. Address, street or corner'} autoCorrect={false} autoComplete="off" autoCapitalize="words" />
      {point && (
        <Pressable style={ui.btn} onPress={() => (station ? setPin({ name: null, point }) : onPick({ name: formatPoint(point), point }))} accessibilityRole="button">
          <Text style={ui.btnText}>{formatPoint(point)}</Text>
        </Pressable>
      )}
      {rows.slice(0, SHOWN).map((r) => {
        const w = placeNote(r), street = nice(r.street), suburb = nice(r.suburb), name = [street, suburb].filter(Boolean).join(', ');
        return (
          <Pressable key={r.key} style={{ minHeight: 60, justifyContent: 'center' }} accessibilityRole="button" accessibilityLabel={[street, w, suburb].filter(Boolean).join(', ')}
            onPress={() => { r.match().then((m) => {
              if (!m.point) { setProblem('That place has no point on this phone. Pick it on the map.'); return; }
              const p = { lat: m.point.lat, lon: m.point.lon };
              if (!station && r.kind === 'address') onPick({ name, point: p }); else setPin({ name, point: p });
            }, () => setProblem('Could not read that address. Pick it on the map.')); }}>
            <Text style={ui.name}>{street}{w ? `, ${w}` : ''}</Text>
            {!!suburb && <Text style={ui.small}>{suburb}</Text>}
          </Pressable>
        );
      })}
      {(problem ?? found?.problem) && <Warning>{problem ?? `Could not open the address data: ${found!.problem}`}</Warning>}
      {!!text && !point && found?.text === text && !found.problem && !rows.length && <Text style={ui.name}>Not in the maps on this phone.</Text>}
      <Pressable style={ui.btn} onPress={() => setPin({ name: null, point: null })} accessibilityRole="button"><Text style={ui.btnText}>Pick on the map</Text></Pressable>
      {onClear && <Pressable style={ui.btn} onPress={onClear} accessibilityRole="button"><Text style={ui.btnText}>Clear your station</Text></Pressable>}
    </ScrollView>
  );
}
