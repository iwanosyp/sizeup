// The disclaimer agreed on first launch, and again when its wording changes (D23,
// docs/quiet-map.md): what the small print under the maps used to say, said once, before
// anything else, a shared job included. Kept on the phone: the version last agreed to.
// F1 to F3: each point with an icon and a short line, and Privacy and Security a tap away.
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LeaveIconView } from './LeaveIcons.tsx';
import { Policy } from './About.tsx';
import { CRASH_SHORT, type LeaveIcon, LIMITS, LOCATION_SHORT, PAGE_TEXT, WARNINGS } from './safety.ts';
import { font, themed } from './theme.ts';
import { useLook } from './ui.tsx';

/** What the notice says, one point a line: the whole of each sentence, as Sources and about has it. */
export const NOTICE_POINTS: { icon: LeaveIcon; head: string; text: string }[] = [
  { icon: 'bell', head: 'Warnings', text: WARNINGS },
  { icon: 'route', head: 'Check what you see', text: LIMITS },
  { icon: 'type', head: 'Job details', text: PAGE_TEXT },
  { icon: 'here', head: 'Location', text: LOCATION_SHORT },
  { icon: 'gear', head: 'Crash reports', text: CRASH_SHORT },
];

export function Disclaimer({ onAgree }: { onAgree: () => void }) {
  const { mode, ui } = useLook();
  const s = sheet(mode);
  const [page, setPage] = useState<'privacy' | 'security' | null>(null);
  if (page) return <Policy kind={page} onBack={() => setPage(null)} back="Back" />;
  return (
    <ScrollView contentContainerStyle={[ui.page, s.page]}>
      <Text style={ui.h1} accessibilityRole="header">Before you use Sizeup</Text>
      {NOTICE_POINTS.map((p) => (
        <View key={p.head} style={s.point} accessible accessibilityLabel={`${p.head}. ${p.text}`}>
          <LeaveIconView name={p.icon} size={28} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[ui.name, s.bold]}>{p.head}</Text>
            <Text style={ui.body} selectable>{p.text}</Text>
          </View>
        </View>
      ))}
      <View style={ui.buttons}>
        <Pressable style={ui.btn} onPress={() => setPage('privacy')} accessibilityRole="button"><Text style={ui.btnText}>Privacy</Text></Pressable>
        <Pressable style={ui.btn} onPress={() => setPage('security')} accessibilityRole="button"><Text style={ui.btnText}>Security</Text></Pressable>
      </View>
      <Pressable style={ui.go} onPress={onAgree} accessibilityRole="button"><Text style={ui.goText}>I understand</Text></Pressable>
      <Text style={ui.small} selectable>Shown once, and again if this wording changes. Always in Sources and about.</Text>
    </ScrollView>
  );
}

const sheet = themed(() => StyleSheet.create({
  page: { gap: 18, paddingTop: 32 },
  point: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  bold: { fontFamily: font.bold },
}));
