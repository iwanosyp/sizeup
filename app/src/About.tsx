// Sources and about (D121): a short page that says what Sizeup is, what it can't do and what stays on the
// device, then a row for each longer page. The pages have the website's names and words (about.ts,
// policy.ts, sources.ts), so nothing is said twice in two ways.
import { type ReactNode, useEffect, useState } from 'react';
import { BackHandler, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ABOUT_PAGES, type AboutPage, aboutPage, CANT, CHANGED, DOWNLOADS, HOW_DOWNLOADS, HOW_FIRST, HOW_PARTS, ON_SITE, ownPage, STAYS, WHAT, WHO_PARTS } from './about.ts';
import { TEST_BUILD, VERSION } from './feedback.ts';
import { type HotspotFeed } from './hotspots.ts';
import { CFA_URL } from './incidents.ts';
import { type Job, usable } from './job.ts';
import { useOpenKey } from './openKey.ts';
import { PRIVACY_LEAD, PRIVACY_PARTS, runs, SECURITY_LEAD, SECURITY_PARTS, type Section, SECURITY_URL } from './policy.ts';
import { ago as since } from './roads.ts';
import type { RoadsState } from './roadsStore.ts';
import { PRIVACY_URL, VICEMERGENCY_URL, WARNINGS } from './safety.ts';
import { SOURCES } from './sources.ts';
import { font, themed } from './theme.ts';
import { ago, clock } from './time.ts';
import { PageTop, useLook } from './ui.tsx';

/** What is on the screen for this job, for Sources and licences. */
export type Live = {
  job: Job; water: string | null; roads: RoadsState;
  firesAt: number | null; hotspots: HotspotFeed | null; forecastAt: number | null;
};

/** For each source, what this job's screen is using, with its date. */
function liveLines(l: Live, now: number): Record<string, string> {
  const m = l.job.match, pack = l.water, r = l.roads;
  // "District 13 map, 2026-12-24".
  const maps = pack?.replace(/^District/, 'the District');
  const used = [
    usable(m) && m!.source ? `Address: ${m!.source}` : null,
    pack ? `Water: ${pack}` : null,
    r.source ? `Roads: ${r.source}` : null,
  ].filter(Boolean).join(' · ');
  return {
    'Map': maps ? `This job uses ${maps}.` : '',
    'Addresses, water points and roads': used ? `This job: ${used}.` : '',
    'Directions and driving distances': maps ? `This job uses ${maps}.` : '',
    'Weather': `This job: ${l.forecastAt ? `forecast from ${clock(l.forecastAt)}, ${ago(l.forecastAt, now)}` : 'no forecast yet'}.`,
    'Road closures': `This job: ${r.fetched ? `loaded ${since(now - r.fetched)}` : 'not loaded yet'}.`,
    'Satellite hotspots': `This job: ${l.hotspots ? `loaded ${clock(l.hotspots.fetched)}, ${ago(l.hotspots.fetched, now)}` : 'not loaded yet'}.`,
    'CFA incidents': `This job: ${l.firesAt ? `loaded ${clock(l.firesAt)}, ${ago(l.firesAt, now)}` : 'not loaded yet'}.`,
  };
}

const open = (u: string) => { Linking.openURL(u).catch(() => {}); };

/** Words from about.ts or policy.ts: bold and links drawn, and a link to a page the app has opens it here. */
function Words({ t, onPage }: { t: string; onPage?: (p: AboutPage) => void }) {
  const { ui } = useLook();
  const go = (u: string) => { const own = ownPage(u); if (own && onPage) onPage(own); else open(u); };
  return (
    <Text style={ui.body} selectable>{runs(t).map((r, i) => r.url
      ? <Text key={i} style={ui.linkText} onPress={() => go(r.url!)} accessibilityRole="link">{r.text}</Text>
      : r.bold ? <Text key={i} style={{ fontFamily: font.bold }}>{r.text}</Text> : r.text)}</Text>
  );
}

/** A heading and what is under it. `children` go after the first paragraph. */
function Part({ part, onPage, children }: { part: Section; onPage?: (p: AboutPage) => void; children?: ReactNode }) {
  const { mode, ui } = useLook();
  const s = sheet(mode);
  return (
    <View style={ui.section}>
      <Text style={ui.h2} accessibilityRole="header">{part.h}</Text>
      {part.p.map((t, i) => [
        Array.isArray(t)
          ? <View key={i} style={s.group}>{t.map((li, j) => <View key={j} style={s.point}><Text style={ui.body}>•</Text><View style={{ flex: 1 }}><Words t={li} onPage={onPage} /></View></View>)}</View>
          : <Words key={i} t={t} onPage={onPage} />,
        i === 0 && children ? <View key="after" style={s.after}>{children}</View> : null,
      ])}
    </View>
  );
}

