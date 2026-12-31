// The marks as a list in a tablet's panel on a deployment (N27, D94): newest first, each with how
// far and which way from the truck in a straight line. A tap shows it on the map with its words.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ageOf, type Mark, markName } from './deployment.ts';
import type { Point } from './location.ts';
import { FLAME_OLD, isFlame, MarkGlyph } from './MarkTag.tsx';
import { fromTruckShort, tagLines } from './marks.ts';
import type { Tablet } from './tablet.ts';
import { font, themed } from './theme.ts';
import { useLook } from './ui.tsx';

export function MarksList({ marks, from, now, tab, onPick }: { marks: Mark[]; from: Point | null; now: number; tab: Tablet; onPick: (m: Mark) => void }) {
  const { mode, c, ui } = useLook();
  const s = sheet(mode);
  if (!marks.length) return <Text style={ui.small}>No marks yet. Tap Mark, or hold a finger on the map.</Text>;
  return (
    <View testID="marks-list">
      <Text style={ui.small}>{from ? 'Your marks, in a straight line from the truck' : 'Your marks'}</Text>
      {[...marks].sort((a, b) => b.at - a.at).map((m) => {
        const away = fromTruckShort(from, m.point), old = ageOf(m, now).old, time = tagLines(m, now).time;
        return (
          <Pressable key={m.id} style={s.row} onPress={() => onPick(m)} accessibilityRole="button" accessibilityLabel={[markName(m), away, time, old ? 'old' : null, m.note].filter(Boolean).join(', ')} accessibilityHint="Shows it on the map" testID={`list-${m.id}`}>
            <MarkGlyph kind={m.kind} color={isFlame(m.kind) ? FLAME_OLD : c.ink} line={c.ink} size={24} />
            <View style={{ flex: 1 }}>
              <Text style={[s.name, { fontSize: tab.row, lineHeight: tab.row * 1.25 }]}>{[markName(m), away].filter(Boolean).join(', ')}</Text>
              <Text style={ui.small}>{time}{old ? ', old' : ''}</Text>
              {!!m.note && <Text style={ui.body}>{m.note}</Text>}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const sheet = themed((c) => StyleSheet.create({
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: c.rule },
  name: { color: c.ink, fontFamily: font.bold },
}));
