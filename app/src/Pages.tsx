// The pages of a job (D21, docs/pages-wind-map.md): the menu and its
// pages: This job, and Sources and about. The Job page is JobPage.tsx; Settings is its own screen.
import type { ReactNode } from 'react';
import { Image, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { movedBy } from './check.ts';
import { TEST_BUILD, VERSION } from './feedback.ts';
import { SOURCES } from './sources.ts';
import { type HotspotFeed } from './hotspots.ts';
import { CFA_URL } from './incidents.ts';
import { type Job, sourceLabel, usable } from './job.ts';
import { ICON_NAMES, Tile } from './MapIcons.tsx';
import { formatPoint } from './location.ts';
import { ago as since } from './roads.ts';
import { ROAD_IMAGES } from './RoadMarksLayer.tsx';
import type { RoadsState } from './roadsStore.ts';
import { ROUND, RoundButton } from './MapStack.tsx';
import { BROWSER_PRIVACY, CHECK, LIMITS, NOT_WARNINGS, PAGE_TEXT, PRIVACY, PRIVACY_URL, SHORT, UNOFFICIAL, VICEMERGENCY_URL } from './safety.ts';
import { font, themed } from './theme.ts';
import { ago, clock } from './time.ts';
import { useLook } from './ui.tsx';

/** The map (the job map, or directions) and the Job page. PageStrip.tsx swaps them. */
export type Page = 'drive' | 'job';
/** What is open over the job: the menu, or one of its pages. */
export type MenuPage = 'menu' | 'incidents' | 'warnings' | 'job' | 'settings' | 'sources' | 'feedback'
  /** Sources and about, opened from Settings: Back goes to Settings. */
  | 'about';

/** Three bars, drawn rather than a character so every phone shows them. */
export function MenuButton({ onPress, style }: { onPress: () => void; style?: object }) {
  const { mode, c, ui } = useLook();
  const s = sheet(mode);
  return (
    <Pressable style={[ui.btn, s.menuBtn, style]} onPress={onPress} accessibilityRole="button" accessibilityLabel="Menu">
      <View style={s.bars} pointerEvents="none">{[0, 1, 2].map((i) => <View key={i} style={[s.bar, { backgroundColor: c.ink }]} />)}</View>
    </Pressable>
  );
}

const ROWS: [MenuPage, string, string][] = [
  ['incidents', 'Incidents map', 'Live CFA incidents near the job'],
  ['warnings', 'Warnings', 'Near the job'],
  ['job', 'This job', 'Move the point'],
  ['settings', 'Settings', 'Truck, wind arrows, look'],
  ['sources', 'Sources and about', 'Where each thing comes from'],
];

/** The menu: one row for each page, with a line under it. Close goes back to the page it came from. */
/** placed: the job has a point, so there is somewhere for the incidents map to open on. */
/** onClose: only where the strip and its bars aren't there to close it. onFinish asks first (D24). */
export function Menu({ onOpen, onClose, onFinish, placed = true }: { onOpen: (p: MenuPage) => void; onClose?: () => void; onFinish: () => void; placed?: boolean }) {
  const { mode, ui } = useLook();
  const s = sheet(mode);
  const rows = (TEST_BUILD ? [...ROWS, ['feedback', 'How did it go?', 'Test group'] as [MenuPage, string, string]] : ROWS).filter(([p]) => placed || p !== 'incidents');
  return (
    <View style={{ flex: 1 }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={[ui.page, { paddingBottom: 12 + ROUND + 24 }]}>
        <Text style={ui.h1} accessibilityRole="header">Menu</Text>
        <Text style={ui.name}>{SHORT}</Text>
        {rows.map(([p, name, under]) => (
          <Pressable key={p} style={s.row} onPress={() => onOpen(p)} accessibilityRole="button" accessibilityLabel={`${name}. ${under}`}>
            <Text style={ui.name}>{name}</Text>
            <Text style={ui.small}>{under}</Text>
          </Pressable>
        ))}
        <Pressable style={s.row} onPress={onFinish} accessibilityRole="button" accessibilityLabel="Finish job. Asks first">
          <Text style={ui.name}>Finish job</Text>
          <Text style={ui.small}>Asks first</Text>
        </Pressable>
      </ScrollView>
      {onClose && <RoundButton icon="close" label="Close" onPress={onClose} style={{ position: 'absolute', left: 12, bottom: 12 }} testID="menu-close" />}
    </View>
  );
}

/** The top of a menu page: Back to the menu, and its name. */
export function PageTop({ title, onBack, back = 'Back' }: { title: string; onBack: () => void; back?: string }) {
  const { ui } = useLook();
  return (
    <>
      <Pressable onPress={onBack} accessibilityRole="button" style={ui.link}><Text style={ui.linkText}>{back}</Text></Pressable>
      <Text style={ui.h1} accessibilityRole="header">{title}</Text>
    </>
  );
}

/** Warnings (D21): they come from VicEmergency, whose feed has no terms we can use yet (D34). Until then, this says so. */
export function Warnings({ onBack }: { onBack: () => void }) {
  const { ui } = useLook();
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={ui.page}>
      <PageTop title="Warnings" onBack={onBack} />
      <Text style={ui.body}>Warnings come from VicEmergency. Sizeup can't show them yet. Check VicEmergency.</Text>
      <Pressable style={ui.btn} onPress={() => Linking.openURL(VICEMERGENCY_URL).catch(() => {})} accessibilityRole="link">
        <Text style={ui.btnText}>Open VicEmergency</Text>
      </Pressable>
      <Text style={ui.small}>{NOT_WARNINGS}</Text>
    </ScrollView>
  );
}

/** This job: the point, how it was found, and moving it. */
export function ThisJob({ job, now, onBack, onMove, onReset }: { job: Job; now: number; onBack: () => void; onMove: () => void; onReset: () => void }) {
  const { mode, ui } = useLook();
  const s = sheet(mode);
  const { point, match: m } = job;
  const moved = movedBy(job);
  const row = (text: string, onPress: () => void) => (
    <Pressable style={[ui.btn, s.big]} onPress={onPress} accessibilityRole="button" accessibilityLabel={text}><Text style={ui.btnText}>{text}</Text></Pressable>
  );
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={ui.page}>
      <PageTop title="This job" onBack={onBack} />
      <View style={s.group}>
        {row(point ? 'Move the point' : 'Place the point', onMove)}
        {moved >= 1 && row('Put the point back', onReset)}
        {point && <Text style={ui.address} selectable>{formatPoint(point)}</Text>}
        <Text style={ui.detail}>{sourceLabel[job.source]} · {clock(job.receivedAt)} · {ago(job.receivedAt, now)}</Text>
        {moved >= 1 ? <Text style={ui.body}>Moved {Math.round(moved)} m by you.</Text> : m && m.level !== 'none' ? <Text style={ui.body}>{m.how}</Text> : job.note ? <Text style={ui.body}>{job.note}</Text> : null}
      </View>
    </ScrollView>
  );
}

