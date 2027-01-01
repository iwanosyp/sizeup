// The Job page (D21, D24, docs/job-card.md): a close map with the three nearest hydrants
// labelled, then one glance row each for water, roads, conditions and fires nearby, each
// opening in place to the whole of it. The map stays at the top; the rows scroll.
import { memo, type ReactNode, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Arrow, Conditions } from './Conditions.tsx';
import { overBorder } from './border.ts';
import { type Failed, firesLine, firesNear, type Line, type OnWay, powerCount, roadsLine, waterLine, wayIcon, wayLine, wayText, windLine, withGap } from './glance.ts';
import { type Gap, gapNote, gapWords } from './wayDistricts.ts';
import { age, feedState, type HotspotFeed, nearJob, satelliteName, within } from './hotspots.ts';
import { feedRead, type IncidentFeed, incidentMore, incidentWords } from './incidents.ts';
import { useForecast } from './weatherStore.ts';
import { CLOSE_H, JobMap } from './JobMap.tsx';
import { formatPoint, type Point } from './location.ts';
import { movedBy } from './check.ts';
import { type Job, sourceLabel } from './job.ts';
import type { You } from './nav/useDrive.ts';
import { showDistance } from './nav/route.ts';
import type { Picked } from './mapNotes.ts';
import { MenuButton } from './Pages.tsx';
import { Roads } from './Roads.tsx';
import type { RoadsState } from './roadsStore.ts';
import { RowIcon, type RowIconName } from './RowIcons.tsx';
import type { Marker } from './settings.ts';
import { font, themed } from './theme.ts';
import { ago, clock, when } from './time.ts';
import { Tick, useLook, Warning } from './ui.tsx';
import { HydrantRow, Water } from './Water.tsx';
import { type Tablet, useTablet } from './tablet.ts';
import { bearing, checkedText, metresBetween, type Ranked } from './water.ts';
import { leftOutLine } from './deployment.ts';
import { WarningIcon, WarningPage, whereFrom } from './WarningParts.tsx';
import { dangerDays, dangerLine, ratingColour } from './fireDanger.ts';
import { isWarning, listed, title as warningTitle, type Warning as VicWarning, warningsLine } from './warnings.ts';
import type { WarningsState } from './warningsStore.ts';
import type { WaterState } from './waterStore.ts';

type Props = {
  job: Job;
  /** Only while directions run: otherwise the bar under the page has the address (D95, U11). */
  title: { top: string; under: string | null } | null;
  point: Point; original: Point | null; now: number;
  water: WaterState; roads: RoadsState; hotspots: HotspotFeed | null; incidents?: IncidentFeed | null;
  /** VicEmergency's warnings (`docs/warnings-spec.md` (not in the public copy), On a job). */
  warnings?: WarningsState;
  you?: You | null; marker: Marker;
  /** What is on the way, while directions run, as the directions screen says it. */
  onWay: OnWay[];
  /** Districts on the way with no road data on the phone (X5). */
  gap?: Gap | null;
  /** Which feeds failed on their last try. */
  failed?: Failed;
  /** Near NSW or SA, by the job or the route (data points plan, step 4): the feeds stop at the line. */
  border?: string | null;
  /** The same for warnings, which are counted further out (NEAR_M). */
  warningsBorder?: string | null;
  /** What the route went round by itself, for the truck. */
  keptOff: string[];
  showMapped: boolean; onShowMapped: (on: boolean) => void;
  onDirections: (p: Point, name: string) => void;
  /** The hydrant tapped, on either map (D33). */
  picked: Picked | null; onPicked: (p: Picked | null) => void;
};

