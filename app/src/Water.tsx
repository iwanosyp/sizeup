// Water on the Job page (roadmap N4): the nearest hydrants by driving distance, and apart from
// them, mapped tanks and dams flagged "Unverified" (decision D8), when switched on.
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Point } from './location.ts';
import { font, themed } from './theme.ts';
import { useLook, Warning } from './ui.tsx';
import { WaterGlyph } from './MapIcons.tsx';
import { areaWords, checkedText, describe, dist, kindLabel, mins, PARTIAL, roadOf, type Ranked } from './water.ts';
import { compass } from './weather.ts';
import type { WaterState } from './waterStore.ts';
import { leftOutLine } from './deployment.ts';

function Row({ w, n, unverified, onDirections }: { w: Ranked; n: number; unverified?: boolean; onDirections: (p: Point, name: string) => void }) {
  const { mode, c, ui } = useLook();
  const s = styles(mode);
  const [open, setOpen] = useState(false);
  // D24: two short lines, the way there first: "40 m by road, 1 min", then "Hydrant · 40 m NNE · checked Aug 2026".
  const road = roadOf(w);
  const there = road ? `${dist(road.metres)} by road, ${mins(road.seconds)}` : `${dist(w.line)} ${compass(w.bearing)}, in a straight line`;
  const checked = unverified ? 'mapped, never checked' : checkedText(w.verified);
  const what = [unverified ? `Unverified ${kindLabel[w.kind].toLowerCase()}` : kindLabel[w.kind], areaWords(w), road ? `${dist(w.line)} ${compass(w.bearing)}` : null, checked].filter(Boolean).join(' · ');
  return (
    <View style={s.item}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityLabel={`${unverified ? 'Unverified ' : ''}${kindLabel[w.kind]} ${n}: ${describe(w)}`}>
        <View style={s.rowHead}>
          <View style={[s.badge, unverified && s.badgeDim]}>{unverified ? <WaterGlyph kind={w.kind === 'dam' ? 'dam' : 'tank'} color={c.ink} /> : <Text style={s.badgeText}>{String(n)}</Text>}</View>
          <View style={{ flexShrink: 1 }}>
            <Text style={s.there}>{there}</Text>
            <Text style={ui.detail}>{what}</Text>
          </View>
        </View>
      </Pressable>
      {open && (
        <Pressable style={ui.btn} onPress={() => onDirections({ lat: w.lat, lon: w.lon }, unverified ? `Unverified ${kindLabel[w.kind].toLowerCase()}` : `${kindLabel[w.kind]} ${n}`)} accessibilityRole="button">
          <Text style={ui.btnText}>Directions to this {kindLabel[w.kind].toLowerCase()}</Text>
        </Pressable>
      )}
    </View>
  );
}

/** One hydrant in a tablet's panel (N27): its number and how far, in one line. */
export function HydrantRow({ w, n, size, onPress }: { w: Ranked; n: number; size: number; onPress: () => void }) {
  const { mode } = useLook();
  const s = styles(mode), road = roadOf(w);
  const there = road ? `${dist(road.metres)} by road, ${mins(road.seconds)}` : `${dist(w.line)} ${compass(w.bearing)}, in a straight line`;
  return (
    <Pressable style={s.line} onPress={onPress} accessibilityRole="button" accessibilityLabel={`Hydrant ${n}: ${there}`}>
      <View style={s.badge}><Text style={s.badgeText} maxFontSizeMultiplier={1}>{String(n)}</Text></View>
      <Text style={[s.there, { flex: 1, fontSize: size, lineHeight: size * 1.25 }]} numberOfLines={1}>{there}</Text>
    </Pressable>
  );
}

/** Each row says by road or straight line, since the two can be mixed (U6). */
const NEAREST = 'Nearest';

/** head: false inside a glance row on the Job page, whose label already says Water (D24). */
export function Water({ state, showMapped, onDirections, head = true }: { state: WaterState; showMapped: boolean; onDirections: (p: Point, name: string) => void; head?: boolean }) {
  const { mode, c, ui } = useLook();
  const s = styles(mode);
  const { result: r, busy, problem, source } = state;
  if (!r && !busy && !problem) return null;
  return (
    <View style={ui.section}>
      {head ? (
        <View style={ui.head}>
          <Text style={ui.h2}>Water</Text>
          {r && <Text style={ui.small} selectable>{NEAREST}</Text>}
        </View>
      ) : r && <Text style={ui.small} selectable>{NEAREST}</Text>}
      {busy && !r && <ActivityIndicator color={c.ink} style={{ alignSelf: 'flex-start' }} />}
      {problem && <Text style={ui.body} selectable>{problem}</Text>}
      {r && (
        <>
          {r.why && <Warning>{r.why}</Warning>}
          {r.partial && <Text style={ui.small} selectable>{PARTIAL}</Text>}
          {r.hydrants.length ? r.hydrants.slice(0, 3).map((w, i) => <Row key={w.id} w={w} n={i + 1} onDirections={onDirections} />)
            : <Text style={ui.body} selectable>No hydrants in the data within 30 km.</Text>}
          {!!r.left?.hydrants && <Text style={ui.name} testID="left-hydrants" selectable>{leftOutLine(r.left.hydrants)}</Text>}
          <Text style={ui.small} selectable>Hydrants from Vicmap Hydro, as listed by the water corporations{source ? ` (${source})` : ''}, © State of Victoria, CC BY 4.0. Check one is there and working before you rely on it. Tap one for directions.</Text>
          {showMapped && (
            <View style={s.gap}>
              <Text style={ui.h2}>Unverified water{r.mapped.length ? `, ${r.mapped.length} within 5 km` : ', none within 5 km'}</Text>
              <Warning>Unverified: mapped from aerial photos and never checked. A dam may be dry or have no access; a tank may be private or empty.</Warning>
              {r.mapped.map((w, i) => <Row key={w.id} w={w} n={i + 1} unverified onDirections={onDirections} />)}
              {!!r.left?.mapped && <Text style={ui.name} testID="left-mapped" selectable>{leftOutLine(r.left.mapped)}</Text>}
            </View>
          )}
        </>
      )}
    </View>
  );
}

const styles = themed((c) => StyleSheet.create({
  gap: { gap: 12 },
  item: { gap: 8, minHeight: 48 },
  line: { minHeight: 48, flexDirection: 'row', gap: 12, alignItems: 'center' },
  rowHead: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  badge: { width: 32, height: 32, borderRadius: 16, backgroundColor: c.turquoise, borderWidth: 2, borderColor: c.black, alignItems: 'center', justifyContent: 'center' },
  there: { color: c.ink, fontFamily: font.bold, fontSize: 19, lineHeight: 25 },
  badgeText: { color: c.black, fontFamily: font.bold, fontSize: 17 },
  badgeDim: { backgroundColor: 'transparent', borderStyle: 'dashed', borderColor: c.quiet },
}));