/** What is on the screen for this job, for Sources and about. */
export type Live = {
  job: Job; water: string | null; roads: RoadsState;
  firesAt: number | null; hotspots: HotspotFeed | null; forecastAt: number | null;
};

/** The key to the road marks (N22). */
const ROAD_NAMES: [keyof typeof ROAD_IMAGES, string][] = [['road-closed', 'Road closed'], ['road-hazard', 'Hazard, not closed'], ['road-height', 'Height limit'], ['road-load', 'Load limit'], ['road-ford', 'Ford']];

/** For each source, what this job's screen is using, with its date. */
function liveLines(l: Live, now: number): Record<string, string> {
  const m = l.job.match, pack = l.water, r = l.roads;
  const used = [
    usable(m) && m!.source ? `Address: ${m!.source}` : null,
    pack ? `Water: ${pack}` : null,
    r.source ? `Roads: ${r.source}` : null,
  ].filter(Boolean).join(' · ');
  return {
    'Map': pack ? `This job: the ${pack.replace(/^District/, 'district')}.` : '',
    'Addresses, water points and roads': used ? `This job: ${used}.` : '',
    'Directions and driving distances': pack ? `This job: ${pack}.` : '',
    'Weather': `This job: ${l.forecastAt ? `forecast from ${clock(l.forecastAt)}, ${ago(l.forecastAt, now)}` : 'no forecast yet'}.`,
    'Road closures': `This job: ${r.fetched ? `updated ${since(now - r.fetched)}` : 'not fetched yet'}.`,
    'Satellite hotspots': `This job: ${l.hotspots ? `read ${clock(l.hotspots.fetched)}, ${ago(l.hotspots.fetched, now)}` : 'not read yet'}.`,
    'CFA incidents': `This job: ${l.firesAt ? `read ${clock(l.firesAt)}, ${ago(l.firesAt, now)}` : 'read while a job is open'}.`,
  };
}

