// "Your area": pick the locality your brigade covers, so a road name found in
// several places puts the nearest first.
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { nice } from './job.ts';
import { font, themed } from './theme.ts';
import { thing } from './tablet.ts';
import { PageTop, Tick, useLook } from './ui.tsx';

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
        <PageTop title="Your area" onBack={onCancel} />
        <Text style={ui.body}>Places near here are listed first.</Text>
        {current && <Pressable style={ui.link} onPress={() => onPick(null)} accessibilityRole="button" accessibilityLabel="Clear your area"><Text style={ui.linkText}>Clear {nice(current)}</Text></Pressable>}
        <TextInput style={ui.input} value={filter} onChangeText={setFilter} placeholder="Search suburbs and towns" placeholderTextColor={c.quiet} accessibilityLabel="Search suburbs and towns" autoCapitalize="characters" />
      </View>
      <ScrollView contentContainerStyle={s.list} keyboardShouldPersistTaps="handled">
        {shown.map((a) => (
          <Pressable key={a} style={[s.place, a === current && ui.on]} onPress={() => onPick(a)} accessibilityRole="button" accessibilityState={{ selected: a === current }}>
            {a === current && <Tick />}
            <Text style={[s.rowText, a === current && ui.onText]}>{nice(a)}</Text>
          </Pressable>
        ))}
        {!shown.length && <Text style={[ui.body, s.empty]}>{areas.length ? `No suburb or town by that name in the maps on this ${thing()}.` : 'Suburbs and towns come with the offline maps. Download your district first, in Offline maps.'}</Text>}
      </ScrollView>
    </View>
  );
}

const styles = themed((c) => StyleSheet.create({
  top: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, gap: 8, maxWidth: 640, width: '100%', alignSelf: 'center' },
  list: { paddingBottom: 16, maxWidth: 640, width: '100%', alignSelf: 'center' },
  empty: { paddingHorizontal: 16, paddingTop: 8 },
  place: { minHeight: 52, paddingHorizontal: 16, borderTopWidth: 1, borderTopColor: c.rule, flexDirection: 'row', gap: 10, alignItems: 'center' },
  rowText: { color: c.ink, fontFamily: font.regular, fontSize: 17 },
}));
