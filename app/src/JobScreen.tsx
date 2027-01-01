// The job: the address, the map with everything on it, and one main action
// (docs/directions-first.md, Job map and Check the point). Go and Directions open the
// directions screen. The Job page slides in beside it (D33, PageStrip.tsx) and the menu goes
// over both, so the map and directions keep their place. The bar and the strip stay put below.
import { useSatelliteItem } from './Satellite.tsx';
import { useKeepAwake } from 'expo-keep-awake';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onPacksChanged, vicRouting } from './packStore.ts';
import { AccessibilityInfo, ActivityIndicator, Animated, AppState, BackHandler, Easing, Keyboard, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { checkPoint, movedBy } from './check.ts';
import { districtsOnWay } from './GetDistrict.tsx';
import { comingUp, Directions, DirectionsBar, DriveTop, left, minutes, type RoadActs, roughLine } from './Directions.tsx';
import { type OnWay, wayText } from './glance.ts';
import { type Job, nice } from './job.ts';
import { JobMap, NUMBERED } from './JobMap.tsx';
import { formatPoint, googleMapsUrl, type Point } from './location.ts';
import { aboutWater, accessNote, NO_ROAD, type Picked, strip, waterNote } from './mapNotes.ts';
import { useWaterFrom } from './waterFrom.ts';
import { type StackItem, WARNINGS_OFF, warningsItem } from './MapStack.tsx';
import { Feedback } from './Feedback.tsx';
import type { JobSummary } from './feedback.ts';
import { JobPage, JobRows, Top } from './JobPage.tsx';
import { WarningsList } from './WarningsList.tsx';
import { useWarnings } from './warningsStore.ts';
import { FadeIn } from './Motion.tsx';
import { PageStrip, Slid, STRIP_H, useSlide } from './PageStrip.tsx';
import { OfflineMaps } from './OfflineMaps.tsx';
import { forgetToasts, Toasts } from './Toast.tsx';
import { districts } from './basemap.ts';
import { borderNear, borderWords, nearBorder } from './border.ts';
import { crossingsOn } from './power.ts';
import { power } from './PowerLayer.tsx';
import { districtNear } from './packs.ts';
import { Sources } from './About.tsx';
import { Menu, MenuButton, type MenuPage, type Page } from './Pages.tsx';
import { RowIcon, type RowIconName } from './RowIcons.tsx';
import { ROUGHEST, useDrive } from './nav/useDrive.ts';
import { downloadLine, useDownloads } from './downloads.ts';
import { type Start, usePlan } from './nav/usePlan.ts';
import { showDistance } from './nav/route.ts';
import { ahead, type Block, blockText } from './nav/way.ts';
import { closureMarks, limitMarks, markWords, withRoute } from './roadMarks.ts';
import { CLOSURES_MS, CLOSURES_STALE_MS, ended } from './roads.ts';
import { useOnWay, useRoads } from './roadsStore.ts';
import { gapNote, isGap } from './wayDistricts.ts';
import type { Marker, View as ViewKind } from './settings.ts';
import type { Truck } from './truck.ts';
import { firesOn } from './incidents.ts';
import { useIncidents } from './incidentsStore.ts';
import { dist } from './water.ts';
import { useHotspots } from './hotspotsStore.ts';
import { hotspotsOn } from './hotspots.ts';
import { font, themed } from './theme.ts';
import { PANEL_UP, thing, useTablet } from './tablet.ts';
import { useLook, Warning } from './ui.tsx';
import { useWater } from './waterStore.ts';
import { useForecast } from './weatherStore.ts';
import { useDirectionsNotice } from './useNotify.ts';
import { buildActiveJobWidget, buildConditionsWidget, buildNearbyWidget, buildNearestWaterWidget } from './widgets.ts';
import { setWidgetActiveJob, setWidgetConditions, setWidgetNearby, setWidgetNearestWater } from './widgetStore.ts';
import { type FolderItem, WindDot } from './WindDot.tsx';
import { BlockIcon } from './BlockIcon.tsx';
import { about as aboutBlock, areaSig, blockSig, KIND_WORDS, kindOf, placeOf, warningSig, without } from './messages.ts';
import { ShowMe } from './ShowMe.tsx';
import { foldMessage, forgetMessages, messageEnds, useDismissed, useFresh } from './useMessages.ts';
import { WarningIcon, WarningPage } from './WarningParts.tsx';
import { crossings, jobLine, NEAR_M, readWords, type Warning as VicWarning } from './warnings.ts';

type Props = {
  job: Job;
  now: number;
  /** Move or place the point. */
  onMove: () => void;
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
  /** Directions are about to start by themselves (D76), in the app's effect after this first shows. */
  starting?: boolean;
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
  /** The Warnings switch (D109), the same. Off, they aren't drawn; the lines about them stay. */
  warned?: boolean;
  onWarned?: (on: boolean) => void;
  /** Limits it can't use are kept off by themselves (D18). */
  truck?: Truck | null;
  /** Where the way is shown from when the phone gives no position (D54): a start chosen for this job, which can be the station. */
  from?: Start | null;
  onStart?: () => void;
  /** Coarse job summary kept only in memory for optional B21 feedback when the job finishes. */
  onSummary?: (s: JobSummary) => void;
};


/** Keeps the screen on. */
function Awake() { useKeepAwake(); return null; }

/** "12 High Street, Drysdale" as the street and the suburb. */
/** Moved further than this, the point is no longer the address or place it was found as (F26). */
export const RENAMED_M = 300;

export function heading(job: Job): { top: string; under: string | null } {
  const m = job.match;
  if (m && m.level !== 'none' && (m.level !== 'locality' || !job.point)) {
    const full = nice(m.label), i = full.lastIndexOf(', ');
    const moved = movedBy(job);
    if (job.point && moved > RENAMED_M) {
      return { top: 'Moved by you', under: `${moved < 10000 ? (moved / 1000).toFixed(1) : Math.round(moved / 1000)} km from ${i < 0 ? full : full.slice(0, i)}` };
    }
    return i < 0 ? { top: full, under: null } : { top: full.slice(0, i), under: full.slice(i + 2) };
  }
  if (job.point) return { top: job.title === 'Job' && job.source === 'map' ? 'Picked on the map' : job.title, under: formatPoint(job.point) };
  return { top: job.address ?? job.title, under: null };
}

/** How long the job map waits for directions that are on their way, before it is built anyway: for a first position, and in all. */
const FIX_WAIT_MS = 300, ROUTE_WAIT_MS = 1000;

export function JobScreen({ job, now, onMove, onAddress, onPick, onFinish, onFinishAsk = onFinish, page: asked = 'drive', onPage = () => {}, menu = null, onMenu = () => {}, settings, view = 'ahead', onView = () => {}, driving, starting = false, onDriving, onShowing, marker, sound, onSound, arrows = true, onArrows = () => {}, topo = false, onTopo = () => {}, hazards = true, onHazards = () => {}, limits = true, onLimits = () => {}, warned = true, onWarned = () => {}, truck = null, from = null, onStart = () => {}, onSummary }: Props) {
  const { mode, c, ui } = useLook();
  const s = sheet(mode);
  // On a tablet (N27) the map and the job are both on the screen: sideways the panel is beside the map, upright it is under it.
  const tab = useTablet(), side = !!tab?.side, page = tab ? 'drive' : asked;
  const { height: winH } = useWindowDimensions();
  const [err, setErr] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [showMapped, setShowMapped] = useState(false);
  const { point, original, address, shortlink } = job;
  const water = useWater(point);
  const roads = useRoads(point);
  const wind = useForecast(point);
  // Somewhere other than the job to be taken to: a hydrant tapped on the map.
  const [other, setOther] = useState<{ point: Point; name: string; what?: string } | null>(null);
  // The hydrant or other water tapped, on either page's map (D33): ringed there, in words in the bar.
  // It goes with a tap away, Back, or any change of page, job or directions.
  const [picked, setPicked] = useState<Picked | null>(null);
  // The closure, hazard, limit or ford tapped, on either map (N22). One of these and a hydrant is open at a time.
  const [marked, setMarked] = useState<string | null>(null);
  const [mapStrip, setMapStrip] = useState(false);
  const pickWater = useCallback((p: Picked | null) => { setPicked(p); if (p) { setMarked(null); if (side) onMenu(null); } }, [side, onMenu]);
  const pickMark = useCallback((id: string | null) => { setMarked(id); if (id) { setPicked(null); if (side) onMenu(null); } }, [side, onMenu]);
  const [guide, setGuide] = useState(driving); // directions have been started, on whichever screen
  // On scene (F18, D58): after Stop or arriving, the whole map with a slim card for the address.
  const [scene, setScene] = useState(false);
  useEffect(() => { forgetToasts(); }, []); // a new job: what is missing is said again
  useState(forgetMessages); // before the first message is timed
  const to = other?.point ?? point;
  // Whether the statewide routing file is on the phone (D78): without it, no way across a district line.
  const [vicRoute, setVicRoute] = useState(true);
  useEffect(() => { let on = true; const look = () => { vicRouting().then((v) => { if (on) setVicRoute(!!v); }, () => {}); }; look(); const off = onPacksChanged(look); return () => { on = false; off(); }; }, []);
  const drive = useDrive({ to, what: other ? other.what ?? 'the hydrant' : 'the job', guide, sound });
  /** Too rough to start from; short of that, directions start from it all the same (D113). */
  const tooRough = !drive.route && drive.trouble !== 'route' && (drive.rough ?? 0) > ROUGHEST;
  // No position, or location not allowed: the way to the job from a start the member chose. Never from their station unasked (D113).
  const lostNow = !drive.route && !other && (drive.trouble === 'gps' || drive.trouble === 'location' || tooRough);
  const planned = usePlan(lostNow ? from : null, point), plan = planned.plan, planRoute = plan?.route ?? null;
  const route = drive.route ?? planRoute;
  useEffect(() => {
    if (!onSummary) return;
    const lbl = job.match && job.match.level !== 'none' ? nice(job.match.label) : '';
    const area = lbl ? (lbl.includes(', ') ? lbl.slice(lbl.lastIndexOf(', ') + 2) : lbl) : undefined;
    const fromArea = from?.name ? nice(from.name) : undefined;
    onSummary({
      way: job.source,
      ...(area && { area }),
      ...(fromArea && { fromArea }),
      ...(route && { routeMetres: route.length, routeSeconds: route.time }),
      ...(water.result && { hydrants: water.result.hydrants.length }),
    });
  }, [onSummary, job.source, job.match, from?.name, route, water.result]);
  const [wide, setWide] = useState(0); // Show the route, tapped
  const { blocks: onRoads, gap } = useOnWay(route, roads.snapshot, now, truck), noLimits = isGap(gap) ? gap : null;
  // Fires near the route are flagged with everything else, never kept off by themselves (D19).
  // CFA's incidents, every 2 minutes while a job is open (D22) or the list is: on the maps, and on the way.
  const incidents = useIncidents(!!point || guide || menu === 'warnings'), feed = incidents.feed;
  // VicEmergency's warnings, the same way, for the whole time a job is open (`docs/warnings-spec.md` (not in the public copy)).
  const warnings = useWarnings(true);
  // Satellite hotspots, while a job is open (D20): on the maps, on the route and on the Job page, as estimates.
  const hotspots = useHotspots(!!point), hot = hotspots.feed;
  const slot = Math.floor(now / 600_000); // the hotspots' ages, every 10 minutes
  const blocks = useMemo(() => {
    const fires = route ? [...firesOn(route, feed, now), ...hotspotsOn(route, hot, now), ...crossingsOn(route, power())] : [];
    if (onRoads === undefined && !fires.length) return onRoads;
    if (onRoads === null && !fires.length) return null;
    return [...(onRoads ?? []), ...fires].sort((a, b) => a.at - b.at);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onRoads, feed, hot, slot, route]);
  // What the crew dismissed (D95): for this drive, so Stop or going somewhere else brings it back.
  const dismissed = useDismissed(), { has: isGone, clear: allBack } = dismissed;
  const dest = to ? `${to.lat},${to.lon}` : '', runs = useRef(0), wasGuide = useRef(false);
  if (guide && !wasGuide.current) runs.current++; // directions started: each message shows again
  wasGuide.current = guide;
  useEffect(() => { allBack(); setLookAt(null); }, [dest, allBack]);
  useEffect(() => { if (!guide) allBack(); }, [guide, allBack]);
  const [lookAt, setLookAt] = useState<string | null>(null); // Show me, by the block's id
  const [fullWarning, setFullWarning] = useState<VicWarning | null>(null);
  const undismissed = useMemo(() => blocks && blocks.filter((b) => !isGone(blockSig(b))), [blocks, isGone]);
  const heard = useMemo(() => without(warnings.feed, isGone), [warnings.feed, isGone]);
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
  useEffect(() => { if (arrived) { onDriving(false); setScene(true); } }, [arrived, onDriving]);
  // Not one about to be kept off: the route is about to change.
  useEffect(() => { if (guide && progress) warnOf(undismissed?.filter((b) => !b.keep || tried.current.has(b.id))); }, [guide, progress, undismissed, warnOf]);
  // Closures and limits on both maps (N22). DTP's are for the whole state, so none is missing where the map is moved to.
  const old = !roads.fetched || now - roads.fetched > CLOSURES_STALE_MS;
  const reported = useMemo(() => (point && hazards && !old ? closureMarks(point, roads.snapshot?.items ?? roads.closures ?? [], now) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [point, hazards, old, roads.snapshot, roads.closures, ended(roads.snapshot?.items, now), new Date(now).toDateString()]);
  const mapped = useMemo(() => (point && limits ? withRoute(point, limitMarks(point, roads.limits?.roads ?? [], roads.limits?.spots ?? [], now, truck, roads.source), onRoads, roads.source) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [point, limits, roads.limits, roads.source, onRoads, truck, new Date(now).toDateString()]);
  const marks = useMemo(() => [...mapped, ...reported], [mapped, reported]);
  const mark = marks.find((m) => m.id === marked) ?? null;
  // Zoomed out, only the ones on the route are drawn (D109).
  const routeMarks = useMemo(() => new Set((onRoads ?? []).map((b) => b.id)), [onRoads]);
  const markOn = mark && drive.ahead(blocks).find((b) => b.id === mark.id); // it is on the route, still ahead
  const { refresh } = roads, asking = guide || !!point;
  useEffect(() => { if (!asking) return; const t = setInterval(refresh, CLOSURES_MS); return () => clearInterval(t); }, [asking, refresh]);

  const open = async (url: string) => {
    setErr(null);
    try { await Linking.openURL(url); } catch { setErr("Couldn't open the navigation app. Is it installed?"); }
  };
  const go = (p: { point: Point; name: string; what?: string } | null) => { setScene(false); setPicked(null); setMarked(null); setOther(p); setGuide(true); onDriving(true); if ((p?.point ?? point) === to) drive.restart(); };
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
  // What is missing shows as a toast that goes; a fact about the road stays.
  const access = point ? accessNote(roads.summary) : null;
  const single = useMemo(() => roads.summary?.wayIn?.line?.map(([lon, lat]) => ({ lat, lon })) ?? null, [roads.summary]);
  const missing = point ? [hazards && old && (roads.fetched || roads.closureNote) ? 'Road closures not loaded' : null, warnings.failed && !warnings.feed ? "Warnings couldn't load" : null, access === NO_ROAD ? access : null, noLimits ? gapNote(noLimits) : null, limits && roads.summary && roads.problem ? 'Limits not loaded' : null, warned ? null : WARNINGS_OFF].filter((t) => t !== null) : [];
  const notes = access && access !== NO_ROAD ? [access] : [];
  const about = point ? waterNote(water) : null;
  const small = check?.detail ?? job.note;

  // What the bar says about directions, and what its main button does.
  const { trouble } = drive;
  const time = left(drive), waiting = guide && !drive.route && !trouble && !tooRough;
  // The one way to Google Maps (D21): only when Sizeup can't give directions itself.
  const fallback = point ? (trouble === 'route' && !time ? googleMapsUrl(point) : null) : address ? googleMapsUrl(address) : shortlink;
  const says = !point ? null
    : planRoute ? `${minutes(planRoute.time)}, ${showDistance(planRoute.length)}`
    : trouble === 'location' ? null : trouble === 'route' && !time ? 'No directions from here'
    : tooRough && !time ? `The phone only knows where it is to about ${dist(drive.rough!)}. Directions start when it is closer.`
    : trouble === 'gps' && !time ? 'No GPS yet. Directions start when there is one.'
    : time ? `${time}${other && !progress?.arrived ? ` to ${other.name.toLowerCase()}` : ''}` : null;

  // No way there, and the statewide directions (D78) aren't on the phone: the likely reason is a start
  // outside the job's district, so say so and offer them, or how far along they are. Not when the job's own
  // district is missing: its Download on the map brings them too.
  const loading = useDownloads(), vicLine = loading.districts.includes('vic') ? downloadLine(loading) : null;
  const getVic = point && !vicRoute && !water.problem && ((trouble === 'route' && !time) || (plan && !planRoute)) ? (
    <View testID="get-vic">
      <Text style={ui.small}>To start outside the job's district, you need directions for all of Victoria.</Text>
      {vicLine ? <Text style={ui.small}>{vicLine}</Text> : (
        <Pressable style={ui.link} onPress={() => onMenu('maps')} accessibilityRole="button" accessibilityLabel="Get them in Offline maps"><Text style={ui.linkText}>Get them in Offline maps</Text></Pressable>
      )}
    </View>
  ) : null;

  const button = (text: string, onPress: () => void, main: boolean, says = text) => (
    <Pressable style={[ui.btn, s.big, main ? [ui.main, s.wide] : s.narrow]} onPress={onPress} accessibilityRole="button" accessibilityLabel={says}>
      <Text style={[ui.btnText, main && [ui.mainText, s.bigText]]}>{text}</Text>
    </Pressable>
  );

  const showing = driving && !!to && !!drive.route && !!drive.progress && !!drive.you;
  // Directions on their way: the job map isn't built only to be thrown away for the directions map a
  // moment later (speed plan, P1). The map's ground instead, while a position is coming (up to
  // FIX_WAIT_MS) and then the route, found on the phone (up to ROUTE_WAIT_MS from the start). Once the
  // job map is up for a place it stays, never swapped for the ground.
  const [waited, setWaited] = useState<'no' | 'fix' | 'route'>('no');
  const toKey = to ? `${to.lat},${to.lon}` : '';
  // Directions that start by themselves (D76) are turned on just after this screen first shows: counted from the start.
  const soon = driving || starting;
  useEffect(() => {
    setWaited('no');
    if (!soon || !toKey) return;
    const a = setTimeout(() => setWaited((w) => (w === 'no' ? 'fix' : w)), FIX_WAIT_MS), b = setTimeout(() => setWaited('route'), ROUTE_WAIT_MS);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [toKey, soon]);
  const mapUp = useRef('');
  const holding = soon && !!to && !showing && mapUp.current !== toKey && waited !== 'route' && (waited === 'no' || !!drive.you) && !drive.trouble && !lostNow;
  if (!holding && !showing && toKey) mapUp.current = toKey;
  // With no map at the job, the districts on the way there are offered with it (F36): along the
  // route when there is one, else a straight line from where you are, or your start or station.
  const wayFrom = drive.you?.point ?? from?.point ?? null;
  const wayKey = wayFrom && point ? `${wayFrom.lat.toFixed(2)},${wayFrom.lon.toFixed(2)}>${point.lat.toFixed(3)},${point.lon.toFixed(3)}` : '';
  const getAlso = useMemo(() => (wayFrom && point ? districtsOnWay(wayFrom, point, route?.points ?? []) : []), [wayKey, route]); // eslint-disable-line react-hooks/exhaustive-deps
  const onShowingRef = useRef(onShowing); onShowingRef.current = onShowing;
  useEffect(() => { onShowingRef.current?.(showing); return () => onShowingRef.current?.(false); }, [showing]); // the Back handler reads it when pressed
  const jobPage = page === 'job' && !!point;
  const slide = useSlide(jobPage ? 'job' : 'drive');
  const covered = jobPage || (!!menu && !side); // sideways the menu is over the panel only
  useEffect(() => { setPicked(null); setMarked(null); setLookAt(null); }, [jobPage, showing, point]);
  const chosen = (!!picked || !!mark) && !menu;
  useEffect(() => {
    if (!chosen) return;
    const h = BackHandler.addEventListener('hardwareBackPress', () => { setPicked(null); setMarked(null); return true; });
    return () => h.remove();
  }, [chosen]);
  const toMenu = () => onMenu('menu');
  const coming = drive.progress ? drive.ahead(blocks) : planRoute ? ahead(blocks, 0) : [];
  // The way in as one list (data points plan, step 3): in the order the truck meets it; planned works and
  // level crossings are quiet, never a stop.
  const onWay: OnWay[] = coming.map((b) => ({ text: blockText(b, drive.progress?.along ?? 0), road: b.road ? nice(b.road) : null,
    more: [b.keep ? `${b.keep}. No other way found.` : null, b.detail].filter(Boolean).join(' ') || null, quiet: !!b.quiet, power: !!b.power }));
  // On the job map only what can stop the truck, with how many more on the Job page: a power line is no warning (U1).
  const stops = onWay.filter((w) => !w.quiet), further = onWay.filter((w) => !w.power).length - 1;
  // The messages over the maps, and the folder they fold into (D95).
  const inWarning = useMemo(() => jobLine(heard, point), [heard, point]);
  const onRoad = coming.filter((b) => !b.quiet && !isGone(blockSig(b)));
  const messageKeys = [inWarning && warningSig(inWarning.warning), onRoad[0] && blockSig(onRoad[0])].filter((k): k is string => !!k).map((k) => `${runs.current}${k}`);
  const freshKey = useFresh(messageKeys), fresh = (sig: string) => freshKey(`${runs.current}${sig}`);
  /** A message's ring and its X or swipe: folded early, it is in the wind dot as if its time was up (D115). */
  const timed = (sig: string) => ({ ends: messageEnds(`${runs.current}${sig}`), onFold: () => foldMessage(`${runs.current}${sig}`) });
  const into = useMemo(() => (drive.route ? crossings(drive.route, heard).filter((b) => !isGone(areaSig(b))) : []), [drive.route, heard, isGone]);
  const comes = comingUp(drive, undismissed, into, (b) => fresh(blockSig(b)));
  const along = progress?.along ?? 0, thisDrive = guide ? 'this drive' : 'this job';
  const acts: RoadActs = {
    onShow: (b) => setLookAt(b.id),
    onDismiss: (b) => { setLookAt(null); dismissed.dismiss([blockSig(b)], `${KIND_WORDS[kindOf(b)]} dismissed for ${thisDrive}`); },
    timed: (b) => timed(blockSig(b)),
    onArea: (b) => dismissed.dismiss([areaSig(b)], `Warning dismissed for ${thisDrive}`),
  };
  const items: FolderItem[] = [
    ...(inWarning ? [{
      key: `warning:${warningSig(inWarning.warning)}`, icon: (size: number) => <WarningIcon level={inWarning.warning.level} size={size} />, text: inWarning.text, small: `VicEmergency, ${readWords(warnings.feed!, now)}`,
      message: fresh(warningSig(inWarning.warning)), ...timed(warningSig(inWarning.warning)),
      actions: [{ text: 'Full warning', onPress: () => setFullWarning(inWarning.warning), stay: true },
        { text: 'Dismiss', onPress: () => dismissed.dismiss(inWarning.all.map(warningSig), `${inWarning.more ? 'Warnings' : 'Warning'} dismissed for ${thisDrive}`), stay: true }],
    }] : []),
    // Open as a message over the drive, it isn't in the folder as well.
    ...onRoad.slice(0, 3).filter((_, i) => !(showing && i === 0 && comes.box)).map((b, i) => {
      const went = drive.around(b.off);
      return {
        key: `road:${b.id}`, icon: (size: number) => <BlockIcon kind={kindOf(b)} size={size} />, text: blockText(b, along), small: [b.road && nice(b.road), b.keep, b.detail].filter(Boolean).join('. ') || null,
        message: !showing && i === 0 && fresh(blockSig(b)), ...timed(blockSig(b)),
        actions: [{ text: 'Show me', onPress: () => acts.onShow(b) },
          { text: went === 'finding' ? 'Finding another way...' : went === 'none' ? 'No other way found' : 'Go around it', onPress: () => { goAround(b.off); }, stay: true },
          { text: 'Dismiss', onPress: () => acts.onDismiss(b), stay: true }],
      };
    }),
  ];
  // Show me: over the map, under the turn. It goes once the place is passed or the route no longer meets it.
  const looks = lookAt ? coming.find((b) => b.id === lookAt) ?? null : null;
  useEffect(() => { if (lookAt && !looks) setLookAt(null); }, [lookAt, looks]);
  const lookPlace = useMemo(() => {
    if (!looks) return null;
    const closure = roads.snapshot?.items.find((x) => `c${x.id}` === looks.id) ?? null, incident = feed?.items.find((x) => `i${x.id}` === looks.id) ?? null;
    return { closure, incident, place: placeOf(looks, closure, incident) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [looks?.id, roads.snapshot, feed]);
  const closeLook = useCallback(() => setLookAt(null), []);
  const showMe = looks && lookPlace && route ? (
    <ShowMe key={looks.id} block={looks} place={lookPlace.place} drive={drive} route={route.points} marker={marker} back={showing ? 'Back to the drive' : 'Back to the map'}
      rows={aboutBlock(looks, { closure: lookPlace.closure, incident: lookPlace.incident, truck, now, read: (lookPlace.closure ? roads.fetched : feed?.fetched) ?? null, pack: roads.source })}
      onAround={() => { setLookAt(null); goAround(looks.off); }} onDismiss={() => acts.onDismiss(looks)} onBack={closeLook} />
  ) : null;
  const border = useMemo(() => { if (!point) return null; const s = borderNear(districts, point, route?.points ?? []); return s && borderWords(s); }, [point, route]);
  const warningsBorder = useMemo(() => { if (border || !point) return border; const s = nearBorder(districts, point, NEAR_M); return s && borderWords(s); }, [point, border]);
  const kept = keptOff.map((b) => `Route avoids: ${b.text.replace(/^./, (x) => x.toLowerCase())}${b.road ? `, ${b.road}` : ''} (${b.keep!.replace(/^.*\((.*)\)$/, '$1')})`);
  // Move the pin and Finish job on the map itself, where a member reaches for them (F27), each with its icon (D95, U10 and U11).
  const link = (icon: RowIconName, text: string, onPress: () => void, label: string) => (
    <Pressable style={s.jobLink} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}><RowIcon name={icon} size={22} /><Text style={ui.linkText}>{text}</Text></Pressable>
  );
  const jobLinks = (
    <View style={s.jobLinks} testID="job-links">
      {/* With a warning about the point, moving it is a button of its own. */}
      {!check && link('pin', 'Move the pin', onMove, 'Move the pin')}
      {link('tick', 'Finish job', onFinishAsk, 'Finish job. Asks first')}
    </View>
  );
  // On a phone the address is in the bar under the map, before directions as after Stop (D95, U11).
  const low = !!point && !tab;
  // Beside its Allow button.
  const needs = point && trouble === 'location' ? `Sizeup needs your ${drive.access === 'settings' ? "exact location for directions. Allow it in the phone's settings." : 'location for directions'}` : null;
  const goNow = () => { onPage('drive'); go(null); if (planRoute) setWide((n) => n + 1); };
  const goText = planRoute ? 'Show the route' : 'Directions';
  const quick = (text: string, onPress: () => void, says = text) => (
    <Pressable style={[ui.btn, ui.main, s.sceneBtn]} onPress={onPress} accessibilityRole="button" accessibilityLabel={says}><Text style={[ui.btnText, ui.mainText]}>{text}</Text></Pressable>
  );
  const where = other ? `${other.name}, for ${head.top}` : [head.top, head.under].filter(Boolean).join(', ');
  useDirectionsNotice(showing && !scene, where, drive, now);
  useEffect(() => {
    if (AppState.currentState === 'background') return; // no position comes in then, so nothing here is newer
    setWidgetActiveJob(buildActiveJobWidget(where, drive, water.result ?? null, stops[0]?.text ?? null, now));
    setWidgetNearestWater(buildNearestWaterWidget(true, water.result ?? null));
    setWidgetNearby(buildNearbyWidget(warnings.feed, feed, point ?? null, now));
    if (wind.forecast) setWidgetConditions(buildConditionsWidget(wind.forecast, head.under ?? null, now));
  }, [where, drive, water.result, stops, warnings.feed, feed, point, wind.forecast, head.under, now]);

  const satellite = useSatelliteItem();
  // Only what is drawn on the map and how it is shown (D46). The menu is on the strip.
  const stack: StackItem[] = [
    ...(showing ? [
      { key: 'map', label: 'Job map', icon: 'map' as const, onPress: () => { onPage('drive'); toMap(); } },
      { key: 'sound', label: 'Spoken turns', icon: 'sound' as const, on: sound, onPress: () => onSound(!sound) },
    ] : []),
    ...(point ? [
      { key: 'hazards', label: 'Road hazards', icon: 'hazards' as const, on: hazards, onPress: () => onHazards(!hazards) },
      { key: 'limits', label: 'Height and load limits, fords', icon: 'limits' as const, on: limits, onPress: () => onLimits(!limits) },
      warningsItem(warned, onWarned),
      { key: 'wind', label: 'Wind arrows', icon: 'wind' as const, on: arrows, onPress: () => onArrows(!arrows) },
    ] : []),
    { key: 'topo', label: 'Contours and tracks', icon: 'topo', on: topo, onPress: () => onTopo(!topo) },
    ...satellite,
  ];
  const menuButton = tab && point ? <MenuButton onPress={() => onMenu(menu === 'menu' ? null : 'menu')} /> : null;
  const title = <Top title={looking && !point ? { top: job.locating ? 'Finding the address...' : 'Reading the shared link...', under: null } : head}
    onMenu={point ? undefined : () => { Keyboard.dismiss(); onMenu('menu'); }} />;
  const rows = { job, point: point!, now, water, roads, hotspots: hot, incidents: feed, failed: { fires: incidents.failed, hotspots: hotspots.failed }, warnings, onWay, gap: noLimits, border, warningsBorder, keptOff: kept, showMapped, onShowMapped: setShowMapped,
    onDirections: (p: Point, name: string) => { onPage('drive'); go({ point: p, name }); }, onPicked: pickWater };
  const said = mark ? markWords(mark, !!markOn) : null;
  /** From the strip: whatever is open in the menu closes. */
  const toPage = (p: Page) => { onMenu(null); onPage(p); };
  const words = picked ? strip(picked) : null;
  const pickedFrom = useWaterFrom(picked && picked.point.kind !== 'hydrant' ? picked.point : null);
  const aboutPicked = picked && picked.point.kind !== 'hydrant' ? aboutWater(picked.point, pickedFrom) : null;

  return (
    // One tree for every layout, so turning a tablet moves the panel and leaves the map as it is.
    <View style={{ flex: 1, paddingLeft: side ? tab!.panel : 0 }}>
      {guide && <Awake />}
      <WarningPage w={fullWarning} feed={warnings.feed} now={now} onBack={() => setFullWarning(null)} />
      <View style={{ flex: 1, overflow: 'hidden' }}>
      <Slid slide={slide} which="drive" testID="slide-drive">
      <FadeIn run={showing} style={{ flex: 1 }}>
      {showing ? (
        <View style={{ flex: 1 }} importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={covered}>
          <Directions key={`${to.lat},${to.lon}`} drive={drive} to={to} job={point!} hydrants={hydrants} coming={comes} acts={acts} items={items} undo={dismissed.undo} missing={missing} over={showMe} forecast={wind.forecast} windBusy={wind.busy} now={now} hotspots={hot} incidents={feed} warnings={warnings.feed} warned={warned} onWay={routeMarks}
            marker={marker} view={view} onView={onView} arrows={arrows} onArrows={onArrows} topo={topo} marks={marks} mark={mark?.id ?? null} onMark={pickMark} stack={stack} shown={!covered} tab={tab} />
        </View>
      ) : (
      <View style={{ flex: 1 }} importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={covered}>
        {!side && !low && title}

        {holding && point ? <View style={{ flex: 1, backgroundColor: c.page }} testID="map-hold" /> : point || start ? (
          <JobMap key={point ? `${point.lat},${point.lon}` : 'suburb'} onGoTo={(p, name, what) => { onPage('drive'); go({ point: p, name, what: what ?? 'the incident' }); }} getAlso={getAlso} point={point} start={start} original={original}
            hydrants={water.result?.hydrants ?? []} mapped={showMapped ? water.result?.mapped ?? [] : []}
            scene={scene} way={planRoute?.points} wayFrom={plan?.from.station ? 'Station' : 'Start'} showWay={wide}
            you={drive.you} marker={marker} wind={point ? windNow : undefined} arrows={arrows} topo={topo} hotspots={hot} incidents={feed} warnings={warnings.feed ?? (warnings.failed ? null : undefined)} warned={warned} onWay={routeMarks} single={single} picked={picked} onPicked={pickWater} marks={marks} mark={mark?.id ?? null} onMark={pickMark}
            said={notes.map((t) => (
              <Pressable key={t} style={s.note} onPress={() => { if (!tab) onPage('job'); }} accessibilityRole="button"><Text style={ui.warningText} numberOfLines={3}>{t}</Text></Pressable>
            ))}
            onTouched={driving ? toMap : undefined} still={driving && drive.trouble !== 'route'}
            onStrip={setMapStrip}
            stack={stack} shown={!covered}>
            {/* The same wind dot as the deployment map (D75), with the notices about missing data behind it. */}
            {point ? <WindDot f={wind.forecast} busy={wind.busy} now={now} notes={missing} items={items} undo={dismissed.undo} /> : <Toasts texts={missing} />}
          </JobMap>
        ) : looking ? <ActivityIndicator color={c.ink} style={{ flex: 1 }} /> : (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={ui.page} keyboardShouldPersistTaps="handled">
            {address ? <Text style={ui.body}>Not found in the address data on this {thing()}. Place the pin yourself to see it here.</Text> : (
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
      {showMe}
      </View>
      )}
      </FadeIn>
      </Slid>

      {slide.job && point && (
        <Slid slide={slide} which="job" testID="slide-job" importantForAccessibility={jobPage && !menu ? 'auto' : 'no-hide-descendants'} accessibilityElementsHidden={!jobPage || !!menu}>
          <JobPage {...rows} title={showing ? head : null} original={original} you={drive.you} marker={marker} picked={picked} />
        </Slid>
      )}
      </View>
      {/* Below both pages, so nothing in it moves when they do (D33). On a tablet, the panel. */}
      <View style={side ? [s.panel, { width: tab!.panel }] : tab && point ? { height: Math.round(winH * PANEL_UP) } : undefined} testID={tab ? 'panel' : undefined}>
      {side && <View importantForAccessibility={menu ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={!!menu}>{showing ? <DriveTop drive={drive} coming={comes} acts={acts} tab={tab!} /> : title}</View>}
      {tab && (side || point) && (
        <ScrollView style={s.rows} contentContainerStyle={{ paddingBottom: 12 }} testID="panel-rows" importantForAccessibility={menu ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={!!menu}>
          {point && <JobRows {...rows} tab={tab} listed={showing && side && tab.panel < 400 ? 2 : 3} />}
        </ScrollView>
      )}
      <View importantForAccessibility={menu ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={!!menu}>
      {showing ? !picked && <DirectionsBar drive={drive} now={now} title={where} onStop={stopFor(() => setScene(true))} tab={tab} menu={menuButton} /> : (
        <View style={[s.bar, point && !tab && s.footH, (picked || mark || mapStrip) && s.unseen]} pointerEvents={picked || mark || mapStrip ? 'none' : 'auto'} importantForAccessibility={picked || mark || mapStrip ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={!!picked || !!mark || mapStrip} testID={low ? 'job-bar' : undefined}>
          {check && <Warning stop={check.stop}>{check.text}</Warning>}
          {low && (
            <View style={s.sceneRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.lowTop} numberOfLines={2} accessibilityRole="header">{head.top}</Text>
                {!!head.under && <Text style={ui.small} numberOfLines={1}>{head.under}</Text>}
                {(says || needs) && <Text style={ui.name} accessibilityLiveRegion="polite">{says ?? needs}</Text>}
              </View>
              {check || waiting || looking ? null : trouble === 'location' ? quick('Allow', drive.allow, 'Allow location') : trouble === 'route' && !time ? null : quick(goText, goNow)}
            </View>
          )}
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
          {!low && says && <Text style={s.time} accessibilityLiveRegion="polite">{says}</Text>}
          {point && plan && (
            <View testID="planned">
              <Text style={ui.name}>{planRoute
                ? plan.from.station ? 'From your station, not where you are' : 'From the start you chose, not where you are'
                : plan.from.station ? `No way from your station on the maps on this ${thing()}` : `No way from that start on the maps on this ${thing()}`}</Text>
              {page === 'drive' && <Text style={ui.small}>{plan.from.name}. {trouble === 'location' ? '' : !planRoute ? '' : tooRough ? `The phone only knows where it is to about ${dist(drive.rough!)}. ` : 'No GPS yet. '}{planRoute && trouble !== 'location' ? 'Directions take over when there is a position.' : ''}</Text>}
            </View>
          )}
          {getVic}
          {page === 'drive' && planRoute && stops.length > 0 && <Warning>{`On the way: ${wayText(stops[0])}${further ? `. ${further} more${tab ? '' : ' on the Job page'}` : ''}`}</Warning>}
          {page === 'drive' && point && lostNow && (
            <Pressable style={ui.link} onPress={onStart} accessibilityRole="button"><Text style={ui.linkText}>{from ? 'Change start' : 'Choose a start'}</Text></Pressable>
          )}
          {point && !!drive.route && drive.rough !== null && <Text style={ui.small}>{roughLine(drive.rough)}</Text>}
          {point && drive.lost && <Text style={ui.name}>GPS lost. Showing your last position.</Text>}
          {!low && needs && <Text style={ui.name}>{needs}</Text>}
          {err && <Warning>{err}</Warning>}
          {(!looking || menuButton) && (!low || check || waiting) && (
            <View style={[s.row, tab && { alignItems: 'center' }]}>
              {looking ? <View style={{ flex: 1 }} /> : point ? (
                <>
                  {check && button('Move the pin', onMove, false)}
                  {trouble === 'location' ? button('Allow', drive.allow, true, 'Allow location')
                    : trouble === 'route' && !time ? null
                    : waiting ? <><Finding /><>{button('Stop', stopFor(() => {}), false, 'Stop finding the way')}</></>
                    : button(goText, goNow, true)}
                </>
              )
                : address ? button('Place the pin', onMove, true, 'Place the pin on the map')
                : shortlink ? button('Place the pin', onMove, true, 'Place the pin on the map')
                : button('Place the pin', onMove, true)}
              {menuButton}
            </View>
          )}
          {!looking && fallback && (
            <Pressable style={ui.link} onPress={() => open(fallback)} accessibilityRole="link" accessibilityLabel="Open in Google Maps, since Sizeup can't give directions here">
              <Text style={ui.linkText}>Open in Google Maps</Text>
            </Pressable>
          )}
          {!looking && point && !waiting && jobLinks}
        </View>
      )}
      {/* A tapped hydrant's words lie over the bar, which keeps its place, so the map stays the same size and doesn't move. */}
      {picked && words && (
        <View style={[s.bar, s.footH, !showing && s.pickedOver]} accessibilityLiveRegion="polite" testID="picked-bar">
          {check && <Warning stop={check.stop}>{check.text}</Warning>}
          <View style={s.pickedHead}>
            <View style={{ flex: 1 }}>
              <Text style={ui.name}>{words.title}. {words.how}</Text>
              {aboutPicked ? <>
                <Text style={ui.body} selectable>{aboutPicked.what}</Text>
                <Text style={ui.small} selectable>{aboutPicked.source}</Text>
              </> : <Text style={ui.small}>{words.source}</Text>}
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
      {point && !tab && <PageStrip page={jobPage ? 'job' : 'drive'} onPage={toPage} slide={slide} menu={!!menu} onMenu={() => onMenu(menu === 'menu' ? null : 'menu')} />}
      </View>
      {menu && (
        <View style={[s.over, !!point && !tab && s.overStrip, side && { right: undefined, width: tab!.panel }]} testID="menu-over">
          {menu === 'menu' ? <Menu onOpen={onMenu} onPin={() => { onMenu(null); onMove(); }} onClose={point && !tab ? undefined : () => onMenu(null)} onFinish={onFinishAsk} placed={!!point} />
            : menu === 'warnings' ? <WarningsList from={point} fromName="the job" warnings={warnings} incidents={incidents} now={now} onBack={toMenu} />
            : menu === 'maps' ? <OfflineMaps suggest={point ? districtNear(districts, point) : null} now={now} onBack={toMenu} />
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
  panel: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: c.page, borderRightWidth: 1, borderRightColor: c.rule },
  rows: { flex: 1, borderTopWidth: 1, borderTopColor: c.rule },
  footH: { minHeight: 160, justifyContent: 'space-between' },
  unseen: { opacity: 0 },
  pickedOver: { position: 'absolute', left: 0, right: 0, bottom: 0, minHeight: '100%' },
  pickedHead: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  close: { minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center' },
  big: { minHeight: 72 },
  jobLinks: { flexDirection: 'row', gap: 24, marginTop: -6, marginBottom: -8 },
  jobLink: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8 },
  lowTop: { color: c.ink, fontFamily: font.bold, fontSize: 20, lineHeight: 26 },
  sceneRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sceneBtn: { minHeight: 56, paddingHorizontal: 20 },
  wait: { flex: 2, minHeight: 72, overflow: 'hidden', backgroundColor: c.rule, borderRadius: 8 },
  waitLine: { position: 'absolute', left: 0, bottom: 0, height: 5, width: '35%', backgroundColor: c.azure },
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

/** F17 (D58): the main button while the way is worked out: grey, with a line running along its foot, and after 10 s how long it has been. */
function Finding() {
  const { mode, ui } = useLook();
  const st = sheet(mode);
  const [w, setW] = useState(0);
  const [secs, setSecs] = useState(0);
  const run = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const t = setInterval(() => setSecs((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    AccessibilityInfo.isReduceMotionEnabled().then((still) => {
      if (still) return;
      loop = Animated.loop(Animated.timing(run, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }));
      loop.start();
    }, () => {});
    return () => loop?.stop();
  }, [run]);
  return (
    <View style={st.wait} onLayout={(e) => setW(e.nativeEvent.layout.width)} accessible accessibilityRole="progressbar" accessibilityLabel={secs >= 10 ? `Finding the way, ${secs} seconds` : 'Finding the way'} testID="finding">
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 8 }}>
        <Text style={[ui.btnText, st.bigText]}>Finding the way</Text>
        {secs >= 10 && <Text style={ui.small}>Still working it out: {secs} s</Text>}
      </View>
      <Animated.View style={[st.waitLine, { transform: [{ translateX: run.interpolate({ inputRange: [0, 1], outputRange: [-0.35 * w, w] }) }] }]} />
    </View>
  );
}
