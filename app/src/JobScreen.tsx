// The job: the address, the map with everything on it, and one main action
// (docs/directions-first.md, Job map and Check the point). Go and Directions open the
// directions screen. The Job page slides in beside it (D33, PageStrip.tsx) and the menu goes
// over both, so the map and directions keep their place. The bar and the strip stay put below.
import { useKeepAwake } from 'expo-keep-awake';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { checkPoint } from './check.ts';
import { Directions, DirectionsBar, left, minutes } from './Directions.tsx';
import { type Job, nice } from './job.ts';
import { JobMap, NUMBERED } from './JobMap.tsx';
import { formatPoint, googleMapsUrl, type Point } from './location.ts';
import { accessNote, type Picked, strip, waterNote } from './mapNotes.ts';
import type { StackItem } from './MapStack.tsx';
import { Feedback } from './Feedback.tsx';
import { JobPage, Top } from './JobPage.tsx';
import { IncidentsMap } from './IncidentsMap.tsx';
import { FadeIn } from './Motion.tsx';
import { PageStrip, Slid, STRIP_H, useSlide } from './PageStrip.tsx';
import { Menu, type MenuPage, type Page, Sources, ThisJob, Warnings } from './Pages.tsx';
import { useDrive } from './nav/useDrive.ts';
import { type Start, usePlan } from './nav/usePlan.ts';
import { showDistance } from './nav/route.ts';
import { ahead, type Block, blockText } from './nav/way.ts';
import { closureMarks, limitMarks, markWords, withRoute } from './roadMarks.ts';
import { CLOSURES_MS, CLOSURES_STALE_MS } from './roads.ts';
import { useOnWay, useRoads } from './roadsStore.ts';
import type { Marker, View as ViewKind } from './settings.ts';
import type { Truck } from './truck.ts';
import { firesOn } from './incidents.ts';
import { useIncidents } from './incidentsStore.ts';
import { dist } from './water.ts';
import { useHotspots } from './hotspotsStore.ts';
import { hotspotsOn } from './hotspots.ts';
import { font, themed } from './theme.ts';
import { useLook, Warning } from './ui.tsx';
import { useWater } from './waterStore.ts';
import { useForecast } from './weatherStore.ts';
import { WindBox } from './WindBox.tsx';

type Props = {
  job: Job;
  now: number;
  /** Move or place the point. */
  onMove: () => void;
  onReset: () => void;
  onAddress: (a: string) => void;
  /** Look again for one of the other places that fit. */
  onPick: (text: string) => void;
  onFinish: () => void;
  /** Ask Finish this job? first (D24), from the menu. */
  onFinishAsk?: () => void;
  /** The map or the Job page (D21, D33). */
  page?: Page;
  onPage?: (p: Page) => void;
  /** The menu, or one of its pages, over the job; null when closed. */
  menu?: MenuPage | null;
  onMenu?: (m: MenuPage | null) => void;
  /** Settings, drawn by the app, with Back to the menu and a way to Sources and about. */
  settings?: (back: () => void, sources: () => void) => ReactNode;
  /** The directions map: ahead or overhead (D21). */
  view?: ViewKind;
  onView?: (v: ViewKind) => void;
  /** The directions screen is asked for. It shows once there is a route. */
  driving: boolean;
  onDriving: (on: boolean) => void;
  /** The directions screen has gone up or down, for the Back button. */
  onShowing?: (up: boolean) => void;
  marker: Marker;
  sound: boolean;
  onSound: (on: boolean) => void;
  /** The Wind arrows switch (D21): the wind box turns them on and off. */
  arrows?: boolean;
  onArrows?: (on: boolean) => void;
  /** The Topo switch (D36). */
  topo?: boolean;
  onTopo?: (on: boolean) => void;
  /** The Road hazards and Limits and fords switches (N22): on again for every new job. */
  hazards?: boolean;
  onHazards?: (on: boolean) => void;
  limits?: boolean;
  onLimits?: (on: boolean) => void;
  /** Limits it can't use are kept off by themselves (D18). */
  truck?: Truck | null;
  /** Where the way is shown from when the phone gives no position (D54): the station, or a start chosen for this job. */
  from?: Start | null;
  onStart?: () => void;
};


