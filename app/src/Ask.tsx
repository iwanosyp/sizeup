// A question over the bottom of a deployment's screens, the open one's and a past one's.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { themed } from './theme.ts';
import { useLook } from './ui.tsx';

/** A question over the bottom of the screen, as Finish this job? is. */
export function Ask({ title, body, yes, no, onYes, onNo }: { title: string; body: string; yes: string; no: string; onYes: () => void; onNo: () => void }) {
  const { mode, c, ui } = useLook();
  const s = sheet(mode);
  return (
    <View style={[s.ask, { backgroundColor: c.page, borderTopColor: c.rule }]} accessibilityViewIsModal>
      <View style={s.in}>
      <Text style={ui.h2} accessibilityRole="header">{title}</Text>
      <Text style={ui.body}>{body}</Text>
      <View style={s.row}>
        <Pressable style={[ui.btn, s.askBtn]} onPress={onNo} accessibilityRole="button"><Text style={ui.btnText}>{no}</Text></Pressable>
        <Pressable style={[ui.btn, s.askBtn]} onPress={onYes} accessibilityRole="button"><Text style={ui.btnText}>{yes}</Text></Pressable>
      </View>
      </View>
    </View>
  );
}

const sheet = themed(() => StyleSheet.create({
  ask: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopWidth: 1, padding: 16 },
  in: { gap: 12, width: '100%', maxWidth: 640, alignSelf: 'center' },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  askBtn: { flex: 1, minHeight: 60, justifyContent: 'center' },
}));
