// Warnings and incidents (`docs/warnings-spec.md` (not in the public copy), The list): one list in place of the Incidents
// map and Warnings pages. Within 30 km, or All Victoria; warnings first, then CFA's incidents.
// Measured to the nearest edge of an area, from the job, else the phone's position, else the
// member's area, and the heading says which. Under each heading, whose feed and when it was read.
// An empty list never reads as all clear.
import { useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { districts } from './basemap.ts';
import { nearBorder } from './border.ts';
import { type Incident, incidentMore, incidentWords } from './incidents.ts';
import type { IncidentsState } from './incidentsStore.ts';
import type { Point } from './location.ts';
import { IncidentTile } from './MapIcons.tsx';
import { metresBetween } from './nav/route.ts';
import { font, themed } from './theme.ts';
import { PageTop, useLook, Warning as Box } from './ui.tsx';
import { WarningIcon, WarningPage, whereFrom } from './WarningParts.tsx';
import { dayTime, listed, NEAR_M, readWords, stateWords, title, VICEMERGENCY_URL, type Warning } from './warnings.ts';
import { useWarnings, type WarningsState } from './warningsStore.ts';
import { useIncidents } from './incidentsStore.ts';

/** Rows of each kind at most: the rest are on VicEmergency. */
const ROWS = 60;

export function WarningsList({ from, fromName, warnings, incidents, now, onBack, back }: {
  from: Point | null;
  /** "the job", "you", "your area". */
  fromName: string;
  warnings: WarningsState; incidents: IncidentsState; now: number; onBack: () => void; back?: string;
}) {
  const { mode, ui } = useLook();
  const s = sheet(mode);
  const [all, setAll] = useState(!from);
  const [full, setFull] = useState<Warning | null>(null);
  const f = warnings.feed;
  const near = listed(f, from, all || !from);
  const state = stateWords(f, warnings.reading, near, now);
  const incs: (Incident & { m: number })[] = (incidents.feed?.items ?? []).map((i) => ({ ...i, m: from ? metresBetween(from, i) : 0 }))
    .filter((i) => all || !from || i.m <= NEAR_M).sort((a, b) => a.m - b.m);
  const tab = (on: boolean, text: string, onPress: () => void) => (
    <Pressable style={[s.tab, on && s.tabOn]} onPress={onPress} accessibilityRole="tab" accessibilityState={{ selected: on }}>
      <Text style={[ui.btnText, on && s.tabOnText]}>{text}</Text>
    </Pressable>
  );
  const border = useMemo(() => !!from && !!nearBorder(districts, from, NEAR_M), [from?.lat, from?.lon]); // eslint-disable-line react-hooks/exhaustive-deps
  const heading = all || !from ? 'All Victoria' : `Within 30 km of ${fromName}`;

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={ui.page} testID="warnings-list">
      <PageTop title="Warnings and incidents" onBack={onBack} back={back} />
      {from && <View style={s.tabs} accessibilityRole="tablist">{tab(!all, 'Within 30 km', () => setAll(false))}{tab(all, 'All Victoria', () => setAll(true))}</View>}

      {border && !all && <Text style={ui.body} selectable>Warnings and incidents over the border may be missing.</Text>}

      <View style={s.group}>
        <Text style={ui.h2} accessibilityRole="header">Warnings</Text>
        <Text style={ui.small} selectable>{`${heading}.${f ? ` VicEmergency, ${readWords(f, now)}.` : ''}`}</Text>
        {state.none ? (
          <>
            <Box>{state.line}</Box>
            <Pressable style={ui.btn} onPress={() => Linking.openURL(VICEMERGENCY_URL).catch(() => {})} accessibilityRole="link"><Text style={ui.btnText}>Open VicEmergency</Text></Pressable>
          </>
        ) : !near.length ? (
          <>
            <Text style={ui.body} selectable>{state.line}</Text>
            <Text style={ui.body} selectable>There can be a fire before there is a warning. Check VicEmergency.</Text>
          </>
        ) : near.slice(0, ROWS).map((w) => (
          <Pressable key={w.id} style={s.row} onPress={() => setFull(w)} accessibilityRole="button" accessibilityLabel={`${title(w)}. ${w.places}`}>
            <WarningIcon level={w.level} />
            <View style={{ flex: 1 }}>
              <Text style={ui.body}><Text style={s.name}>{title(w)}</Text></Text>
              {!!w.places && <Text style={ui.body} numberOfLines={2}>{w.places}</Text>}
              <Text style={ui.detail}>{[whereFrom(w, from, fromName), `updated ${dayTime(w.updated, now)}`].filter(Boolean).join(' · ')}</Text>
            </View>
          </Pressable>
        ))}
        {near.length > ROWS && <Text style={ui.small} selectable>{near.length - ROWS} more on VicEmergency.</Text>}
        {!!f?.unreadable && <Text style={ui.small} selectable>{f.unreadable} more on VicEmergency that Sizeup can't show.</Text>}
        {f && warnings.failed && <Text style={ui.small} selectable>Couldn't load VicEmergency just now. There may be no signal. Showing the last copy.</Text>}
      </View>

      <View style={s.group}>
        <Text style={ui.h2} accessibilityRole="header">CFA incidents</Text>
        <Text style={ui.small} selectable>{`${heading}. `}{incidents.feed ? `CFA, loaded ${dayTime(incidents.feed.fetched, now)}.` : incidents.failed ? "Couldn't load CFA's incidents. There may be no signal." : "Loading CFA's incidents..."}</Text>
        {incidents.feed && !incs.length && <Text style={ui.body} selectable>No CFA incidents loaded{all || !from ? '' : ' within 30 km'}.</Text>}
        {incs.slice(0, ROWS).map((i) => {
          const w = incidentWords(i, from ?? i, now);
          return (
            <View key={i.id} style={s.row} accessible accessibilityLabel={`${w.name}, ${w.how}. ${from ? w.where : ''}${incidentMore(i, now) ? `. ${incidentMore(i, now)}` : ''}`}>
              <View style={{ marginTop: 1 }}><IncidentTile i={i} list /></View>
              <View style={{ flex: 1 }}>
                <Text style={ui.body}><Text style={s.name}>{w.name}</Text>{w.how ? `, ${w.how}` : ''}</Text>
                {from && <Text style={ui.detail}>{w.where.replace('at the job', fromName === 'the job' ? 'at the job' : 'here')}</Text>}
                {!!incidentMore(i, now) && <Text style={ui.detail}>{incidentMore(i, now)}</Text>}
              </View>
            </View>
          );
        })}
        {incs.length > ROWS && <Text style={ui.small} selectable>{incs.length - ROWS} more on the map.</Text>}
      </View>

      <Text style={ui.small} selectable>Warnings: VicEmergency, © State of Victoria, Australia (CC BY 3.0 AU). They can be late or missing. Incidents: CFA (CC BY 4.0), in its own words, points only.</Text>
      <WarningPage w={full} feed={f} now={now} onBack={() => setFull(null)} />
    </ScrollView>
  );
}

const sheet = themed((c) => StyleSheet.create({
  group: { gap: 10 },
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', minHeight: 48, paddingVertical: 4 },
  name: { fontFamily: font.bold },
  tabs: { flexDirection: 'row', borderWidth: 1, borderColor: c.ink, borderRadius: 8, overflow: 'hidden' },
  tab: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: c.ink },
  tabOnText: { color: c.page },
}));

/** The list on its own, from the address screen's line (D71): it reads both feeds itself. */
export function WarningsListPage({ from, fromName, now, onBack }: { from: Point | null; fromName: string; now: number; onBack: () => void }) {
  const warnings = useWarnings(true), incidents = useIncidents(true);
  return <WarningsList from={from} fromName={fromName} warnings={warnings} incidents={incidents} now={now} onBack={onBack} />;
}