/** Keeps the screen on. */
function Awake() { useKeepAwake(); return null; }

/** "12 High Street, Drysdale" as the street and the suburb. */
export function heading(job: Job): { top: string; under: string | null } {
  const m = job.match;
  if (m && m.level !== 'none' && (m.level !== 'locality' || !job.point)) {
    const full = nice(m.label), i = full.lastIndexOf(', ');
    return i < 0 ? { top: full, under: null } : { top: full.slice(0, i), under: full.slice(i + 2) };
  }
  if (job.point) return { top: job.title === 'Job' && job.source === 'map' ? 'Picked on the map' : job.title, under: formatPoint(job.point) };
  return { top: job.address ?? job.title, under: null };
}

export function JobScreen({ job, now, onMove, onReset, onAddress, onPick, onFinish, onFinishAsk = onFinish, page = 'drive', onPage = () => {}, menu = null, onMenu = () => {}, settings, view = 'ahead', onView = () => {}, driving, onDriving, onShowing, marker, sound, onSound, arrows = true, onArrows = () => {}, topo = false, onTopo = () => {}, hazards = true, onHazards = () => {}, limits = true, onLimits = () => {}, truck = null, from = null, onStart = () => {} }: Props) {
  const { mode, c, ui } = useLook();
  const s = sheet(mode);
  const [err, setErr] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [showMapped, setShowMapped] = useState(false);
  const { point, original, address, shortlink } = job;
  const water = useWater(point);
  const roads = useRoads(point);
  const wind = useForecast(point);
  // Somewhere other than the job to be taken to: a hydrant tapped on the map.
  const [other, setOther] = useState<{ point: Point; name: string } | null>(null);
  // The hydrant or other water tapped, on either page's map (D33): ringed there, in words in the bar.
  // It goes with a tap away, Back, or any change of page, job or directions.
  const [picked, setPicked] = useState<Picked | null>(null);
  // The closure, hazard, limit or ford tapped, on either map (N22). One of these and a hydrant is open at a time.
  const [marked, setMarked] = useState<string | null>(null);
  const pickWater = useCallback((p: Picked | null) => { setPicked(p); if (p) setMarked(null); }, []);
  const pickMark = useCallback((id: string | null) => { setMarked(id); if (id) setPicked(null); }, []);
  const [guide, setGuide] = useState(driving); // directions have been started, on whichever screen
  const to = other?.point ?? point;
  const drive = useDrive({ to, what: other ? 'the hydrant' : 'the job', guide, sound });
  // No position, or location not allowed: the way to the job from the station or a chosen start.
  const lostNow = !drive.route && !other && (drive.trouble === 'gps' || drive.trouble === 'location' || (drive.rough !== null && drive.trouble !== 'route'));
  const planned = usePlan(lostNow ? from : null, point), plan = planned.plan, planRoute = plan?.route ?? null;
  const route = drive.route ?? planRoute;
  const [wide, setWide] = useState(0); // Show the route, tapped
  const onRoads = useOnWay(route, to, roads.snapshot, now, truck);
  // Fires near the route are flagged with everything else, never kept off by themselves (D19).
  // CFA's incidents, every 2 minutes while a job is open (D22) or the incidents map is: on the maps, and on the way.
  const incidents = useIncidents(!!point || guide || menu === 'incidents'), feed = incidents.feed;
  // Satellite hotspots, while a job is open (D20): on the maps, on the route and on the Job page, as estimates.
  const hot = useHotspots(!!point);
  const slot = Math.floor(now / 600_000); // the hotspots' ages, every 10 minutes
  const blocks = useMemo(() => {
    const fires = route ? [...firesOn(route, feed, now), ...hotspotsOn(route, hot, now)] : [];
    if (onRoads === undefined && !fires.length) return onRoads;
    if (onRoads === null && !fires.length) return null;
    return [...(onRoads ?? []), ...fires].sort((a, b) => a.at - b.at);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onRoads, feed, hot, slot, route]);
  const { warnOf, progress } = drive, live = !!drive.route, goAround = live ? drive.goAround : planned.goAround;
  // What the truck can't use is kept off with no tap, once each; the Job page says what was kept off.
  const tried = useRef(new Set<string>());
  const [keptOff, setKeptOff] = useState<Block[]>([]);
  useEffect(() => { tried.current = new Set(); setKeptOff([]); }, [to, truck, live, plan?.from]);
  useEffect(() => {
    const bad = (blocks ?? []).filter((b) => b.keep && !tried.current.has(b.id));
    if (!bad.length) return;
    goAround(bad.flatMap((b) => b.off)).then((ok) => {
      if (ok === null) return; // busy: tried again with the next route
      bad.forEach((b) => tried.current.add(b.id));
      if (ok) setKeptOff((k) => [...k, ...bad.filter((b) => !k.some((x) => x.id === b.id))]);
    });
  }, [blocks, goAround]);
  // Asked for from outside: an exact job starts by itself (App.tsx).
  useEffect(() => { if (driving) setGuide(true); }, [driving]);
  // Arriving opens the job map, once: Directions can still be opened again from there.
  const arrived = !!progress?.arrived;
  useEffect(() => { if (arrived) onDriving(false); }, [arrived, onDriving]);
  // Not one about to be kept off: the route is about to change.
  useEffect(() => { if (guide && progress) warnOf(blocks?.filter((b) => !b.keep || tried.current.has(b.id))); }, [guide, progress, blocks, warnOf]);
  // Closures and limits on both maps (N22). DTP's are for the whole state, so none is missing where the map is moved to.
  const old = !roads.fetched || now - roads.fetched > CLOSURES_STALE_MS;
  const reported = useMemo(() => (point && hazards && !old ? closureMarks(point, roads.snapshot?.items ?? roads.closures ?? [], now) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [point, hazards, old, roads.snapshot, roads.closures, new Date(now).toDateString()]);
  const mapped = useMemo(() => (point && limits ? withRoute(point, limitMarks(point, roads.limits?.roads ?? [], roads.limits?.spots ?? [], now, truck, roads.source), onRoads, roads.source) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [point, limits, roads.limits, roads.source, onRoads, truck, new Date(now).toDateString()]);
  const marks = useMemo(() => [...mapped, ...reported], [mapped, reported]);
  const mark = marks.find((m) => m.id === marked) ?? null;
  const markOn = mark && drive.ahead(blocks).find((b) => b.id === mark.id); // it is on the route, still ahead
  const { refresh } = roads, asking = guide || !!point;
  useEffect(() => { if (!asking) return; const t = setInterval(refresh, CLOSURES_MS); return () => clearInterval(t); }, [asking, refresh]);

  const open = async (url: string) => {
    setErr(null);
    try { await Linking.openURL(url); } catch { setErr('Could not open the navigation app. Is it installed?'); }
  };
  const go = (p: { point: Point; name: string } | null) => { setPicked(null); setMarked(null); setOther(p); setGuide(true); onDriving(true); if ((p?.point ?? point) === to) drive.restart(); };
  const windNow = useMemo(() => ({ f: wind.forecast, now }), [wind.forecast, now]);
  const toMap = useCallback(() => onDriving(false), [onDriving]);
  const hydrants = useMemo(() => water.result?.hydrants.slice(0, NUMBERED) ?? [], [water.result]);
  // A different point has to be looked at first, so directions stop until Go.
  const stopFor = (then: () => void) => () => { setGuide(false); setOther(null); onDriving(false); then(); };

  const looking = job.locating || job.resolving;
  const start = job.match?.level === 'locality' ? job.match.point : null;
  const head = heading(job);
  const check = looking ? null : checkPoint(job);
  const others = looking ? [] : job.match?.others ?? [];
  // No marks because there is nothing to go by is not the same as no closures: the map says which.
  const notes = point ? [hazards && old && (roads.fetched || roads.closureNote) ? 'Road closures not loaded' : null, accessNote(roads.summary)].filter((t) => t !== null) : [];
  const about = point ? waterNote(water) : null;
  const small = check?.detail ?? job.note;

  // What the bar says about directions, and what its main button does.
  const { trouble } = drive;
  const time = left(drive), waiting = guide && !drive.route && !trouble && !drive.rough;
  // The one way to Google Maps (D21): only when Sizeup can't give directions itself.
  const fallback = point ? (trouble === 'route' && !time ? googleMapsUrl(point) : null) : address ? googleMapsUrl(address) : shortlink;
  const says = !point ? null
    : planRoute ? `${minutes(planRoute.time)}, ${showDistance(planRoute.length)}`
    : trouble === 'location' ? null : trouble === 'route' && !time ? 'No directions from here'
    : drive.rough && !time ? `The phone only knows where it is to about ${dist(drive.rough)}. Directions start when it is closer.`
    : trouble === 'gps' && !time ? 'No GPS yet. Directions start when there is one.'
    : time ? `${time}${other && !progress?.arrived ? ` to ${other.name.toLowerCase()}` : ''}` : waiting ? 'Finding the way...' : null;

  const button = (text: string, onPress: () => void, main: boolean, says = text) => (
    <Pressable style={[ui.btn, s.big, main ? [ui.main, s.wide] : s.narrow]} onPress={onPress} accessibilityRole="button" accessibilityLabel={says}>
      <Text style={[ui.btnText, main && [ui.mainText, s.bigText]]}>{text}</Text>
    </Pressable>
  );

  const showing = driving && !!to && !!drive.route && !!drive.progress && !!drive.you;
  useEffect(() => { onShowing?.(showing); return () => onShowing?.(false); }); // the Back handler reads it when pressed
  const jobPage = page === 'job' && !!point;
  const slide = useSlide(jobPage ? 'job' : 'drive');
  const covered = jobPage || !!menu;
  useEffect(() => { setPicked(null); setMarked(null); }, [jobPage, showing, point]);
  const chosen = (!!picked || !!mark) && !menu;
  useEffect(() => {
    if (!chosen) return;
    const h = BackHandler.addEventListener('hardwareBackPress', () => { setPicked(null); setMarked(null); return true; });
    return () => h.remove();
  }, [chosen]);
  const toMenu = () => onMenu('menu');
  const coming = drive.progress ? drive.ahead(blocks) : planRoute ? ahead(blocks, 0) : [];
  const onWay = coming.map((b) => blockText(b, drive.progress?.along ?? 0) + (b.keep ? `. ${b.keep}. No other way found.` : '') + (b.detail ? `. ${b.detail}` : ''));
  const kept = keptOff.map((b) => `Kept off: ${b.text.replace(/^./, (x) => x.toLowerCase())}${b.road ? `, ${b.road}` : ''} (${b.keep!.replace(/^.*\((.*)\)$/, '$1')})`);
  const where = other ? `${other.name}, for ${head.top}` : [head.top, head.under].filter(Boolean).join(', ');

  // Only what is drawn on the map and how it is shown (D46). The menu is on the strip.
  const stack: StackItem[] = [
    ...(showing ? [
      { key: 'map', label: 'Job map', icon: 'map' as const, onPress: () => { onPage('drive'); toMap(); } },
      { key: 'sound', label: 'Spoken turns', icon: 'sound' as const, on: sound, onPress: () => onSound(!sound) },
    ] : []),
    ...(point ? [
      { key: 'hazards', label: 'Road hazards', icon: 'hazards' as const, on: hazards, onPress: () => onHazards(!hazards) },
      { key: 'limits', label: 'Limits and fords', icon: 'limits' as const, on: limits, onPress: () => onLimits(!limits) },
      { key: 'wind', label: 'Wind arrows', icon: 'wind' as const, on: arrows, onPress: () => onArrows(!arrows) },
    ] : []),
    { key: 'topo', label: 'Topo', icon: 'topo', on: topo, onPress: () => onTopo(!topo) },
  ];
  const said = mark ? markWords(mark, !!markOn) : null;
  /** From the strip: whatever is open in the menu closes. */
  const toPage = (p: Page) => { onMenu(null); onPage(p); };
  const words = picked ? strip(picked) : null;

  return (
    <View style={{ flex: 1 }}>
      {guide && <Awake />}
      <View style={{ flex: 1, overflow: 'hidden' }}>
      <Slid slide={slide} which="drive" testID="slide-drive">
      <FadeIn run={showing} style={{ flex: 1 }}>
      {showing ? (
        <View style={{ flex: 1 }} importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={covered}>
          <Directions key={`${to.lat},${to.lon}`} drive={drive} to={to} job={point!} hydrants={hydrants} blocks={blocks} forecast={wind.forecast} windBusy={wind.busy} now={now} hotspots={hot} incidents={feed}
            marker={marker} view={view} onView={onView} arrows={arrows} onArrows={onArrows} topo={topo} marks={marks} mark={mark?.id ?? null} onMark={pickMark} stack={stack} shown={!covered} />
        </View>
      ) : (
      <View style={{ flex: 1 }} importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={covered}>
        <Top title={looking && !point ? { top: job.locating ? 'Finding the address...' : 'Reading the shared link...', under: null } : head}
          onMenu={point ? undefined : () => onMenu('menu')} />

        {point || start ? (
          <JobMap key={point ? `${point.lat},${point.lon}` : 'suburb'} point={point} start={start} original={original}
            hydrants={water.result?.hydrants ?? []} mapped={showMapped ? water.result?.mapped ?? [] : []}
            way={planRoute?.points} wayFrom={plan?.from.station ? 'Station' : 'Start'} showWay={wide}
            you={drive.you} marker={marker} wind={point ? windNow : undefined} arrows={arrows} topo={topo} hotspots={hot} incidents={feed} picked={picked} onPicked={pickWater} marks={marks} mark={mark?.id ?? null} onMark={pickMark}
            said={notes.map((t) => (
              <Pressable key={t} style={s.note} onPress={() => onPage('job')} accessibilityRole="button"><Text style={ui.warningText} numberOfLines={3}>{t}</Text></Pressable>
            ))}
            onTouched={driving ? toMap : undefined}
            stack={stack} shown={!covered}>
            {point && <WindBox f={wind.forecast} busy={wind.busy} now={now} arrows={arrows} full onPress={() => onArrows(!arrows)} />}
          </JobMap>
        ) : looking ? <ActivityIndicator color={c.ink} style={{ flex: 1 }} /> : (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={ui.page} keyboardShouldPersistTaps="handled">
            {address ? <Text style={ui.body}>Not found in the address data on this phone. Place the point yourself to see it here.</Text> : (
              <>
                <Text style={ui.h2}>Find the job</Text>
                {!!job.text && <Text style={ui.clip} numberOfLines={6}>{job.text}</Text>}
                <TextInput style={ui.input} value={typed} onChangeText={setTyped} placeholder="Street and town" placeholderTextColor={c.quiet} accessibilityLabel="Street and town" />
                <Pressable style={[ui.btn, !typed.trim() && { opacity: 0.5 }]} disabled={!typed.trim()} onPress={() => onAddress(typed.trim())} accessibilityRole="button">
                  <Text style={ui.btnText}>Use this address</Text>
                </Pressable>
              </>
            )}
          </ScrollView>
        )}
      </View>
      )}
      </FadeIn>
      </Slid>

      {slide.job && point && (
        <Slid slide={slide} which="job" testID="slide-job" importantForAccessibility={jobPage && !menu ? 'auto' : 'no-hide-descendants'} accessibilityElementsHidden={!jobPage || !!menu}>
          <JobPage title={head} point={point} original={original} now={now} water={water} roads={roads} hotspots={hot} incidents={feed} you={drive.you} marker={marker}
            onWay={onWay} keptOff={kept} showMapped={showMapped} onShowMapped={setShowMapped}
            onDirections={(p, name) => { onPage('drive'); go({ point: p, name }); }} picked={picked} onPicked={pickWater} />
        </Slid>
      )}
      </View>
      {/* Below both pages, so nothing in it moves when they do (D33). */}
      <View>
      <View importantForAccessibility={menu ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={!!menu}>
      {showing ? !picked && <DirectionsBar drive={drive} title={where} onStop={stopFor(() => {})} /> : (
        <View style={[s.bar, point && s.footH, (picked || mark) && s.unseen]} pointerEvents={picked || mark ? 'none' : 'auto'} importantForAccessibility={picked || mark ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={!!picked || !!mark}>
          {check && <Warning stop={check.stop}>{check.text}</Warning>}
          {others.length > 0 && (
            <View style={ui.buttons}>
              {others.slice(0, 4).map((o) => (
                <Pressable key={o} style={ui.btn} onPress={stopFor(() => onPick(o))} accessibilityRole="button" accessibilityLabel={nice(o)}>
                  <Text style={ui.btnText}>{nice(o.slice(o.lastIndexOf(', ') + 1).trim())}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {small && <Text style={ui.small}>{small}</Text>}
          {about && <Text style={ui.name}>{about}</Text>}
          {says && <Text style={s.time} accessibilityLiveRegion="polite">{says}</Text>}
          {point && plan && (
            <View testID="planned">
              <Text style={ui.name}>{planRoute
                ? plan.from.station ? 'From your station, not where you are' : 'From the start you chose, not where you are'
                : plan.from.station ? 'No way from your station on the maps on this phone' : 'No way from that start on the maps on this phone'}</Text>
              {page === 'drive' && <Text style={ui.small}>{plan.from.name}. {trouble === 'location' ? '' : !planRoute ? '' : drive.rough ? `The phone only knows where it is to about ${dist(drive.rough)}. ` : 'No GPS yet. '}{planRoute && trouble !== 'location' ? 'Directions take over when there is a position.' : ''}</Text>}
            </View>
          )}
          {page === 'drive' && planRoute && onWay.length > 0 && <Warning>{`On the way: ${onWay[0]}${onWay.length > 1 ? `, and ${onWay.length - 1} more on the Job page` : ''}`}</Warning>}
          {page === 'drive' && point && lostNow && (
            <Pressable style={ui.link} onPress={onStart} accessibilityRole="button"><Text style={ui.linkText}>{from ? 'Change start' : 'Choose a start'}</Text></Pressable>
          )}
          {point && drive.lost && <Text style={ui.name}>No GPS. You may not be where this shows.</Text>}
          {point && trouble === 'location' && <Text style={ui.name}>Sizeup needs your {drive.access === 'settings' ? 'exact location for directions. Allow it in the phone\'s settings.' : 'location for directions'}</Text>}
          {err && <Warning>{err}</Warning>}
          {!looking && (
            <View style={s.row}>
              {point ? (
                <>
                  {check && button('Move it', onMove, false)}
                  {trouble === 'location' ? button('Allow', drive.allow, true, 'Allow location')
                    : trouble === 'route' && !time ? null
                    : button(check && !guide ? 'Go' : planRoute ? 'Show the route' : check ? 'Go' : 'Directions', () => { onPage('drive'); go(null); if (planRoute) setWide((n) => n + 1); }, true)}
                </>
              )
                : address ? button('Place it', onMove, true, 'Place the job on the map')
                : shortlink ? button('Place it', onMove, true, 'Place the job on the map')
                : button('Place the job', onMove, true)}
            </View>
          )}
          {!looking && fallback && (
            <Pressable style={ui.link} onPress={() => open(fallback)} accessibilityRole="link" accessibilityLabel="Open in Google Maps, since Sizeup can't give directions here">
              <Text style={ui.linkText}>Open in Google Maps</Text>
            </Pressable>
          )}
        </View>
      )}
      {/* A tapped hydrant's words lie over the bar, which keeps its place, so the map stays the same size and doesn't move. */}
      {picked && words && (
        <View style={[s.bar, s.footH, !showing && s.pickedOver]} accessibilityLiveRegion="polite" testID="picked-bar">
          {check && <Warning stop={check.stop}>{check.text}</Warning>}
          <View style={s.pickedHead}>
            <View style={{ flex: 1 }}>
              <Text style={ui.name}>{words.title}. {words.how}</Text>
              <Text style={ui.small}>{words.source}</Text>
            </View>
            <Pressable style={s.close} onPress={() => setPicked(null)} accessibilityRole="button" accessibilityLabel="Close"><Text style={ui.btnText}>Close</Text></Pressable>
          </View>
          <View style={s.row}>{button(`Directions to ${picked.point.kind === 'hydrant' ? 'the hydrant' : `the ${picked.point.kind}`}`, () => { onPage('drive'); go({ point: picked.point, name: words.title }); }, true)}</View>
        </View>
      )}
      {mark && said && (
        <View style={[s.bar, s.footH, s.pickedOver]} accessibilityLiveRegion="polite" testID="mark-bar">
          <View style={s.pickedHead}>
            <View style={s.markWords}>
              <Text style={ui.name}>{said.title}</Text>
              <Text style={ui.body}>{said.where}</Text>
              {said.detail && <Text style={ui.body} numberOfLines={6}>{said.detail}</Text>}
              <Text style={ui.small}>{said.source}</Text>
            </View>
            <Pressable style={s.close} onPress={() => setMarked(null)} accessibilityRole="button" accessibilityLabel="Close"><Text style={ui.btnText}>Close</Text></Pressable>
          </View>
          {showing && markOn && (
            <View style={s.row}>{button(({ finding: 'Finding another way...', none: 'No other way found' } as const)[drive.around(markOn.off)!] ?? 'Go around it', () => { if (drive.around(markOn.off) !== 'finding') goAround(markOn.off); }, false)}</View>
          )}
        </View>
      )}
      </View>
      {point && <PageStrip page={jobPage ? 'job' : 'drive'} onPage={toPage} slide={slide} menu={!!menu} onMenu={() => onMenu(menu === 'menu' ? null : 'menu')} />}
      </View>
      {menu && (
        <View style={[s.over, !!point && s.overStrip]}>
          {menu === 'menu' ? <Menu onOpen={onMenu} onClose={point ? undefined : () => onMenu(null)} onFinish={onFinishAsk} placed={!!point} />
            : menu === 'incidents' ? <IncidentsMap job={point!} now={now} state={incidents} onBack={toMenu} />
            : menu === 'warnings' ? <Warnings onBack={toMenu} />
            : menu === 'job' ? <ThisJob job={job} now={now} onBack={toMenu} onMove={onMove} onReset={stopFor(onReset)} />
            : menu === 'sources' || menu === 'about' ? <Sources now={now} onBack={menu === 'about' ? () => onMenu('settings') : toMenu} back={menu === 'about' ? 'Back to Settings' : 'Back'} live={{ job, water: water.source, roads, firesAt: feed?.fetched ?? null, hotspots: hot, forecastAt: wind.forecast?.fetchedAt ?? null }} />
            : menu === 'settings' ? settings?.(toMenu, () => onMenu('about'))
            : <ScrollView contentContainerStyle={ui.page}><Feedback startOpen onDone={toMenu} /></ScrollView>}
        </View>
      )}
    </View>
  );
}

const sheet = themed((c) => StyleSheet.create({
  bar: { backgroundColor: c.page, borderTopWidth: 1, borderTopColor: c.rule, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, gap: 10 },
  row: { flexDirection: 'row', gap: 8 },
  footH: { minHeight: 160, justifyContent: 'space-between' },
  unseen: { opacity: 0 },
  pickedOver: { position: 'absolute', left: 0, right: 0, bottom: 0, minHeight: '100%' },
  pickedHead: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  close: { minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center' },
  big: { minHeight: 72 },
  bigText: { fontSize: 24 },
  wide: { flex: 2 },
  narrow: { flex: 1 },
  time: { color: c.ink, fontFamily: font.bold, fontSize: 22, lineHeight: 28 },
  note: { minHeight: 48, justifyContent: 'center', backgroundColor: c.page, borderWidth: 2, borderColor: c.magenta, borderRadius: 4, paddingHorizontal: 12, paddingVertical: 6 },
  stopText: { color: c.white, fontFamily: font.bold, fontSize: 17, lineHeight: 23 },
  markWords: { flex: 1, gap: 4 },
  // The strip stays below the menu, to close it from (D46).
  overStrip: { bottom: STRIP_H },
  over: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: c.page },
}));
