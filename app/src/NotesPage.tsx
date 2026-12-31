// The general notes on a deployment (N30, D98, `docs/mockups/n30.html` (not in the public copy)): beside the map on a phone,
// opened from the panel on a tablet. Newest first, each with when it was written. A note about
// one place goes on a mark instead. Typed by the crew only: never filled from a pager message (G5).
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Note } from './deployment.ts';
import { thing } from './tablet.ts';
import { themed } from './theme.ts';
import { when } from './time.ts';
import { Back, useLook } from './ui.tsx';

export function NotesPage({ notes, now, onAdd, onOpen, onBack, children }: {
  notes: readonly Note[]; now: number; onAdd: () => void; onOpen: (n: Note) => void;
  /** On a tablet, where there is no strip to go back with. */
  onBack?: () => void;
  /** What was just saved, with Undo. */
  children?: ReactNode;
}) {
  const { mode, ui } = useLook();
  const s = sheet(mode);
  return (
    <View style={s.all} testID="notes-page">
      <View style={s.top}>
        {onBack && <Back onPress={onBack} />}
        <Text style={ui.h2} accessibilityRole="header">Notes</Text>
        <Text style={ui.small}>For this deployment · on this {thing()} only</Text>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={s.list}>
        {!notes.length && <Text style={ui.body}>No notes yet. For a note about one place, tap its mark on the map.</Text>}
        {[...notes].reverse().sort((a, b) => b.at - a.at).map((n) => (
          <Pressable key={n.id} style={s.item} onPress={() => onOpen(n)} accessibilityRole="button" accessibilityLabel={`${n.text}. ${when(n.at, now)}`} accessibilityHint="Edit or delete it" testID={`note-${n.id}`}>
            <Text style={ui.body}>{n.text}</Text>
            <Text style={ui.small}>{when(n.at, now)}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <View style={s.foot}>
        {children}
        <Pressable style={[ui.btn, ui.main, { minHeight: 60 }]} onPress={onAdd} accessibilityRole="button"><Text style={[ui.btnText, ui.mainText]}>Add a note</Text></Pressable>
      </View>
    </View>
  );
}

const sheet = themed((c) => StyleSheet.create({
  all: { flex: 1, backgroundColor: c.page },
  top: { paddingHorizontal: 16, paddingBottom: 8, gap: 2 },
  list: { paddingHorizontal: 16, paddingBottom: 16 },
  item: { minHeight: 60, justifyContent: 'center', paddingVertical: 10, gap: 2, borderBottomWidth: 1, borderBottomColor: c.rule },
  foot: { borderTopWidth: 1, borderTopColor: c.rule, paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
}));
