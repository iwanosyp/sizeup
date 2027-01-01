// Typing something short on a deployment (N30, D98, `docs/mockups/n30.html` (not in the public copy)): the name of an Other
// mark, a note on a mark, or a general note. The box and its buttons are at the top, so the
// keyboard never covers them. What is typed is only kept by Save, and stays here if that fails.
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { NOT_SAVED } from './deploymentStore.ts';
import { themed } from './theme.ts';
import { useLook, Warning } from './ui.tsx';

/** Under every box for a note. */
export const LEAVE_OUT = 'Leave out names and patient details.';

type Props = {
  title: string;
  under: string;
  start?: string;
  max: number;
  /** Several lines for a note, one for a name. */
  lines: number;
  label: string;
  placeholder: string;
  hint: string;
  /** Names to tap instead of typing. */
  picks?: string[];
  save?: string;
  /** An empty box can be saved: that takes a mark's note off. */
  empty?: boolean;
  failed?: boolean;
  onSave: (text: string) => void;
  onCancel: () => void;
  onDelete?: () => void;
};

export function WriteScreen({ title, under, start = '', max, lines, label, placeholder, hint, picks = [], save = 'Save', empty = false, failed = false, onSave, onCancel, onDelete }: Props) {
  const { mode, c, ui } = useLook();
  const s = sheet(mode);
  const [text, setText] = useState(start);
  const ok = empty || !!text.trim();
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={[ui.page, { gap: 12 }]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets testID="write">
      <View style={{ gap: 2 }}>
        <Text style={ui.h2} accessibilityRole="header">{title}</Text>
        <Text style={ui.small}>{under}</Text>
      </View>
      {failed && <Warning stop>{NOT_SAVED}</Warning>}
      {picks.length > 0 && (
        <View style={ui.buttons}>
          {picks.map((p) => (
            <Pressable key={p} style={ui.btn} onPress={() => onSave(p)} accessibilityRole="button"><Text style={ui.btnText}>{p}</Text></Pressable>
          ))}
        </View>
      )}
      <TextInput style={[ui.input, lines > 1 && s.tall]} value={text} onChangeText={setText} maxLength={max} multiline={lines > 1} autoFocus={!picks.length}
        autoComplete="off" importantForAutofill="no" autoCapitalize="sentences" accessibilityLabel={label} placeholder={placeholder} placeholderTextColor={c.quiet}
        {...(lines === 1 && { returnKeyType: 'done' as const, onSubmitEditing: () => { if (ok) onSave(text); } })} />
      <Text style={ui.small}>{hint}</Text>
      <View style={s.row}>
        <Pressable style={[ui.btn, s.grow]} onPress={onCancel} accessibilityRole="button"><Text style={ui.btnText}>Cancel</Text></Pressable>
        <Pressable style={[ui.btn, ui.main, s.grow, !ok && s.off]} disabled={!ok} onPress={() => onSave(text)} accessibilityRole="button" accessibilityState={{ disabled: !ok }}><Text style={[ui.btnText, ui.mainText]}>{save}</Text></Pressable>
      </View>
      {onDelete && <Pressable style={ui.btn} onPress={onDelete} accessibilityRole="button"><Text style={ui.btnText}>Delete note</Text></Pressable>}
    </ScrollView>
  );
}

const sheet = themed(() => StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  grow: { flex: 1, minHeight: 60 },
  off: { opacity: 0.5 },
  tall: { minHeight: 104, textAlignVertical: 'top' },
}));