/** Sources and about: where each thing comes from, what Sizeup is and isn't, and what leaves the phone. */
export function Sources({ now, live = null, onBack, back }: { now: number; live?: Live | null; onBack: () => void; back?: string }) {
  const { mode, ui } = useLook();
  const s = sheet(mode);
  const lines = live ? liveLines(live, now) : {};
  const item = (what: string, children: ReactNode) => <View key={what} style={s.item}><Text style={ui.name}>{what}</Text>{children}</View>;
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={ui.page}>
      <PageTop title="Sources and about" onBack={onBack} back={back} />

      <View style={ui.section}>
        <Text style={ui.h2}>Where the information comes from</Text>
        {SOURCES.map(([what, from]) => item(what, <>
          <Text style={ui.body}>{from}</Text>
          {!!lines[what] && <Text style={ui.detail}>{lines[what]}</Text>}
        </>))}
        <View style={s.item} accessible accessibilityLabel={`Incident icons: ${ICON_NAMES.map(([, n]) => n).join(', ')}. Filled while going, an outline once under control or contained.`}>
          <Text style={ui.name}>Incident icons</Text>
          <View style={s.icons}>
            {ICON_NAMES.map(([g, n]) => <View key={g} style={s.icon}><Tile g={g} /><Text style={ui.detail}>{n}</Text></View>)}
          </View>
          <View style={s.icons}>
            <View style={s.icon}><Tile g="fire" /><Text style={ui.detail}>Going</Text></View>
            <View style={s.icon}><Tile g="fire" held /><Text style={ui.detail}>Under control or contained</Text></View>
            <View style={s.icon}><Tile g="fire" big /><Text style={ui.detail}>Large</Text></View>
          </View>
        </View>
        <View style={s.item} accessible accessibilityLabel={`Road marks: ${ROAD_NAMES.map(([, n]) => n).join(', ')}.`}>
          <Text style={ui.name}>Road marks</Text>
          <View style={s.icons}>
            {ROAD_NAMES.map(([k, n]) => <View key={k} style={s.icon}><Image source={ROAD_IMAGES[k]} style={{ width: 30, height: 30 }} /><Text style={ui.detail}>{n}</Text></View>)}
          </View>
        </View>
        <Pressable style={ui.link} onPress={() => Linking.openURL(CFA_URL).catch(() => {})} accessibilityRole="link"><Text style={ui.linkText}>CFA incidents and warnings</Text></Pressable>
      </View>

      <View style={ui.section}>
        <Text style={ui.h2}>What Sizeup is</Text>
        <Text style={ui.name}>{UNOFFICIAL}</Text>
        <Text style={ui.name}>{NOT_WARNINGS}</Text>
        <Text style={ui.body}>{CHECK}</Text>
        {/* The rest of the first-launch disclaimer, always here (D23). */}
        <Text style={ui.body}>{LIMITS}</Text>
        <Text style={ui.body}>{PAGE_TEXT}</Text>
        <Pressable style={ui.btn} onPress={() => Linking.openURL(VICEMERGENCY_URL).catch(() => {})} accessibilityRole="link">
          <Text style={ui.btnText}>Open VicEmergency</Text>
        </Pressable>
      </View>

      <View style={ui.section}>
        <Text style={ui.h2}>What leaves this phone</Text>
        {[...PRIVACY, ...(Platform.OS === 'web' ? [BROWSER_PRIVACY] : [])].map((p) => item(p.what, <Text style={ui.body}>{p.detail}</Text>))}
        <Text style={ui.small}>No accounts, no tracking, no ads.</Text>
        <Pressable style={ui.link} onPress={() => Linking.openURL(PRIVACY_URL).catch(() => {})} accessibilityRole="link"><Text style={ui.linkText}>Privacy policy, sizeup.au/privacy</Text></Pressable>
      </View>
      <Text style={ui.small}>Sizeup {VERSION}{TEST_BUILD ? ', test build' : ''}. Free and open source (MIT licence).</Text>
    </ScrollView>
  );
}

const sheet = themed((c) => StyleSheet.create({
  icons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 4 },
  icon: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: '45%' },
  menuBtn: { width: 56, paddingHorizontal: 0 },
  bars: { gap: 5, width: 24 },
  bar: { height: 3, borderRadius: 1.5 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  row: { minHeight: 60, justifyContent: 'center', borderTopWidth: 1, borderTopColor: c.rule, paddingVertical: 8, gap: 2 },
  big: { minHeight: 60, alignSelf: 'stretch' },
  group: { gap: 8 },
  item: { gap: 2 },
  what: { fontFamily: font.bold },
}));
