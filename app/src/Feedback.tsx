// "How did it go?", for the test group (roadmap N7, B21, D124): opens after Finish job,
// and in the menu. Pre-fills an email to support@sizeup.au; optional unticked job summary
// shows the exact lines before sending. Pager text is never included (G5).
import { useState } from 'react';
import { Linking, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { type Answers, FEEDBACK_EMAIL, feedbackMailUrl, feedbackText, type JobSummary, QUESTIONS, summaryLines, TEST_BUILD } from './feedback.ts';
import { PageTop, Tick, useLook } from './ui.tsx';

/** startOpen: opened automatically after Finish job or from the menu, with onDone to close it. */
export function Feedback({ startOpen = false, summary = null, onDone }: { startOpen?: boolean; summary?: JobSummary | null; onDone?: () => void } = {}) {
  const { c, ui } = useLook();
  const [open, setOpen] = useState(startOpen);
  const [a, setA] = useState<Answers>({});
  const [comment, setComment] = useState('');
  const [include, setInclude] = useState(false);
  const [sent, setSent] = useState(false);
  if (!TEST_BUILD) return null;
  if (!open) {
    return (
      <Pressable style={ui.btn} onPress={() => setOpen(true)} accessibilityRole="button">
        <Text style={ui.btnText}>{sent ? 'Feedback ready to send. Thank you.' : 'How did it go? (test group)'}</Text>
      </Pressable>
    );
  }
  const preview = summary ? summaryLines(summary) : [];
  const send = async () => {
    const body = feedbackText(a, comment, include ? summary : null);
    let ok = false;
    try {
      await Linking.openURL(feedbackMailUrl(body));
      ok = true;
    } catch {
      try {
        const r = await Share.share({ message: body });
        ok = r.action !== Share.dismissedAction;
      } catch { /* nothing sent */ }
    }
    if (ok) { setSent(true); setOpen(false); setA({}); setComment(''); setInclude(false); onDone?.(); }
  };
  return (
    <View style={ui.section}>
      {startOpen && onDone ? <PageTop title="How did it go?" onBack={() => { setOpen(false); onDone(); }} /> : <Text style={ui.h2} accessibilityRole="header">How did it go?</Text>}
      <Text style={ui.small}>Opens an email to {FEEDBACK_EMAIL} for you to check and send. Nothing about the job goes unless you tick the box below. Pager messages are never included.</Text>
      {QUESTIONS.map((q) => (
        <View key={q.key} style={s.q} accessibilityRole="radiogroup" accessibilityLabel={q.ask}>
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
      {summary && (
        <View style={s.q}>
          <Pressable style={s.checkRow} onPress={() => setInclude(!include)} accessibilityRole="checkbox" accessibilityState={{ checked: include }} testID="feedback-include">
            <View style={[s.box, { borderColor: c.rule }, include && ui.on]}>{include && <Tick />}</View>
            <Text style={[ui.body, { flex: 1 }]}>Include route and job summary</Text>
          </Pressable>
          {include && (
            <View style={[s.preview, { borderColor: c.rule }]} testID="feedback-preview">
              <Text style={ui.small}>Added to your email:</Text>
              {preview.map((line) => <Text key={line} style={ui.small}>{line}</Text>)}
            </View>
          )}
        </View>
      )}
      <View style={ui.buttons}>
        <Pressable style={ui.btn} onPress={() => { setOpen(false); onDone?.(); }} accessibilityRole="button"><Text style={ui.btnText}>Not now</Text></Pressable>
        <Pressable style={[ui.btn, ui.main]} onPress={send} accessibilityRole="button">
          <Text style={[ui.btnText, ui.mainText]}>Email feedback</Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  q: { gap: 8 },
  tall: { minHeight: 80, textAlignVertical: 'top' },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  box: { width: 24, height: 24, borderRadius: 4, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  preview: { borderWidth: 1, borderRadius: 4, padding: 10, gap: 2 },
});
