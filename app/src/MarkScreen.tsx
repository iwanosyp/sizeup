// The Mark screen (N17 step 3, docs/mockups/strike-team.html, "Mark"): say what it is, then save
// it (D26). Big tiles for gloved hands. The time is set for you. Every kind is placed on the map,
// starting at the truck, as Alex asked (F37); from a long press it is saved where the map was held.
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { MarkKind } from './deployment.ts';
import { MarkGlyph } from './MarkTag.tsx';
import { TILE, TILES } from './marks.ts';
import { font, themed } from './theme.ts';
import { clock } from './time.ts';
import { Back, useLook } from './ui.tsx';

type Props = {
  now: number; onPick: (k: MarkKind) => void; onCancel: () => void;
  /** What happens next: placed from the truck, in a grid square, or saved where the map was held. */
  line: string;
  /** In a tablet's panel (N27): how many columns of tiles, so they fit in it. */
  columns?: 2 | 4;
};

export function MarkScreen({ now, onPick, onCancel, line, columns = 2 }: Props) {
  const { mode, c, ui } = useLook();
  const s = sheet(mode);
  const tile = (k: MarkKind, go: (k: MarkKind) => void) => (
    <Pressable key={k} style={[s.tile, columns === 4 && { flexBasis: '23%' }]} onPress={() => go(k)} accessibilityRole="button" accessibilityLabel={TILE[k]}>
      <MarkGlyph kind={k} color={c.ink} size={24} />
      <Text style={s.tileText}>{TILE[k]}</Text>
    </Pressable>
  );
  return (
    <View style={{ flex: 1 }}>
      <View style={s.top}>
        <Back onPress={onCancel} />
        <View style={ui.head}>
          <Text style={ui.h1} accessibilityRole="header">Mark</Text>
          <Text style={ui.small}>{clock(now)}</Text>
        </View>
        <Text style={ui.body}>What is here?</Text>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={s.body}>
        <Text style={ui.small}>{line}</Text>
        <View style={s.tiles}>{TILES.map((k) => tile(k, onPick))}</View>
      </ScrollView>
    </View>
  );
}

const sheet = themed((c) => StyleSheet.create({
  top: { paddingHorizontal: 16, paddingBottom: 8, gap: 2, maxWidth: 640, width: '100%', alignSelf: 'center' },
  body: { paddingHorizontal: 16, paddingBottom: 16, gap: 8, maxWidth: 640, width: '100%', alignSelf: 'center' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { flexBasis: '48%', flexGrow: 1, minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 2, borderColor: c.ink, borderRadius: 8, paddingHorizontal: 12 },
  tileText: { color: c.ink, fontFamily: font.bold, fontSize: 18, lineHeight: 22, flexShrink: 1 },
}));
