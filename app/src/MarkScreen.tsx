// The Mark screen (N17 step 3, docs/mockups/strike-team.html, "Mark"): say what it is, then save
// it (D26). Big tiles for gloved hands. The time is set for you. At the truck saves in one tap
// when the GPS is good; the rest are placed on the map.
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { MarkKind } from './deployment.ts';
import { MarkGlyph } from './MarkTag.tsx';
import { AT_TRUCK, SEEN, TILE } from './marks.ts';
import { KINDS } from './deployment.ts';
import { font, themed } from './theme.ts';
import { clock } from './time.ts';
import { useLook } from './ui.tsx';

type Props = {
  now: number; onTruck: (k: MarkKind) => void; onPlace: (k: MarkKind) => void; onCancel: () => void;
  /** From a grid reference: every kind is placed there, none at the truck, with this line. */
  placeOnly?: string | null;
};

export function MarkScreen({ now, onTruck, onPlace, onCancel, placeOnly = null }: Props) {
  const { mode, c, ui } = useLook();
  const s = sheet(mode);
  const tile = (k: MarkKind, go: (k: MarkKind) => void) => (
    <Pressable key={k} style={s.tile} onPress={() => go(k)} accessibilityRole="button" accessibilityLabel={TILE[k]}>
      <MarkGlyph kind={k} color={c.ink} size={24} />
      <Text style={s.tileText}>{TILE[k]}</Text>
    </Pressable>
  );
  return (
    <View style={{ flex: 1 }}>
      <View style={s.top}>
        <Text style={ui.h2} accessibilityRole="header">Mark</Text>
        <Text style={ui.small}>{clock(now)}</Text>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={s.body}>
        {placeOnly ? (
          <>
            <Text style={ui.small}>{placeOnly}</Text>
            <View style={s.tiles}>{KINDS.map((k) => tile(k, onPlace))}</View>
          </>
        ) : (
          <>
            <Text style={ui.small}>At the truck. One tap saves it.</Text>
            <View style={s.tiles}>{AT_TRUCK.map((k) => tile(k, onTruck))}</View>
            <Text style={[ui.small, { marginTop: 12 }]}>Somewhere else. Place it on the map.</Text>
            <View style={s.tiles}>{SEEN.map((k) => tile(k, onPlace))}</View>
          </>
        )}
      </ScrollView>
      <View style={s.foot}>
        <Pressable style={[ui.btn, s.big]} onPress={onCancel} accessibilityRole="button"><Text style={ui.btnText}>Cancel</Text></Pressable>
      </View>
    </View>
  );
}

const sheet = themed((c) => StyleSheet.create({
  top: { paddingHorizontal: 16, paddingBottom: 8, gap: 2 },
  body: { paddingHorizontal: 16, paddingBottom: 16, gap: 8 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { flexBasis: '48%', flexGrow: 1, minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 2, borderColor: c.ink, borderRadius: 8, paddingHorizontal: 12 },
  tileText: { color: c.ink, fontFamily: font.bold, fontSize: 18, lineHeight: 22, flexShrink: 1 },
  foot: { borderTopWidth: 1, borderTopColor: c.rule, padding: 12 },
  big: { minHeight: 60 },
}));