export function JobPage({ title, original, you, marker, picked, ...rest }: Props) {
  const { point, water, warnings, incidents = null, showMapped, onPicked } = rest, r = water.result;
  return (
    <View style={{ flex: 1 }}>
      {title && <Top title={title} />}
      <View style={{ height: CLOSE_H }}>
        <JobMap close point={point} start={null} original={original} hydrants={r?.hydrants ?? []} mapped={showMapped ? r?.mapped ?? [] : []}
          you={you} marker={marker} incidents={incidents} warnings={warnings ? warnings.feed : undefined} picked={picked} onPicked={onPicked} />
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 24 }}>
        <JobRows {...rest} />
      </ScrollView>
    </View>
  );
}

type RowsProps = Omit<Props, 'title' | 'original' | 'you' | 'marker' | 'picked'> & {
  /** In a tablet's panel (N27): water first with its hydrants listed, then the wind; two columns upright. */
  tab?: Tablet | null;
  /** How many hydrants the panel lists. */
  listed?: number;
};

/** Everything about the job, one row each. The Job page scrolls them; a tablet's panel has them beside the map. */
export const JobRows = memo(function JobRows({ job, point, now, water, roads, hotspots, incidents = null, warnings, border = null, warningsBorder = null, onWay, gap = null, keptOff, failed, showMapped, onShowMapped, onDirections, onPicked, tab = null, listed: count = 3 }: RowsProps) {
  const { mode, ui } = useLook();
  const s = sheet(mode);
  const wind = useForecast(point);
  const r = water.result;
  const way = onWay.length > 0 || keptOff.length > 0;
  // One road in (D74) leads the list while there is a route: it is the first thing the truck meets.
  const oneIn = way && roads.summary?.wayIn?.one ? roads.summary.wayIn.text : null;
  // D24: one row each, by what the crew reads next. All start closed, each with an icon and its answer, so water and the wind are higher up (D95, U1 and U6).
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const row = (key: string, label: string, icon: ReactNode, line: Line, children: () => ReactNode, alert = false, chips?: ReactNode) => (
    <Glance key={key} id={key} label={label} icon={icon} chips={chips} line={line} alert={alert} open={!!open[key]} onToggle={() => setOpen((o) => ({ ...o, [key]: !o[key] }))}>{open[key] ? children() : null}</Glance>
  );
  const pic = (name: RowIconName) => <RowIcon name={name} />;
  const [full, setFull] = useState<VicWarning | null>(null);
  const wl = warnings && overBorder(warningsLine(warnings.feed, !warnings.failed, point, now), 'Warnings', !!warningsBorder && !!warnings.feed);
  const near = warnings ? listed(warnings.feed, point, false).filter(isWarning).slice(0, 5) : [];
  // First when the job is inside one, otherwise after Conditions.
  const borderLine = (words: string | null) => words && <Text style={ui.small} selectable>{words}</Text>;
  const warningRow = wl && row('warnings', 'Warnings', near[0] ? <WarningIcon level={near[0].level} size={32} /> : pic('warning'), wl, () => (
    <>
      {borderLine(warningsBorder)}
      {near.map((w) => (
        <Pressable key={w.id} style={s.warning} onPress={() => setFull(w)} accessibilityRole="button" accessibilityLabel={`${warningTitle(w)}. ${w.places}. Full warning`}>
          <WarningIcon level={w.level} />
          <View style={{ flex: 1 }}>
            <Text style={ui.name} selectable>{warningTitle(w)}</Text>
            {!!w.places && <Text style={ui.body} selectable>{w.places}</Text>}
            <Text style={ui.small} selectable>{whereFrom(w, point, 'the job')}</Text>
          </View>
        </Pressable>
      ))}
      <Text style={ui.small} selectable>From VicEmergency, © State of Victoria (CC BY 3.0 AU). Tap one for its full wording. They can be late or missing: for warnings, check VicEmergency.</Text>
    </>
  ), wl.inside);
  const dl = warnings ? dangerLine(warnings.feed, point, now) : null;
  const dangerRow = dl && row('danger', 'Fire danger', pic('gauge'), { big: dl.big, small: dl.small, stop: null }, () => (
    <>
      {dangerDays(warnings!.feed, point, now).map((d) => (
        <View key={d.day} style={s.warning}>
          <View style={{ backgroundColor: ratingColour(d.rating).fill, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2, minWidth: 96 }}>
            <Text style={[ui.small, { color: ratingColour(d.rating).text, fontFamily: font.bold }]}>{d.rating ?? 'Not given'}</Text>
          </View>
          <Text style={[ui.body, { flex: 1 }]} selectable>{d.label}{d.tfb ? ', Total Fire Ban' : ''}</Text>
        </View>
      ))}
      <Text style={ui.small} selectable>Ratings and bans are CFA's, through VicEmergency. The district is from Vicmap's Total Fire Ban districts. For what a ban means, check CFA.</Text>
    </>
  ), dl.tfb || (dl.rating === 'EXTREME' || dl.rating === 'CATASTROPHIC'), (
    <>
      <View style={s.chips}>
        <View style={[s.chip, { backgroundColor: ratingColour(dl.rating).fill }]}><Text style={[ui.name, { color: ratingColour(dl.rating).text }]}>{dl.rating ?? 'Not given'}</Text></View>
        {dl.tfb && <View style={[s.chip, s.ban]}><Text style={[ui.name, s.banText]}>TOTAL FIRE BAN</Text></View>}
      </View>
      <Text style={s.small}>{dl.under}</Text>
    </>
  ));
  const wayTop = withGap(wayLine(onWay, keptOff, !!oneIn), gap && gapNote(gap)), lines = powerCount(onWay);
  const wayRow = wayTop && row('way', 'On the way', pic(wayIcon(wayTop.big)), wayTop, () => (
      <>
        {gap && <Text style={ui.body} selectable>{gapWords(gap)}</Text>}
        {oneIn && <Text style={ui.body} selectable>{oneIn}</Text>}
        {onWay.map((w, i) => (w.power && lines) ? null : w.quiet ? <Text key={`${i}${w.text}`} style={ui.body} selectable>{wayText(w)}</Text> : <Warning key={`${i}${w.text}`} stop>{wayText(w)}</Warning>)}
        {keptOff.map((t) => <Text key={t} style={ui.body}>{t}</Text>)}
        {lines && (
          <Pressable style={s.lines} onPress={() => setOpen((o) => ({ ...o, power: !o.power }))} accessibilityRole="button" accessibilityState={{ expanded: !!open.power }} accessibilityLabel={lines} testID="power-lines">
            <Text style={[ui.body, { flex: 1 }]}>{lines}</Text>
            <Chevron open={!!open.power} />
          </Pressable>
        )}
        {lines && open.power && onWay.filter((w) => w.power).map((w, i) => <Text key={`${i}${w.text}`} style={ui.body} selectable>{wayText(w)}</Text>)}
        <Text style={ui.small} selectable>These are in the order you reach them, on the route Sizeup is giving. They come from Vicmap Transport, the Department of Transport and Planning (DTP) and CFA. Boom gates, private gates and anything not reported won't show. Sizeup warns you of fires. It only goes around one if you tap Go around it.</Text>
      </>
    ), onWay.some((w) => !w.quiet));
  const waterBody = () => (
    <>
        <Water state={water} showMapped={showMapped} onDirections={onDirections} head={false} />
      <Pressable style={[ui.btn, s.row, showMapped && ui.on]} onPress={() => onShowMapped(!showMapped)} accessibilityRole="switch" accessibilityState={{ checked: showMapped }} accessibilityLabel="Unverified water: mapped tanks and dams">
        {showMapped && <Tick />}
        <Text style={[ui.btnText, showMapped && ui.onText]}>{showMapped ? 'Unverified water on the map' : 'Unverified water'}</Text>
      </Pressable>
      <Text style={ui.small} selectable>Mapped tanks and dams, never checked. They show with a dashed ring and the word Unverified, never numbered.</Text>
    </>
  );
  const near3 = r?.hydrants.slice(0, count) ?? [];
  const waterRow = tab && near3.length ? (
    <PanelWater key="water" list={near3} tab={tab} open={!!open.water} onToggle={() => setOpen((o) => ({ ...o, water: !o.water }))}
      onPick={(w, n) => onPicked({ point: w, n, line: metresBetween(point, w), bearing: bearing(point, w) })}
      notes={[r!.why, r!.left?.hydrants ? leftOutLine(r!.left.hydrants) : null].filter((t): t is string => !!t)}>{open.water ? waterBody() : null}</PanelWater>
  ) : row('water', 'Water', pic('water'), waterLine(r, water.busy, water.problem, showMapped), waterBody);
  const roadsRow = row('roads', 'Roads', pic('road'), overBorder(roadsLine(roads.summary, roads.closures, roads.fetched, roads.closureNote, now, roads.problem), 'Closures', !!border && !!roads.closures), () => <Roads state={roads} now={now} head={false} />);
  // The arrow points the way the wind blows, north up as the map above is. With no forecast, or next to no wind, there is none.
  const windIcon = wind.forecast && wind.forecast.now.speed >= 5 ? <Arrow from={wind.forecast.now.dir} size={30} /> : <View style={{ width: 30 }} />;
  const windRow = row('wind', 'Conditions', windIcon, windLine(wind.forecast, wind.busy, wind.problem, now), () => <Conditions point={point} now={now} head={false} state={wind} />);
  const fireRow = row('fires', 'Fires nearby now', pic('flame'), overBorder(firesLine(incidents, hotspots, point, now, failed), 'Incidents', !!border && !!incidents), () => {
    const fires = firesNear(incidents, point);
    return (
      <>
        {borderLine(border)}
        {fires.slice(0, 5).map((i) => {
          const w = incidentWords(i, point);
          return (
            <View key={i.id}>
              <Text style={ui.name} selectable>{w.name}{w.how ? `, ${w.how}` : ''}</Text>
              <Text style={ui.small} selectable>{w.where}</Text>
              {!!incidentMore(i, now) && <Text style={ui.small} selectable>{incidentMore(i, now)}</Text>}
            </View>
          );
        })}
        {incidents && <Text style={ui.small} selectable>{feedRead(incidents, now).text}</Text>}
        <Hotspots feed={hotspots} failed={!!failed?.hotspots} job={point} now={now} />
      </>
    );
  });
  // Where the pin is and how it was found (from the old This job page, D95, U10): for reading out over the radio, or checking.
  const moved = movedBy(job), how = moved >= 1 ? `Moved ${Math.round(moved)} m by you.` : job.match && job.match.level !== 'none' ? job.match.how : job.note;
  const found = (
    <View style={s.found} testID="found">
      <Text style={ui.name} selectable>{formatPoint(point)}</Text>
      {!!how && <Text style={ui.small} selectable>{how}</Text>}
      <Text style={ui.small} selectable>{sourceLabel[job.source]}, {clock(job.receivedAt)}, {ago(job.receivedAt, now)}</Text>
    </View>
  );
  const page = <WarningPage w={full} feed={warnings?.feed ?? null} now={now} onBack={() => setFull(null)} />;
  const inside = wl?.inside && warningRow, outside = wl && !wl.inside && warningRow;
  if (tab?.side) return <>{inside}{waterRow}{windRow}{roadsRow}{wayRow}{dangerRow}{outside}{fireRow}{found}{page}</>;
  if (tab) return (
    <View style={{ flexDirection: 'row' }}>
      <View style={{ flex: 1 }}>{inside}{waterRow}{wayRow}</View>
      <View style={[{ flex: 1 }, s.second]}>{windRow}{roadsRow}{dangerRow}{outside}{fireRow}{found}{page}</View>
    </View>
  );
  return <>{wayRow}{inside}{waterRow}{windRow}{dangerRow}{roadsRow}{outside}{fireRow}{found}{page}</>;
});

