// The Notes page on a deployment (N30, D98, B20, `docs/mockups/b20-notes.html` (not in the public copy)): pinned deployment
// brief at the top (radio channel, sector, strike team, relief), and a combined running log of
// notes and map marks below with an All / Notes only filter. Typed by the crew only: never filled
// from a pager message (G5).
import { type ReactNode, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { type Brief, BRIEF_KEYS, BRIEF_LABEL, BRIEF_LEN, type BriefKey, type Mark, markName, type Note } from './deployment.ts';
import { LILAC } from './MarkTag.tsx';
import { thing } from './tablet.ts';
import { font, palettes, themed } from './theme.ts';
import { when } from './time.ts';
import { Back, Choices, useLook } from './ui.tsx';

type Filter = 'all' | 'notes';
type LogEntry = { kind: 'note'; at: number; note: Note } | { kind: 'mark'; at: number; mark: Mark };

export function NotesPage({ notes, marks = [], brief, now, onAdd, onOpen, onMark, onBrief, onBack, children }: {
  notes: readonly Note[];
  marks?: readonly Mark[];
  brief?: Brief;
  now: number;
  onAdd: () => void;
  onOpen: (n: Note) => void;
  onMark?: (m: Mark) => void;
  onBrief?: (key: BriefKey, text: string) => void;
  /** On a tablet, where there is no strip to go back with. */
  onBack?: () => void;
  /** What was just saved, with Undo. */
  children?: ReactNode;
}) {
  const { mode, c, ui } = useLook();
  const s = sheet(mode);
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<{ key: BriefKey; text: string } | null>(null);

  const saveBrief = () => {
    if (!editing || !onBrief) return;
    onBrief(editing.key, editing.text);
    setEditing(null);
  };

  const entries: LogEntry[] = [
    ...notes.map((note): LogEntry => ({ kind: 'note', at: note.at, note })),
    ...(filter === 'all' ? marks.map((mark): LogEntry => ({ kind: 'mark', at: mark.at, mark })) : []),
  ].sort((a, b) => b.at - a.at);

  return (
    <View style={s.all} testID="notes-page">
      <View style={s.top}>
        {onBack && <Back onPress={onBack} />}
        <Text style={ui.h2} accessibilityRole="header">Notes</Text>
        <Text style={ui.small}>For this deployment, on this {thing()} only</Text>
        {marks.length > 0 && (
          <View style={s.filter}>
            <Choices of={[['all', 'All'], ['notes', 'Notes only']] as const} value={filter} onPick={setFilter} />
          </View>
        )}
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={s.list} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {onBrief && (
          <View style={s.briefWrap} testID="deployment-brief">
            <View style={s.briefGrid}>
              {BRIEF_KEYS.map((k) => {
                const val = brief?.[k];
                const active = editing?.key === k;
                return (
                  <Pressable key={k} style={[s.briefBox, active && s.briefActive]} onPress={() => setEditing(active ? null : { key: k, text: val ?? '' })}
                    accessibilityRole="button" accessibilityLabel={`${BRIEF_LABEL[k]}: ${val ?? 'not set'}. Edit`} testID={`brief-${k}`}>
                    <Text style={ui.small}>{BRIEF_LABEL[k]}</Text>
                    <Text style={val ? ui.name : ui.small} numberOfLines={1}>{val ?? 'Tap to set'}</Text>
                  </Pressable>
                );
              })}
            </View>
            {editing && (
              <View style={s.briefEdit} testID="brief-editor">
                <Text style={ui.name}>{BRIEF_LABEL[editing.key]}</Text>
                <TextInput style={ui.input} value={editing.text} onChangeText={(text) => setEditing({ ...editing, text })} maxLength={BRIEF_LEN} autoFocus
                  autoCorrect={false} autoComplete="off" importantForAutofill="no" returnKeyType="done" onSubmitEditing={saveBrief}
                  placeholder={`Enter ${BRIEF_LABEL[editing.key].toLowerCase()}`} placeholderTextColor={c.quiet} accessibilityLabel={BRIEF_LABEL[editing.key]} />
                <View style={s.briefBtns}>
                  <Pressable style={[ui.btn, s.grow]} onPress={() => setEditing(null)} accessibilityRole="button"><Text style={ui.btnText}>Cancel</Text></Pressable>
                  <Pressable style={[ui.btn, ui.main, s.grow]} onPress={saveBrief} accessibilityRole="button"><Text style={[ui.btnText, ui.mainText]}>Save</Text></Pressable>
                </View>
              </View>
            )}
          </View>
        )}
        {!entries.length && <Text style={ui.body}>No notes yet. For a note about one place, tap its mark on the map.</Text>}
        {entries.map((e) => (e.kind === 'note' ? (
          <Pressable key={`n-${e.note.id}`} style={s.item} onPress={() => onOpen(e.note)} accessibilityRole="button" accessibilityLabel={`${e.note.text}. ${when(e.note.at, now)}`} accessibilityHint="Edit or delete it" testID={`note-${e.note.id}`}>
            <Text style={ui.body}>{e.note.text}</Text>
            <Text style={ui.small}>{when(e.note.at, now)}</Text>
          </Pressable>
        ) : (
          <Pressable key={`m-${e.mark.id}`} style={s.item} onPress={() => onMark?.(e.mark)} accessibilityRole="button"
            accessibilityLabel={`${markName(e.mark)}${e.mark.note ? `. ${e.mark.note}` : ''}. ${when(e.mark.at, now)}. Show on map`} testID={`log-mark-${e.mark.id}`}>
            <View style={s.markRow}>
              <View style={s.markTag}><Text style={s.markTagText}>{markName(e.mark)}</Text></View>
              {!!e.mark.note && <Text style={[ui.body, { flex: 1 }]} numberOfLines={2}>{e.mark.note}</Text>}
            </View>
            <Text style={ui.small}>{when(e.mark.at, now)}, tap to show on map</Text>
          </Pressable>
        )))}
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
  top: { paddingHorizontal: 16, paddingBottom: 8, gap: 4, maxWidth: 640, width: '100%', alignSelf: 'center' },
  filter: { paddingTop: 4 },
  list: { paddingHorizontal: 16, paddingBottom: 16, maxWidth: 640, width: '100%', alignSelf: 'center' },
  briefWrap: { paddingTop: 6, paddingBottom: 10, gap: 8, borderBottomWidth: 1, borderBottomColor: c.rule },
  briefGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  briefBox: { flexBasis: '48%', flexGrow: 1, minHeight: 54, borderWidth: 1, borderColor: c.rule, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, justifyContent: 'center', gap: 2 },
  briefActive: { borderColor: c.ink, borderWidth: 2 },
  briefEdit: { gap: 8, paddingTop: 4 },
  briefBtns: { flexDirection: 'row', gap: 8 },
  grow: { flex: 1 },
  item: { minHeight: 60, justifyContent: 'center', paddingVertical: 10, gap: 2, borderBottomWidth: 1, borderBottomColor: c.rule },
  markRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  markTag: { backgroundColor: LILAC.recent, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 2 },
  markTagText: { color: palettes.night.page, fontFamily: font.bold, fontSize: 14, lineHeight: 18 },
  foot: { borderTopWidth: 1, borderTopColor: c.rule, paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
}));
