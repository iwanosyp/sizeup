// Water the crew marked on a deployment (N17 step 4), crossed out with its word and time on every
// map, so they don't come back to it (docs/mockups/strike-team.html, "Marked empty"). A hydrant's
// ring is solid and a tank's or dam's dashed, as everywhere (D8).
import { Marker } from '@maplibre/maplibre-react-native';
import { Pressable, StyleSheet, Text } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { WATER_LABEL, type WaterNote } from './deployment.ts';
import { font } from './theme.ts';
import { clock } from './time.ts';
import { kindLabel } from './water.ts';

const LIGHT = '#EFEFEF', DARK = '#070707', QUIET = '#B4B4B4';

/** The crossed-out ring by itself. */
export function CrossGlyph({ dashed, size = 32 }: { dashed: boolean; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      <Circle cx={16} cy={16} r={14} fill={DARK} stroke={QUIET} strokeWidth={2} strokeDasharray={dashed ? '4 3' : undefined} />
      <Path d="M7 7l18 18M25 7L7 25" stroke={LIGHT} strokeWidth={4} strokeLinecap="round" />
    </Svg>
  );
}

/** time: the time of day unless given; null shows the ring alone, with no words. */
export function CrossedWater({ note, time = clock(note.at), chosen = false, onPress }: { note: WaterNote; time?: string | null; chosen?: boolean; onPress?: () => void }) {
  const what = note.kind === 'hydrant' ? 'Hydrant' : `Unverified ${kindLabel[note.kind].toLowerCase()}`;
  const said = `${WATER_LABEL[note.state]} ${time ?? ''}`.trim();
  return (
    <Pressable style={s.wrap} onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${what}, you marked it ${said}`} testID={`crossed-${note.kind}-${note.id}`}>
      <CrossGlyph dashed={note.kind !== 'hydrant'} />
      {time !== null && <Text style={[s.label, chosen && s.chosen]} maxFontSizeMultiplier={1}>{said}</Text>}
    </Pressable>
  );
}

/** One crossed-out marker for each note. Draw these in place of the points they stand for. */
export function MarkedWaterLayer({ notes, onPress }: { notes: WaterNote[]; onPress?: (n: WaterNote) => void }) {
  return (
    <>
      {notes.map((n) => (
        <Marker key={`${n.kind}${n.id}`} id={`crossed-${n.kind}${n.id}`} lngLat={[n.point.lon, n.point.lat]} anchor="top" offset={[0, -16]}>
          <CrossedWater note={n} onPress={onPress ? () => onPress(n) : undefined} />
        </Marker>
      ))}
    </>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: 'center' },
  label: { marginTop: 2, backgroundColor: DARK, color: LIGHT, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 2, fontFamily: font.bold, fontSize: 14, lineHeight: 17 },
  chosen: { borderWidth: 3, borderColor: LIGHT },
});