/** Water in a tablet's panel: the nearest hydrants themselves, each a tap from being ringed on the map, and the rest behind the arrow. Never unverified water (D8). */
function PanelWater({ list, notes, tab, open, onToggle, onPick, children }: { list: Ranked[]; notes: string[]; tab: Tablet; open: boolean; onToggle: () => void; onPick: (w: Ranked, n: number) => void; children: ReactNode }) {
  const { mode, ui } = useLook();
  const s = sheet(mode);
  const label = 'Water, nearest first'; // each row says by road or straight line: the two can be mixed
  const dates = [...new Set([...list].sort((a, b) => (a.verified ?? '').localeCompare(b.verified ?? '')).map((w) => checkedText(w.verified)).filter((t) => t !== null))];
  const checked = dates.length > 1 ? `${dates[0]} to ${dates[dates.length - 1].replace('checked ', '')}` : dates[0];
  return (
    <View style={s.glance}>
      <Pressable style={s.waterHead} onPress={onToggle} testID="glance-water" accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${label}. ${open ? 'Less' : 'More'} about the water`}>
        <Text style={[ui.small, { flex: 1 }]}>{label}</Text>
        <Chevron open={open} />
      </Pressable>
      {!open && (
        <View style={s.waterList} testID="panel-hydrants">
          {list.map((w, i) => <HydrantRow key={w.id} w={w} n={i + 1} size={tab.row} onPress={() => onPick(w, i + 1)} />)}
          {notes.map((t) => <Text key={t} style={ui.name}>{t}</Text>)}
          <Text style={ui.small}>{`Hydrants, Vicmap${checked ? `, ${checked}` : ''}`}</Text>
        </View>
      )}
      {open && <View style={s.glanceBody}>{children}</View>}
    </View>
  );
}

function Chevron({ open }: { open: boolean }) {
  const { c } = useLook();
  return (
    <Svg width={22} height={22} viewBox="0 0 22 22" accessibilityElementsHidden importantForAccessibility="no">
      <Path d={open ? 'M5 14 L11 8 L17 14' : 'M5 8 L11 14 L17 8'} stroke={c.quiet} strokeWidth={2.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** One glance row: a label, one big line and one small line; tapped, it opens in place (D24). */
function Glance({ id, label, icon, chips, line, alert, open, onToggle, children }: { id: string; label: string; icon: ReactNode; /** In place of the two lines: the fire danger's labels. */ chips?: ReactNode; line: Line; alert: boolean; open: boolean; onToggle: () => void; children: ReactNode }) {
  const { mode, ui } = useLook();
  const s = sheet(mode), tab = useTablet();
  return (
    <View style={s.glance}>
      <Pressable style={s.glanceHead} onPress={onToggle} testID={`glance-${id}`} accessibilityRole="button" accessibilityState={{ expanded: open }}
        accessibilityLabel={[label, line.big, line.stop, line.small].filter(Boolean).join('. ')}>
        {alert && <View style={s.alertBar} />}
        <View style={s.icon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{icon}</View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={ui.small}>{label}</Text>
          {chips ?? <>
          <Text style={[s.big, tab && { fontSize: tab.big, lineHeight: tab.big * 1.2 }]}>{line.big}</Text>
          {line.stop && <View style={[ui.stop, s.stop]}><Text style={ui.stopText}>{line.stop}</Text></View>}
          {line.small && <Text style={s.small}>{line.small}</Text>}
          </>}
        </View>
        <Chevron open={open} />
      </Pressable>
      {open && <View style={s.glanceBody}>{children}</View>}
    </View>
  );
}

/** The address, at the top of the job map and the Job page. */
/** onMenu: only where there is no strip, which has the menu (D46). */
export function Top({ title, onMenu }: { title: { top: string; under: string | null }; onMenu?: () => void }) {
  const { mode } = useLook();
  const s = sheet(mode), tab = useTablet();
  return (
    <View style={s.head}>
      <View style={s.line}>
        <View style={{ flex: 1 }}>
          <Text style={[s.address, tab && { fontSize: tab.address, lineHeight: tab.address * 1.2 }]} numberOfLines={2} accessibilityRole="header">{title.top}</Text>
          {title.under && <Text style={s.suburb}>{title.under}</Text>}
        </View>
        {onMenu && <MenuButton onPress={onMenu} />}
      </View>
    </View>
  );
}

/** Hotspots near the job, as estimates, with whether the feed can be trusted to be up to date. */
function Hotspots({ feed, failed, job, now }: { feed: HotspotFeed | null; failed: boolean; job: Point; now: number }) {
  const { ui } = useLook();
  const state = feedState(feed, now), { count, nearest: n } = nearJob(feed, job, now);
  return (
    <View style={ui.section}>
      <Text style={ui.h2}>Satellite hotspots</Text>
      {state === 'none' && <Text style={ui.body} selectable>{failed ? "Couldn't load. They show once the phone has signal." : 'Loading'}</Text>}
      {state === 'old' && <Text style={ui.body} selectable>Last loaded {ago(feed!.fetched, now)}. None are shown until they load again.</Text>}
      {state === 'stopped' && <Warning>No satellite hotspots have come in since {when(feed!.newest!, now)}. They may have stopped coming, so none are shown.</Warning>}
      {state === 'ok' && (count
        ? <Text style={ui.body} selectable>{count} within 5 km in the last 12 hours. Nearest {showDistance(n!.metres)} from the job: {satelliteName(n!.satellite)}, {age(now - n!.seen)}, {within(n!.accuracy)}.</Text>
        : <Text style={ui.body} selectable>None seen within 5 km in the last 12 hours.</Text>)}
      <Text style={ui.small} selectable>An estimate: a spot a satellite saw as hot. It can be hours old, or something else that is hot. Geoscience Australia says not to use hotspots for safety-of-life decisions.</Text>
    </View>
  );
}

const sheet = themed((c) => StyleSheet.create({
  warning: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', minHeight: 48 },
  head: { paddingHorizontal: 16, paddingVertical: 10, gap: 10 },
  line: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  address: { color: c.ink, fontFamily: font.bold, fontSize: 28, lineHeight: 34 },
  suburb: { color: c.ink, fontFamily: font.regular, fontSize: 19, lineHeight: 25 },
  row: { minHeight: 60, alignSelf: 'stretch', justifyContent: 'center' },
  glance: { borderTopWidth: 1, borderTopColor: c.rule },
  glanceHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, minHeight: 64 },
  found: { borderTopWidth: 1, borderTopColor: c.rule, paddingHorizontal: 16, paddingVertical: 12, gap: 2 },
  icon: { width: 32, alignItems: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingVertical: 2 },
  chip: { borderRadius: 4, paddingHorizontal: 8, paddingVertical: 2 },
  ban: { backgroundColor: c.ink },
  banText: { color: c.page },
  second: { borderLeftWidth: 1, borderLeftColor: c.rule },
  waterHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 48, marginBottom: -8 },
  waterList: { paddingHorizontal: 16, paddingBottom: 10 },
  lines: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  glanceBody: { paddingHorizontal: 16, paddingBottom: 16, gap: 12 },
  // At the edge, clear of the icons, so every row's words line up.
  alertBar: { position: 'absolute', left: 4, top: 10, bottom: 10, width: 6, borderRadius: 3, backgroundColor: c.magenta },
  big: { color: c.ink, fontFamily: font.bold, fontSize: 22, lineHeight: 28 },
  small: { color: c.ink, fontFamily: font.regular, fontSize: 17, lineHeight: 23 },
  stop: { alignSelf: 'flex-start', borderRadius: 4, paddingHorizontal: 8, paddingVertical: 2 },
}));
