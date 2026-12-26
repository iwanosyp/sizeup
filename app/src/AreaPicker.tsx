// "Your area": pick the locality your brigade covers, so a road name found in
// several places puts the nearest first.
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { nice } from './job.ts';
import { font, themed } from './theme.ts';
import { Tick, useLook } from './ui.tsx';

type Props = {
  areas: string[];
  current: string | null;
  onPick: (area: string | null) => void;
  onCancel: () => void;
};

export function AreaPicker({ areas, current, onPick, onCancel }: Props) {
  const { mode, c, ui } = useLook();
  const s = styles(mode);
  const [filter, setFilter] = useState('');
  const shown = useMemo(() => {
    const f = filter.trim().toUpperCase();
    return f ? areas.filter((a) => a.includes(f)) : areas;
  }, [areas, filter]);
  return (
    <View style={{ flex: 1 }}>
      <View style={s.top}>
        <Text style={ui.h1}>Your area</Text>
        <Text style={ui.body}>Pick the locality your brigade covers. When a road name is in several places, Sizeup puts the nearest first. Kept on this phone only.</Text>
        <TextInput style={ui.input} value={filter} onChangeText={setFilter} placeholder="Search localities" placeholderTextColor={c.quiet} accessibilityLabel="Search localities" autoCapitalize="characters" />
      </View>
      <ScrollView contentContainerStyle={s.list} keyboardShouldPersistTaps="handled">
        {shown.map((a) => (
          <Pressable key={a} style={[s.place, a === current && ui.on]} onPress={() => onPick(a)} accessibilityRole="button" accessibilityState={{ selected: a === current }}>
            {a === current && <Tick />}
            <Text style={[s.rowText, a === current && ui.onText]}>{nice(a)}</Text>
          </Pressable>
        ))}
        {!shown.length && <Text style={ui.body}>No locality by that name in this area's data.</Text>}
      </ScrollView>
      <View style={s.bottom}>
        {current && (
          <Pressable style={[ui.btn, s.grow]} onPress={() => onPick(null)} accessibilityRole="button"><Text style={ui.btnText}>Clear</Text></Pressable>
        )}
        <Pressable style={[ui.btn, s.grow]} onPress={onCancel} accessibilityRole="button"><Text style={ui.btnText}>Back</Text></Pressable>
      </View>
    </View>
  );
}

const styles = themed((c) => StyleSheet.create({
  top: { padding: 16, gap: 12 },
  list: { paddingBottom: 16 },
  place: { minHeight: 52, paddingHorizontal: 16, borderTopWidth: 1, borderTopColor: c.rule, flexDirection: 'row', gap: 10, alignItems: 'center' },
  rowText: { color: c.ink, fontFamily: font.regular, fontSize: 17 },
  bottom: { flexDirection: 'row', gap: 8, padding: 16, borderTopWidth: 1, borderTopColor: c.rule },
  grow: { flex: 1 },
}));
