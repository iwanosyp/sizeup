// The disclaimer agreed on first launch, and again when its wording changes (D23,
// docs/quiet-map.md): what the small print under the maps used to say, said once, before
// anything else, a shared job included. Kept on the phone: the version last agreed to.
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LIMITS, LOCATION, NOT_WARNINGS, PAGE_TEXT, UNOFFICIAL } from './safety.ts';
import { font, themed } from './theme.ts';
import { useLook } from './ui.tsx';

export function Disclaimer({ onAgree }: { onAgree: () => void }) {
  const { mode, ui } = useLook();
  const s = sheet(mode);
  const [first, ...rest1] = UNOFFICIAL.split('. '), [second, ...rest2] = NOT_WARNINGS.split('. ');
  return (
    <ScrollView contentContainerStyle={[ui.page, s.page]}>
      <Text style={ui.h1} accessibilityRole="header">Before you use Sizeup</Text>
      <Text style={ui.body}><Text style={s.bold}>{first}.</Text> {rest1.join('. ')}</Text>
      <Text style={ui.body}><Text style={s.bold}>{second}.</Text> {rest2.join('. ')}</Text>
      <Text style={ui.body}>{LIMITS}</Text>
      <Text style={ui.body}>{PAGE_TEXT} {LOCATION}</Text>
      <View style={s.gap} />
      <Pressable style={ui.go} onPress={onAgree} accessibilityRole="button"><Text style={ui.goText}>I understand</Text></Pressable>
      <Text style={ui.small}>Shown once, and again if this wording changes. Always in Sources and about.</Text>
    </ScrollView>
  );
}

const sheet = themed(() => StyleSheet.create({
  page: { gap: 16, paddingTop: 32 },
  bold: { fontFamily: font.bold },
  gap: { height: 8 },
}));
