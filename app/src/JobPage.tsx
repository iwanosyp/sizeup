// The Job page (D21, D24, docs/job-card.md): a close map with the three nearest hydrants
// labelled, then one glance row each for water, roads, conditions and fires nearby, each
// opening in place to the whole of it. The map stays at the top; the rows scroll.
import { type ReactNode, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Conditions } from './Conditions.tsx';
import { firesLine, firesNear, type Line, roadsLine, waterLine, windLine } from './glance.ts';
import { age, feedState, type HotspotFeed, nearJob, satelliteName, within } from './hotspots.ts';
import { feedRead, type IncidentFeed, incidentWords } from './incidents.ts';
import { useForecast } from './weatherStore.ts';
import { CLOSE_H, JobMap } from './JobMap.tsx';
import { MapStack, ROUND, type StackItem } from './MapStack.tsx';
import type { Point } from './location.ts';
import type { You } from './nav/useDrive.ts';
import { showDistance } from './nav/route.ts';
import type { Picked } from './mapNotes.ts';
import { MenuButton } from './Pages.tsx';
import { Roads } from './Roads.tsx';
import type { RoadsState } from './roadsStore.ts';
import type { Marker } from './settings.ts';
import { font, themed } from './theme.ts';
import { ago, when } from './time.ts';
import { Tick, useLook, Warning } from './ui.tsx';
import { Water } from './Water.tsx';
import type { WaterState } from './waterStore.ts';

type Props = {
  title: { top: string; under: string | null };
  point: Point; original: Point | null; now: number;
  water: WaterState; roads: RoadsState; hotspots: HotspotFeed | null; incidents?: IncidentFeed | null;
  you?: You | null; marker: Marker;
  /** What is on the way, while directions run, as the directions screen says it. */
  onWay: string[];
  /** What the route went round by itself, for the truck. */
  keptOff: string[];
  showMapped: boolean; onShowMapped: (on: boolean) => void;
  onDirections: (p: Point, name: string) => void;
  /** The hydrant tapped, on either map (D33). */
  picked: Picked | null; onPicked: (p: Picked | null) => void;
  /** The actions, bottom left, the same as on the map (D33). */
  stack: StackItem[];
};

export function JobPage({ title, point, original, now, water, roads, hotspots, incidents = null, you, marker, onWay, keptOff, showMapped, onShowMapped, onDirections, picked, onPicked, stack }: Props) {
  const { mode, ui } = useLook();
  const s = sheet(mode);
  const wind = useForecast(point);
  const r = water.result;
  const way = onWay.length > 0 || keptOff.length > 0;
  // D24: one row each, water first; the rest by what the crew reads next. Water starts open.
  const [open, setOpen] = useState<Record<string, boolean>>({ water: true, way: true });
  const row = (key: string, label: string, line: Line, children: ReactNode, alert = false) => (
    <Glance key={key} id={key} label={label} line={line} alert={alert} open={!!open[key]} onToggle={() => setOpen((o) => ({ ...o, [key]: !o[key] }))}>{children}</Glance>
  );
  const fires = firesNear(incidents, point);
  return (
    <View style={{ flex: 1 }}>
      <Top title={title} />
      <View style={{ height: CLOSE_H }}>
        <JobMap close point={point} start={null} original={original} hydrants={r?.hydrants ?? []} mapped={showMapped ? r?.mapped ?? [] : []}
          you={you} marker={marker} incidents={incidents} picked={picked} onPicked={onPicked} />
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 12 + ROUND + 24 }}>
        {way && row('way', 'On the way', { big: onWay[0] ?? keptOff[0], small: onWay.length + keptOff.length > 1 ? `${onWay.length + keptOff.length - 1} more` : null }, (
          <>
            {onWay.map((t) => <Warning key={t} stop>{t}</Warning>)}
            {keptOff.map((t) => <Text key={t} style={ui.body}>{t}</Text>)}
            <Text style={ui.small}>On the route Sizeup is giving, from Vicmap Transport, DTP's closures and CFA's incidents. Fires are flagged, never gone around unless you tap Go around it.</Text>
          </>
        ), onWay.length > 0)}
        {row('water', 'Water', waterLine(r, water.busy, water.problem, showMapped), (
          <>
            <Water state={water} showMapped={showMapped} onDirections={onDirections} head={false} />
            <Pressable style={[ui.btn, s.row, showMapped && ui.on]} onPress={() => onShowMapped(!showMapped)} accessibilityRole="switch" accessibilityState={{ checked: showMapped }} accessibilityLabel="Unverified water: mapped tanks and dams">
              {showMapped && <Tick />}
              <Text style={[ui.btnText, showMapped && ui.onText]}>{showMapped ? 'Unverified water on the map' : 'Unverified water'}</Text>
            </Pressable>
            <Text style={ui.small}>Mapped tanks and dams, never checked. They show with a dashed ring and the word Unverified, never numbered.</Text>
          </>
        ))}
        {row('roads', 'Roads', roadsLine(roads.summary, roads.closures, roads.fetched, roads.closureNote, now), <Roads state={roads} now={now} head={false} />)}
        {row('wind', 'Conditions', windLine(wind.forecast, wind.busy, wind.problem, now), <Conditions point={point} now={now} head={false} state={wind} />)}
        {row('fires', 'Fires nearby now', firesLine(incidents, hotspots, point, now), (
          <>
            {fires.slice(0, 5).map((i) => {
              const w = incidentWords(i, point);
              return (
                <View key={i.id}>
                  <Text style={ui.name}>{w.name}{w.how ? `, ${w.how}` : ''}</Text>
                  <Text style={ui.small}>{w.where}</Text>
                </View>
              );
            })}
            {incidents && <Text style={ui.small}>{feedRead(incidents, now).text}</Text>}
            <Hotspots feed={hotspots} job={point} now={now} />
          </>
        ))}
      </ScrollView>
      {/* The same button, spot and actions as on the map (D33). */}
      <MapStack items={stack} />
    </View>
  );
}

