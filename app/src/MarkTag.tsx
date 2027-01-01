// A crew mark's tag on the deployment map (N17 step 3, docs/mockups/strike-team.html, "How to read
// the map"): lilac while recent, paler as it ages, an outline once old (a fire after 10 minutes, the rest
// after an hour, D26, D98). The time is always written too, and a dot says it has a note. Never an orange square: that is a CFA incident. Crowded, only the icon shows,
// and a tap still gives the full words.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { fadeOf, type Mark, markName, type MarkKind } from './deployment.ts';
import { HELD_SHOWN, MARK_LINES, MARK_PATH, pastTagLines, tagLines } from './marks.ts';
import { font, palettes } from './theme.ts';

const LIGHT = palettes.night.ink, DARK = palettes.night.page;
/** The one colour for "your mark, and recent": VicEmergency's levels, incidents and hydrants have the others. */
export const LILAC = { recent: '#C3A6FF', fading: '#E3D7FF' };
/** The flame: darker on a lilac tag, the incident orange on an outline. */
export const FLAME_FRESH = '#A33E05';
export const FLAME_OLD = '#E8742C';
export const isFlame = (k: MarkKind) => k === 'front' || k === 'flank';

/** A general note, in a past deployment's timeline (N30). */
export const NoteGlyph = ({ color, size = 20 }: { color: string; size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24"><Path d="M4 6h16M4 12h16M4 18h10" stroke={color} strokeWidth={2.4} strokeLinecap="round" fill="none" /></Svg>
);

/** line: the lines around a flame, where the flame has its own colour. */
export function MarkGlyph({ kind, color, line = color, size = 20 }: { kind: MarkKind; color: string; line?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" testID={`glyph-mark-${kind}`}>
      {MARK_LINES[kind] ? (
        <>
          <G transform={kind === 'front' ? 'translate(2.9 6.5) scale(0.76)' : 'translate(2.9 2.9) scale(0.76)'}><Path fill={color} d={MARK_PATH[kind]} /></G>
          <Path fill="none" stroke={line} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" d={MARK_LINES[kind]} testID={`lines-${kind}`} />
        </>
      ) : <Path fillRule="evenodd" fill={color} d={MARK_PATH[kind]} />}
    </Svg>
  );
}

export function MarkTag({ m, now, words, chosen, past = false, held = [], onPress }: { m: Mark; now: number; /** On a past deployment: always an outline, with its date and no age (N24). */ past?: boolean; words: boolean; chosen: boolean; /** Other marks behind this one: their icons go in its tag. */ held?: Mark[]; onPress: () => void }) {
  const fade = past ? 'old' : fadeOf(m, now), old = fade === 'old';
  const l = (past ? pastTagLines : tagLines)(m, now);
  const ink = old ? LIGHT : DARK;
  const icon = isFlame(m.kind) ? (old ? FLAME_OLD : FLAME_FRESH) : ink;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: chosen }}
      accessibilityLabel={`${markName(m)}, ${l.time}${old && !past ? ', old' : ''}${m.note ? ', has a note' : ''}${held.length ? `. Also here: ${held.map(markName).join(', ')}` : ''}`} testID={`tag-${m.id}${old ? '-old' : ''}${words ? '' : '-icon'}`}
      hitSlop={6} style={s.wrap}>
      <View style={[s.tag, fade === 'old' ? s.old : [s.fresh, { backgroundColor: LILAC[fade] }], chosen && s.chosen, !words && s.iconOnly]}>
        <MarkGlyph kind={m.kind} color={icon} line={ink} />
        {words && (
          <View>
            <Text style={[s.name, { color: ink }]} maxFontSizeMultiplier={1} numberOfLines={1}>{l.name}</Text>
            <Text style={[s.time, { color: ink }]} maxFontSizeMultiplier={1} numberOfLines={1}>{l.time}</Text>
          </View>
        )}
        {!!m.note && <View style={[s.noted, { backgroundColor: ink }]} testID={`noted-${m.id}`} />}
        {held.length > 0 && (
          <View style={[s.held, { borderLeftColor: ink }]}>
            {held.slice(0, HELD_SHOWN).map((h) => <MarkGlyph key={h.id} kind={h.kind} color={ink} />)}
            {held.length > HELD_SHOWN && <Text style={[s.name, { color: ink }]} maxFontSizeMultiplier={1}>+{held.length - HELD_SHOWN}</Text>}
          </View>
        )}
      </View>
      <View style={[s.point, { borderTopColor: fade === 'old' ? LIGHT : LILAC[fade] }]} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: 'center' },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 2, borderRadius: 6, paddingLeft: 5, paddingRight: 7, paddingVertical: 3, minHeight: 34 },
  fresh: { borderColor: DARK },
  noted: { width: 9, height: 9, borderRadius: 5, alignSelf: 'flex-start', marginTop: 4 },
  old: { backgroundColor: DARK, borderColor: LIGHT },
  iconOnly: { paddingRight: 5, minWidth: 34, justifyContent: 'center' },
  held: { flexDirection: 'row', alignItems: 'center', gap: 5, borderLeftWidth: 1, paddingLeft: 5 },
  chosen: { borderWidth: 4 },
  name: { fontFamily: font.bold, fontSize: 15, lineHeight: 17 },
  time: { fontFamily: font.regular, fontSize: 14, lineHeight: 16 },
  point: { width: 0, height: 0, borderLeftWidth: 5, borderRightWidth: 5, borderTopWidth: 7, borderLeftColor: 'transparent', borderRightColor: 'transparent' },
});