export function Sources({ now, live = null, onBack, back }: { now: number; live?: Live | null; onBack: () => void; back?: string }) {
  const { mode, ui } = useLook();
  const s = sheet(mode);
  const [at, setAt] = useState<AboutPage | null>(null);
  const openKey = useOpenKey();
  useEffect(() => {
    if (!at) return;
    const h = BackHandler.addEventListener('hardwareBackPress', () => { setAt(null); return true; });
    return () => h.remove();
  }, [at]);
  if (at === 'privacy' || at === 'security') return <Policy key={at} kind={at} onBack={() => setAt(null)} />;
  if (at) return <Longer key={at} id={at} now={now} live={live} onPage={setAt} onBack={() => setAt(null)} />;
  const row = (name: string, under: string, onPress: () => void, role: 'button' | 'link' = 'button') => (
    <Pressable key={name} style={s.row} onPress={onPress} accessibilityRole={role} accessibilityLabel={`${name}. ${under}`}>
      <Text style={ui.name}>{name}</Text>
      <Text style={ui.small}>{under}</Text>
    </Pressable>
  );
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={ui.page}>
      <PageTop title="Sources and about" onBack={onBack} back={back} />
      <Text style={ui.body} selectable>{WHAT}</Text>
      <Text style={ui.name} selectable>{WARNINGS}</Text>
      <Pressable style={ui.btn} onPress={() => open(VICEMERGENCY_URL)} accessibilityRole="link">
        <Text style={ui.btnText}>Open VicEmergency</Text>
      </Pressable>
      <Part part={CANT} />
      <Part part={STAYS} onPage={setAt} />
      <View style={s.rows}>
        {ABOUT_PAGES.map((p) => row(p.name, p.about, () => setAt(p.id)))}
        {openKey && row('What the icons mean', 'The icons and lines on the maps.', openKey)}
        {ON_SITE.map(([name, url]) => row(name, 'On sizeup.au', () => open(url), 'link'))}
      </View>
      <Text style={ui.small} selectable>Sizeup {VERSION}{TEST_BUILD ? ', test build' : ''}. Free and open source (MIT licence).</Text>
    </ScrollView>
  );
}

/** How Sizeup works, Sources and licences, and Who makes Sizeup. */
function Longer({ id, now, live, onPage, onBack }: { id: 'how' | 'data' | 'about'; now: number; live: Live | null; onPage: (p: AboutPage) => void; onBack: () => void }) {
  const { mode, ui } = useLook();
  const s = sheet(mode);
  const lines = live ? liveLines(live, now) : {};
  const { name, lead } = aboutPage(id);
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={ui.page}>
      <PageTop title={name} onBack={onBack} back="Back to Sources" />
      <Text style={ui.name} selectable>{lead}</Text>
      {id === 'how' && (
        <>
          <Words t={HOW_FIRST} />
          <Part part={HOW_DOWNLOADS} onPage={onPage}>
            {DOWNLOADS.map(([what, from, often, when]) => (
              <View key={what} style={s.item} accessible accessibilityLabel={`${what}. From ${from}. ${often}. ${when}.`}>
                <Text style={ui.name} selectable>{what}</Text>
                <Text style={ui.detail} selectable>From {from}</Text>
                <Text style={ui.detail} selectable>{often}. {when}.</Text>
              </View>
            ))}
          </Part>
          {HOW_PARTS.map((p) => <Part key={p.h} part={p} onPage={onPage} />)}
        </>
      )}
      {id === 'about' && WHO_PARTS.map((p) => <Part key={p.h} part={p} onPage={onPage} />)}
      {id === 'data' && (
        <>
          {SOURCES.map(([what, from]) => (
            <View key={what} style={s.item}>
              <Text style={ui.name} selectable>{what}</Text>
              {/* With a job open, the date of what is on its screen. */}
              {!!lines[what] && <Text style={ui.detail} selectable>{lines[what]}</Text>}
              <Text style={ui.body} selectable>{from}</Text>
            </View>
          ))}
          <Text style={ui.body} selectable>{CHANGED}</Text>
          <Pressable style={ui.link} onPress={() => open(CFA_URL)} accessibilityRole="link"><Text style={ui.linkText}>CFA incidents and warnings</Text></Pressable>
        </>
      )}
    </ScrollView>
  );
}

/** The privacy policy or the security page, the same words as on sizeup.au (F3). The first-launch notice opens them too. */
export function Policy({ kind, onBack, back = 'Back to Sources' }: { kind: 'privacy' | 'security'; onBack: () => void; back?: string }) {
  const { ui } = useLook();
  const privacy = kind === 'privacy';
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={ui.page}>
      <PageTop title={aboutPage(kind).name} onBack={onBack} back={back} />
      <Text style={ui.name} selectable>{privacy ? PRIVACY_LEAD : SECURITY_LEAD}</Text>
      {(privacy ? PRIVACY_PARTS : SECURITY_PARTS).map((p) => <Part key={p.h} part={p} />)}
      <Pressable style={ui.link} onPress={() => open(privacy ? PRIVACY_URL : SECURITY_URL)} accessibilityRole="link">
        <Text style={ui.linkText}>{privacy ? 'Privacy policy on sizeup.au' : 'Security on sizeup.au'}</Text>
      </Pressable>
    </ScrollView>
  );
}

const sheet = themed((c) => StyleSheet.create({
  group: { gap: 8 },
  point: { flexDirection: 'row', gap: 8 },
  after: { gap: 12 },
  item: { borderTopWidth: 1, borderTopColor: c.rule, paddingTop: 10, gap: 2 },
  rows: { marginTop: 8, borderBottomWidth: 1, borderBottomColor: c.rule },
  row: { minHeight: 60, justifyContent: 'center', borderTopWidth: 1, borderTopColor: c.rule, paddingVertical: 10, gap: 2 },
}));