/** One glance row: a label, one big line and one small line; tapped, it opens in place (D24). */
function Glance({ id, label, line, alert, open, onToggle, children }: { id: string; label: string; line: Line; alert: boolean; open: boolean; onToggle: () => void; children: ReactNode }) {
  const { mode, c, ui } = useLook();
  const s = sheet(mode);
  return (
    <View style={s.glance}>
      <Pressable style={s.glanceHead} onPress={onToggle} testID={`glance-${id}`} accessibilityRole="button" accessibilityState={{ expanded: open }}
        accessibilityLabel={[label, line.big, line.stop, line.small].filter(Boolean).join('. ')}>
        {alert && <View style={s.alertBar} />}
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={ui.small}>{label}</Text>
          <Text style={s.big}>{line.big}</Text>
          {line.stop && <View style={[ui.stop, s.stop]}><Text style={ui.stopText}>{line.stop}</Text></View>}
          {line.small && <Text style={s.small}>{line.small}</Text>}
        </View>
        <Svg width={22} height={22} viewBox="0 0 22 22" accessibilityElementsHidden importantForAccessibility="no">
          <Path d={open ? 'M5 14 L11 8 L17 14' : 'M5 8 L11 14 L17 8'} stroke={c.quiet} strokeWidth={2.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      </Pressable>
      {open && <View style={s.glanceBody}>{children}</View>}
    </View>
  );
}

/** The address, at the top of the job map and the Job page. */
/** onMenu: only where there is no stack or round Menu button on the screen (D23). */
export function Top({ title, onMenu }: { title: { top: string; under: string | null }; onMenu?: () => void }) {
  const { mode } = useLook();
  const s = sheet(mode);
  return (
    <View style={s.head}>
      <View style={s.line}>
        <View style={{ flex: 1 }}>
          <Text style={s.address} numberOfLines={2} accessibilityRole="header">{title.top}</Text>
          {title.under && <Text style={s.suburb}>{title.under}</Text>}
        </View>
        {onMenu && <MenuButton onPress={onMenu} />}
      </View>
    </View>
  );
}

/** Hotspots near the job, as estimates, with whether the feed can be trusted to be up to date. */
function Hotspots({ feed, job, now }: { feed: HotspotFeed | null; job: Point; now: number }) {
  const { ui } = useLook();
  const state = feedState(feed, now), { count, nearest: n } = nearJob(feed, job, now);
  return (
    <View style={ui.section}>
      <Text style={ui.h2}>Satellite hotspots</Text>
      {state === 'none' && <Text style={ui.body}>Not read yet. They show once the phone has signal.</Text>}
      {state === 'old' && <Text style={ui.body}>Last read {ago(feed!.fetched, now)}. None shown until they can be read again.</Text>}
      {state === 'stopped' && <Warning>The hotspot feed hasn't loaded anything since {when(feed!.newest!, now)}. It may have stopped, so none are shown.</Warning>}
      {state === 'ok' && (count
        ? <Text style={ui.body}>{count} within 5 km in the last 12 hours. Nearest {showDistance(n!.metres)} from the job: {satelliteName(n!.satellite)}, {age(now - n!.seen)}, {within(n!.accuracy)}.</Text>
        : <Text style={ui.body}>None seen within 5 km in the last 12 hours.</Text>)}
      <Text style={ui.small}>An estimate: a spot a satellite saw as hot. It can be hours old, or something else that is hot. Geoscience Australia says not to use hotspots for safety-of-life decisions.</Text>
    </View>
  );
}

const sheet = themed((c) => StyleSheet.create({
  head: { paddingHorizontal: 16, paddingVertical: 10, gap: 10 },
  line: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  address: { color: c.ink, fontFamily: font.bold, fontSize: 28, lineHeight: 34 },
  suburb: { color: c.ink, fontFamily: font.regular, fontSize: 19, lineHeight: 25 },
  row: { minHeight: 60, alignSelf: 'stretch', justifyContent: 'center' },
  glance: { borderTopWidth: 1, borderTopColor: c.rule },
  glanceHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, minHeight: 64 },
  glanceBody: { paddingHorizontal: 16, paddingBottom: 16, gap: 12 },
  alertBar: { width: 6, alignSelf: 'stretch', borderRadius: 3, backgroundColor: c.magenta },
  big: { color: c.ink, fontFamily: font.bold, fontSize: 22, lineHeight: 28 },
  small: { color: c.ink, fontFamily: font.regular, fontSize: 17, lineHeight: 23 },
  stop: { alignSelf: 'flex-start', borderRadius: 4, paddingHorizontal: 8, paddingVertical: 2 },
}));
