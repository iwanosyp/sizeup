// Water the crew marked on a deployment (N17 step 4), crossed out with its word and time on every
// map, so they don't come back to it (docs/mockups/strike-team.html, "Marked empty"). A tank or dam
// they found water in has a tick instead, fading as the check gets older (F38). A hydrant's ring is
// solid and a tank's or dam's dashed, as everywhere (D8): a tick never makes it a hydrant.
import { Marker } from '@maplibre/maplibre-react-native';
import { Pressable, StyleSheet, Text } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { checkAge, WATER_LABEL, type WaterNote } from './deployment.ts';
import { shortAge } from './marks.ts';
import { font, palettes } from './theme.ts';
import { clock } from './time.ts';
import { kindLabel } from './water.ts';

const LIGHT = palettes.night.ink, DARK = palettes.night.page, QUIET = palettes.night.quiet, AZURE = palettes.night.azure;

/** The crossed-out ring by itself. */
export function CrossGlyph({ dashed, size = 32 }: { dashed: boolean; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      <Circle cx={16} cy={16} r={14} fill={DARK} stroke={QUIET} strokeWidth={2} strokeDasharray={dashed ? '4 3' : undefined} />
      <Path d="M7 7l18 18M25 7L7 25" stroke={LIGHT} strokeWidth={4} strokeLinecap="round" />
    </Svg>
  );
}

/** The dashed ring with a tick: water found in it, by the crew. Fainter as the check ages. */
export function CheckGlyph({ age = 'fresh', size = 32 }: { age?: 'fresh' | 'ageing' | 'old'; size?: number }) {
  const tick = age === 'fresh' ? LIGHT : QUIET;
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" opacity={age === 'old' ? 0.55 : 1}>
      <Circle cx={16} cy={16} r={14} fill={DARK} stroke={age === 'fresh' ? AZURE : QUIET} strokeWidth={age === 'fresh' ? 3 : 2} strokeDasharray="4 3" />
      <Path d="M9 16.5l4.5 4.5L23 11" fill="none" stroke={tick} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** time: the time of day unless given; null shows the ring alone, with no words. now: for a check's age. */
export function CrossedWater({ note, time = clock(note.at), chosen = false, onPress, now = Date.now() }: { note: WaterNote; time?: string | null; chosen?: boolean; onPress?: () => void; now?: number }) {
  const what = note.kind === 'hydrant' ? 'Hydrant' : `Unverified ${kindLabel[note.kind].toLowerCase()}`;
  const checked = note.state === 'has-water', age = checkAge(note.at, now);
  const ago = checked ? shortAge(note.at, now) : null;
  const said = `${WATER_LABEL[note.state]} ${time ?? ''}${ago && ago !== 'now' && time !== null ? `, ${ago}` : ''}`.trim();
  return (
    <Pressable style={s.wrap} onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${what}, you marked it ${said}`} testID={`${checked ? 'checked' : 'crossed'}-${note.kind}-${note.id}`}>
      {checked ? <CheckGlyph age={age} /> : <CrossGlyph dashed={note.kind !== 'hydrant'} />}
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
