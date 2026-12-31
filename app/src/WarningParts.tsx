// A warning tapped on a map (the strip), its full wording (Full warning), and its triangle in a
// list (`docs/warnings-spec.md` (not in the public copy)). VicEmergency's own words are in quote marks or shown whole and
// unchanged; Sizeup never shortens or picks a sentence out of them, and never adds advice.
import { Image, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Point } from './location.ts';
import { showDistance } from './nav/route.ts';
import { themed } from './theme.ts';
import { PageTop, useLook } from './ui.tsx';
import { compass } from './weather.ts';
import { bearing } from './water.ts';
import { dayTime, inside, metresTo, readWords, title, VICEMERGENCY_URL, type Warning, type WarningFeed } from './warnings.ts';

const ICONS: Record<string, number> = {
  'Emergency Warning': require('../assets/warning/ew.png'), 'Watch and Act': require('../assets/warning/wa.png'),
  'Advice': require('../assets/warning/adv.png'), 'Community Update': require('../assets/warning/cu.png'),
};
export const WarningIcon = ({ level, size = 24 }: { level: string; size?: number }) => (
  <Image source={ICONS[level] ?? require('../assets/warning/other.png')} style={{ width: size, height: size }} accessibilityIgnoresInvertColors />
);

/** VicEmergency's own page for a warning, where it has one. */
export const warningUrl = (w: Warning) => (/^\d+$/.test(w.id) ? `${VICEMERGENCY_URL}#!/warning/${w.id}/moreinfo` : VICEMERGENCY_URL);

/** How far, from where: "Inside it", "2.3 km SE of the job", or nothing with no point. */
export function whereFrom(w: Warning, from: Point | null, name: string): string {
  if (!from) return '';
  if (inside(from, w)) return name === 'you' ? 'You are inside it' : `${name[0].toUpperCase()}${name.slice(1)} is inside it`;
  const m = metresTo(from, w);
  if (!Number.isFinite(m)) return w.parts.length ? '' : 'No area given';
  const dir = w.at ? ` ${compass(bearing(from, w.at))}` : '';
  return `Edge ${showDistance(m)}${dir} of ${name}`;
}

/** "VicEmergency, updated 14:05, read 14:12". */
export const sourceLine = (w: Warning, f: WarningFeed, now: number) => `VicEmergency, updated ${dayTime(w.updated, now)}, ${readWords(f, now)}`;

/** The strip at the bottom of a map, for a tapped warning. */
export function WarningStrip({ w, feed, from, fromName, now, more, onNext, onFull, onClose, under }: {
  w: Warning; feed: WarningFeed; from: Point | null; fromName: string; now: number;
  /** How many more are under the finger. */ more: number; onNext: () => void; onFull: () => void; onClose: () => void;
  /** A line under it, such as the spot on the map from the menu. */ under?: React.ReactNode;
}) {
  const { mode, ui } = useLook();
  const s = sheet(mode);
  const where = whereFrom(w, from, fromName);
  return (
    <View style={s.strip} accessibilityLiveRegion="polite" testID="warning-strip">
      <View style={s.head}>
        <WarningIcon level={w.level} size={28} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={ui.name} selectable>{title(w)}</Text>
          {w.action && <Text style={ui.body} selectable>To the public: "{w.action}"</Text>}
          {!!w.places && <Text style={ui.body} numberOfLines={3} selectable>{w.places}</Text>}
          {!!where && <Text style={ui.body} selectable>{where}</Text>}
          <Text style={ui.small} selectable>{sourceLine(w, feed, now)}</Text>
        </View>
      </View>
      {under}
      <View style={s.buttons}>
        <Pressable style={[ui.btn, s.grow]} onPress={onFull} accessibilityRole="button"><Text style={ui.btnText}>Full warning</Text></Pressable>
        {more > 0 && <Pressable style={[ui.btn, s.grow]} onPress={onNext} accessibilityRole="button"><Text style={ui.btnText}>{more} more here</Text></Pressable>}
        <Pressable style={[ui.btn, s.grow]} onPress={onClose} accessibilityRole="button"><Text style={ui.btnText}>Close</Text></Pressable>
      </View>
    </View>
  );
}

/** Full warning: VicEmergency's text whole and unchanged, its times, and Open VicEmergency. Works with no signal once read. */
export function WarningPage({ w, feed, now, onBack }: { w: Warning | null; feed: WarningFeed | null; now: number; onBack: () => void }) {
  const { c, ui } = useLook();
  return (
    <Modal visible={!!w && !!feed} onRequestClose={onBack} animationType="none">
      {w && feed && (
        <ScrollView style={{ flex: 1, backgroundColor: c.page }} contentContainerStyle={ui.page} testID="warning-page">
          <PageTop title="Full warning" onBack={onBack} />
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <WarningIcon level={w.level} size={32} />
            <Text style={[ui.h2, { flex: 1 }]} selectable>{title(w)}</Text>
          </View>
          <Text style={ui.small} selectable>{sourceLine(w, feed, now)}. In VicEmergency's own words, unchanged.</Text>
          <Text style={ui.body} selectable>{w.text || 'VicEmergency gave no wording for this one. Open it on VicEmergency.'}</Text>
          <Pressable style={ui.btn} onPress={() => Linking.openURL(warningUrl(w)).catch(() => {})} accessibilityRole="link"><Text style={ui.btnText}>Open VicEmergency</Text></Pressable>
          <Text style={ui.small} selectable>VicEmergency warnings, © State of Victoria, Australia (CC BY 3.0 AU), under EMV's Emergency data notice.</Text>
        </ScrollView>
      )}
    </Modal>
  );
}

const sheet = themed((c) => StyleSheet.create({
  strip: { alignSelf: 'stretch', backgroundColor: c.page, borderTopWidth: 1, borderTopColor: c.rule, paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
  head: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  buttons: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  grow: { flexGrow: 1 },
}));
