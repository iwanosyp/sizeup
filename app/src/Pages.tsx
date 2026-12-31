// The pages of a job (D21, docs/pages-wind-map.md): the menu. Sources and about is
// About.tsx, the Job page JobPage.tsx, and Settings its own screen.
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { TEST_BUILD } from './feedback.ts';
import { RowIcon, type RowIconName } from './RowIcons.tsx';
import { ROUND, RoundButton } from './MapStack.tsx';
import { SHORT } from './safety.ts';
import { themed } from './theme.ts';
import { useLook } from './ui.tsx';

/** The map (the job map, or directions) and the Job page. PageStrip.tsx swaps them. */
export type Page = 'drive' | 'job';
/** What is open over the job: the menu, or one of its pages. */
export type MenuPage = 'menu' | 'warnings' | 'maps' | 'settings' | 'sources' | 'feedback'
  /** Sources and about, opened from Settings: Back goes to Settings. */
  | 'about';

/** Three bars, drawn rather than a character so every phone shows them. */
export function MenuButton({ onPress, style }: { onPress: () => void; style?: object }) {
  const { mode, c, ui } = useLook();
  const s = sheet(mode);
  return (
    <Pressable style={[ui.btn, s.menuBtn, style]} onPress={onPress} accessibilityRole="button" accessibilityLabel="Menu">
      <View style={s.bars} pointerEvents="none">{[0, 1, 2].map((i) => <View key={i} style={[s.bar, { backgroundColor: c.ink }]} />)}</View>
    </Pressable>
  );
}

/** 'pin' opens no page: it goes straight to the move map (D95, U10). */
const ROWS: [MenuPage | 'pin', string, string, RowIconName][] = [
  // One list of VicEmergency's warnings and CFA's incidents, in place of the Incidents map and Warnings pages (`docs/warnings-spec.md` (not in the public copy)).
  ['warnings', 'Warnings and incidents', 'Near the job', 'warning'],
  ['pin', 'Move the pin', 'If the job is somewhere else', 'pin'],
  ['maps', 'Offline maps', 'Download or update districts', 'down'],
  ['settings', 'Settings', 'Truck, wind arrows, look', 'gear'],
  ['sources', 'Sources and about', 'How it works, sources, privacy', 'info'],
];

/** The menu: one row for each page, with a line under it. Close goes back to the page it came from. */
/** placed: the job has a pin to move. onPin: straight to the move map. */
/** onClose: only where the strip and its bars aren't there to close it. onFinish asks first (D24). */
export function Menu({ onOpen, onPin, onClose, onFinish, placed = true }: { onOpen: (p: MenuPage) => void; onPin: () => void; onClose?: () => void; onFinish: () => void; placed?: boolean }) {
  const { mode, ui } = useLook();
  const s = sheet(mode);
  const rows = (TEST_BUILD ? [...ROWS, ['feedback', 'How did it go?', 'Test group', 'talk'] as (typeof ROWS)[number]] : ROWS)
    .map((r) => (r[0] === 'pin' && !placed ? ['pin', 'Place the pin', 'Put the job on the map', 'pin'] as (typeof ROWS)[number] : r));
  return (
    <View style={{ flex: 1 }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={[ui.page, { paddingBottom: 12 + ROUND + 24 }]}>
        <Text style={ui.h1} accessibilityRole="header">Menu</Text>
        <Text style={ui.name} selectable>{SHORT}</Text>
        {rows.map(([p, name, under, icon]) => (
          <Pressable key={p} style={[s.row, s.iconRow]} onPress={() => (p === 'pin' ? onPin() : onOpen(p))} accessibilityRole="button" accessibilityLabel={`${name}. ${under}`}>
            <RowIcon name={icon} size={28} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={ui.name}>{name}</Text>
              <Text style={ui.small}>{under}</Text>
            </View>
          </Pressable>
        ))}
        {/* A button, apart from the pages: it ends something (D95, U7). */}
        <Pressable style={[ui.btn, s.finish]} onPress={onFinish} accessibilityRole="button" accessibilityLabel="Finish job. Asks first">
          <RowIcon name="tick" size={24} />
          <Text style={ui.btnText}>Finish job</Text>
        </Pressable>
      </ScrollView>
      {onClose && <RoundButton icon="close" label="Close" onPress={onClose} style={{ position: 'absolute', left: 12, bottom: 12 }} testID="menu-close" />}
    </View>
  );
}

const sheet = themed((c) => StyleSheet.create({
  menuBtn: { width: 56, paddingHorizontal: 0 },
  bars: { gap: 5, width: 24 },
  bar: { height: 3, borderRadius: 1.5 },
  row: { minHeight: 60, justifyContent: 'center', borderTopWidth: 1, borderTopColor: c.rule, paddingVertical: 8, gap: 2 },
  iconRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: 14 },
  finish: { minHeight: 60, alignSelf: 'stretch', marginTop: 8 },
}));
