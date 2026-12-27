// A crew mark's tag on the deployment map (N17 step 3, docs/mockups/strike-team.html, "How to read
// the map"): a white tag while fresh, an outline once old (a fire after 10 minutes, the rest after
// an hour, D26). Never an orange square: that is a CFA incident. Crowded, only the icon shows,
// and a tap still gives the full words.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { ageOf, LABEL, type Mark, type MarkKind } from './deployment.ts';
import { HELD_SHOWN, MARK_PATH, pastTagLines, tagLines } from './marks.ts';
import { font } from './theme.ts';

const LIGHT = '#EFEFEF', DARK = '#070707';
/** The flame: darker on a white tag, the incident orange on an outline. */
const FLAME_FRESH = '#C2500F';
export const FLAME_OLD = '#E8742C';
export const isFlame = (k: MarkKind) => k === 'front' || k === 'flank';

export function MarkGlyph({ kind, color, size = 20 }: { kind: MarkKind; color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" testID={`glyph-mark-${kind}`}>
      <Path fillRule="evenodd" fill={color} d={MARK_PATH[kind]} />
    </Svg>
  );
}

export function MarkTag({ m, now, words, chosen, past = false, held = [], onPress }: { m: Mark; now: number; /** On a past deployment: always an outline, with its date and no age (N24). */ past?: boolean; words: boolean; chosen: boolean; /** Other marks behind this one: their icons go in its tag. */ held?: Mark[]; onPress: () => void }) {
  const old = past || ageOf(m, now).old;
  const l = (past ? pastTagLines : tagLines)(m, now);
  const ink = old ? LIGHT : DARK;
  const icon = isFlame(m.kind) ? (old ? FLAME_OLD : FLAME_FRESH) : ink;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: chosen }}
      accessibilityLabel={`${LABEL[m.kind]}, ${l.time}${old && !past ? ', old' : ''}${held.length ? `. Also here: ${held.map((h) => LABEL[h.kind]).join(', ')}` : ''}`} testID={`tag-${m.id}${old ? '-old' : ''}${words ? '' : '-icon'}`}
      hitSlop={6} style={s.wrap}>
      <View style={[s.tag, old ? s.old : s.fresh, chosen && s.chosen, !words && s.iconOnly]}>
        <MarkGlyph kind={m.kind} color={icon} />
        {words && (
          <View>
            <Text style={[s.name, { color: ink }]} maxFontSizeMultiplier={1} numberOfLines={1}>{l.name}</Text>
            <Text style={[s.time, { color: ink }]} maxFontSizeMultiplier={1} numberOfLines={1}>{l.time}</Text>
          </View>
        )}
        {held.length > 0 && (
          <View style={[s.held, { borderLeftColor: ink }]}>
            {held.slice(0, HELD_SHOWN).map((h) => <MarkGlyph key={h.id} kind={h.kind} color={ink} />)}
            {held.length > HELD_SHOWN && <Text style={[s.name, { color: ink }]} maxFontSizeMultiplier={1}>+{held.length - HELD_SHOWN}</Text>}
          </View>
        )}
      </View>
      <View style={[s.point, { borderTopColor: LIGHT }]} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: 'center' },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 2, borderRadius: 6, paddingLeft: 5, paddingRight: 7, paddingVertical: 3, minHeight: 34 },
  fresh: { backgroundColor: LIGHT, borderColor: DARK },
  old: { backgroundColor: DARK, borderColor: LIGHT },
  iconOnly: { paddingRight: 5, minWidth: 34, justifyContent: 'center' },
  held: { flexDirection: 'row', alignItems: 'center', gap: 5, borderLeftWidth: 1, paddingLeft: 5 },
  chosen: { borderWidth: 4 },
  name: { fontFamily: font.bold, fontSize: 15, lineHeight: 17 },
  time: { fontFamily: font.regular, fontSize: 14, lineHeight: 16 },
  point: { width: 0, height: 0, borderLeftWidth: 5, borderRightWidth: 5, borderTopWidth: 7, borderLeftColor: 'transparent', borderRightColor: 'transparent' },
});
