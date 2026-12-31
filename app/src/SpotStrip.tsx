// A tapped empty spot, the same on the Map, the deployment map and the job map (D112): a mark on
// the point, and a panel with what is known of it and Directions. A deployment adds Mark here.
import { Marker } from '@maplibre/maplibre-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { burnLine } from './fireDanger.ts';
import type { Point } from './location.ts';
import { themed } from './theme.ts';
import { useLook } from './ui.tsx';
import { WarningPage } from './WarningParts.tsx';
import { inside, isWarning, rank, type Warning, type WarningFeed } from './warnings.ts';
import { bearing, dist, metresBetween } from './water.ts';
import { compass } from './weather.ts';

/** What a job made at a spot is called. */
export const SPOT_NAME = 'Spot on the map';

/** How far a point is in a straight line, or null with nowhere to measure from. */
export function spotFrom(from: Point | null, name: string, p: Point): string | null {
  if (!from) return null;
  const m = metresBetween(from, p);
  return m < 15 ? (name === 'you' ? 'Where you are' : `At ${name}`) : `${dist(m)} ${compass(bearing(from, p))} of ${name}, in a straight line`;
}

/** The spot on the map: a ring with its dot on the exact point, so it is never taken for the job's pin. */
export function SpotMark({ at }: { at: Point }) {
  const s = sheet(useLook().mode);
  return (
    <Marker id="spot" lngLat={[at.lon, at.lat]} style={{ zIndex: 100 }}>
      <View pointerEvents="none" style={s.ring} testID="spot-mark"><View style={s.dot} /></View>
    </Marker>
  );
}

type Props = {
  at: Point;
  /** Where the distance is from, and what to call it: "you", "the truck", "the job". */
  from: Point | null; fromName: string;
  warnings: WarningFeed | null; now: number;
  onClose: () => void;
  onDirections: () => void;
  /** On the job map, where the job's own Directions button is just below: say where this one goes. */
  named?: boolean;
  /** On a deployment: mark something right there. */
  onMark?: () => void;
};

export function SpotStrip({ at, from, fromName, warnings, now, onClose, onDirections, named = false, onMark }: Props) {
  const { mode, ui } = useLook();
  const s = sheet(mode);
  const [full, setFull] = useState<Warning | null>(null);
  // A tap in a warning's area is a spot there, with the warning's name and its full words; the triangle picks the warning itself.
  const within = (warnings?.items ?? []).filter((w) => isWarning(w) && inside(at, w)).sort((a, b) => rank(a.level) - rank(b.level));
  const burn = burnLine(warnings, at), far = spotFrom(from, fromName, at);
  return (
    <View style={s.strip} accessibilityLiveRegion="polite" testID="spot-strip">
      <View style={s.row}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={ui.name}>This spot</Text>
          {burn && <Text style={ui.small} selectable>{burn}</Text>}
          {far && <Text style={ui.small} selectable>{far}</Text>}
          <Text style={ui.small} selectable>{`${at.lat.toFixed(5)}, ${at.lon.toFixed(5)}`}</Text>
        </View>
        <Pressable style={s.close} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close"><Text style={ui.btnText}>Close</Text></Pressable>
      </View>
      {within.map((w) => (
        <View key={w.id} style={s.row}>
          <Text style={[ui.small, { flex: 1 }]} selectable>{`Inside ${/^[AEIOU]/.test(w.level) ? 'an' : 'a'} ${w.level} area: ${w.places}`}</Text>
          <Pressable style={ui.link} onPress={() => setFull(w)} accessibilityRole="button" accessibilityLabel={`Full warning: ${w.level}, ${w.places}`}><Text style={ui.linkText}>Full warning</Text></Pressable>
        </View>
      ))}
      <View style={s.row}>
        <Pressable style={[ui.btn, ui.main, s.grow]} onPress={onDirections} accessibilityRole="button" accessibilityLabel="Directions to the spot"><Text style={[ui.btnText, ui.mainText]}>{named ? 'Directions to the spot' : 'Directions'}</Text></Pressable>
        {onMark && <Pressable style={[ui.btn, s.grow]} onPress={onMark} accessibilityRole="button"><Text style={ui.btnText}>Mark here</Text></Pressable>}
      </View>
      <WarningPage w={full} feed={warnings} now={now} onBack={() => setFull(null)} />
    </View>
  );
}

const sheet = themed((c) => StyleSheet.create({
  strip: { gap: 10 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  grow: { flex: 1, minHeight: 60, justifyContent: 'center' },
  close: { minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center' },
  ring: { width: 30, height: 30, borderRadius: 15, borderWidth: 4, borderColor: c.ink, backgroundColor: c.page, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: c.ink },
}));
