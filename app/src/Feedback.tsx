// "How did it go?", for the test group (roadmap N7): in the menu, and offered after Finish job.
import { useState } from 'react';
import { Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { type Answers, feedbackText, QUESTIONS, TEST_BUILD } from './feedback.ts';
import { Tick, useLook } from './ui.tsx';

/** startOpen: offered after Finish job, with onDone to close it. */
export function Feedback({ startOpen = false, onDone }: { startOpen?: boolean; onDone?: () => void } = {}) {
  const { c, ui } = useLook();
  const [open, setOpen] = useState(startOpen);
  const [a, setA] = useState<Answers>({});
  const [comment, setComment] = useState('');
  const [sent, setSent] = useState(false);
  if (!TEST_BUILD) return null;
  if (!open) {
    return (
      <Pressable style={ui.btn} onPress={() => setOpen(true)} accessibilityRole="button">
        <Text style={ui.btnText}>{sent ? 'Feedback shared. Thank you.' : 'How did it go? (test group)'}</Text>
      </Pressable>
    );
  }
  return (
    <View style={ui.section}>
      <Text style={ui.h2}>How did it go?</Text>
      <Text style={ui.small}>Only your answers and the app version are shared, through the app you pick. Nothing about the job goes with it.</Text>
      {QUESTIONS.map((q) => (
        <View key={q.key} style={s.q}>
          <Text style={ui.name}>{q.ask}</Text>
          <View style={ui.buttons}>
            {q.options.map((o) => (
              <Pressable key={o} style={[ui.btn, a[q.key] === o && ui.on]} onPress={() => setA({ ...a, [q.key]: o })}
                accessibilityRole="radio" accessibilityLabel={`${q.ask} ${o}`} accessibilityState={{ checked: a[q.key] === o }}>
                {a[q.key] === o && <Tick />}
                <Text style={[ui.btnText, a[q.key] === o && ui.onText]}>{o}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
      <Text style={ui.name}>Anything else?</Text>
      <TextInput style={[ui.input, s.tall]} value={comment} onChangeText={setComment} multiline accessibilityLabel="Anything else"
        placeholder="What helped, what got in the way" placeholderTextColor={c.quiet} />
      <Text style={ui.small}>Please leave out names, addresses, phone numbers and anything from a pager message. Numbers that look like them are taken out.</Text>
      <View style={ui.buttons}>
        <Pressable style={ui.btn} onPress={async () => {
          try { const r = await Share.share({ message: feedbackText(a, comment) }); if (r.action !== Share.dismissedAction) { setSent(true); setOpen(false); setA({}); setComment(''); onDone?.(); } } catch { /* nothing shared */ }
        }} accessibilityRole="button">
          <Text style={ui.btnText}>Share feedback</Text>
        </Pressable>
        <Pressable style={ui.btn} onPress={() => { setOpen(false); onDone?.(); }} accessibilityRole="button"><Text style={ui.btnText}>Not now</Text></Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  q: { gap: 8 },
  tall: { minHeight: 80, textAlignVertical: 'top' },
});
