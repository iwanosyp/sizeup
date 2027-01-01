// Sizeup: find the job (typed, link, share, clipboard, map), show the point on the job map, move it, Go.
// Conditions (N2), offline district packs (N3), water (N4), roads (N5), settings and safety (N6).
import { WarningsListPage } from './src/WarningsList.tsx';
import { AtkinsonHyperlegible_400Regular, AtkinsonHyperlegible_700Bold, useFonts } from '@expo-google-fonts/atkinson-hyperlegible';
import * as Clipboard from 'expo-clipboard';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AppState, BackHandler, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { addressPacks, findAddress as lookUp, localities, nearestLocality } from './src/addresses.ts';
import { dropOldCopies } from './src/builtIn.ts';
import { warmRouting } from './src/warmRouting.ts';
import { districts, warmState } from './src/basemap.ts';
import { OfflineMaps } from './src/OfflineMaps.tsx';
import { districtNear, districtOf, packSummary } from './src/packs.ts';
import { setJobOpen } from './src/backgroundUpdate.ts';
import { dailyUpdate, installed, onPacksChanged } from './src/packStore.ts';
import { ChoosePlace } from './src/ChoosePlace.tsx';
import type { Start } from './src/nav/usePlan.ts';
import { AreaPicker } from './src/AreaPicker.tsx';
import { Disclaimer } from './src/Disclaimer.tsx';
import { CrashNote, sendCrashes } from './src/crashStore.ts';
import { DEFAULTS, loadSettings, NOTICE, saveSettings, type Settings, SETUP } from './src/settings.ts';
import { Setup } from './src/Setup.tsx';
import { forgetPhotos, SatelliteProvider } from './src/Satellite.tsx';
import { SettingsScreen } from './src/SettingsScreen.tsx';
import { Sources } from './src/About.tsx';
import { type MenuPage, type Page } from './src/Pages.tsx';
import { Feedback } from './src/Feedback.tsx';
import { type JobSummary, TEST_BUILD } from './src/feedback.ts';
import type { Match } from './src/address.ts';
import { movedBy, startsByItself } from './src/check.ts';
import { IconKey } from './src/IconKey.tsx';
import { OpenKeyProvider } from './src/openKey.ts';
import { type Job, makeJob, nice, readsAsJob, type Source, withMatch } from './src/job.ts';
import { JobScreen } from './src/JobScreen.tsx';
import { touched } from './src/anyTap.ts';
import { stationName } from './src/placeRows.ts';
import { ask as askLocation } from './src/nav/gps.ts';
import { LookMap } from './src/LookMap.tsx';
import { PlacePoint } from './src/PlacePoint.tsx';
import { AddressScreen } from './src/AddressScreen.tsx';
import { googleMapsUrl, type Point } from './src/location.ts';
import { resolveShortLink } from './src/shortlink.ts';
import { modeFor, palettes } from './src/theme.ts';
import { LookProvider, useLook } from './src/ui.tsx';
import { coverMaps } from './modules/sizeup-cover';
import { type Launch, launchText, onNewIntent, takeLaunch } from './modules/sizeup-intent';
import { type Deployment, start as newDeployment } from './src/deployment.ts';
import { deployments, pasts } from './src/deploymentDisk.ts';
import { placeOf } from './src/pastDeployment.ts';
import { PastScreen } from './src/PastScreen.tsx';
import type { Finished } from './src/pastStore.ts';
import { type Loaded, NOT_SAVED } from './src/deploymentStore.ts';
import { DeploymentScreen } from './src/DeploymentScreen.tsx';
import { thing } from './src/tablet.ts';
import { type Fit, type From, readGrid, within } from './src/grid.ts';
import { GridScreen } from './src/GridScreen.tsx';
import { setDeploymentEdit, setDeploymentMarks, setMarkedWater } from './src/markedWaterStore.ts';
import { NO_ADDRESSES_OPEN, NO_MAPS_YET, NoMaps } from './src/trouble.ts';
import { parseWidgetAction } from './src/widgets.ts';
import { setWidgetActiveJob, setWidgetDeployment, setWidgetLook, setWidgetNearestWater, setWidgetQuickLaunch } from './src/widgetStore.ts';
import { parseIncidentLink } from './src/incidentPush.ts';
import { requestNotifyPermission } from './modules/sizeup-notify';

const CLIP_MAX = 2000;

function Sizeup() {
  // On a phone the fonts come from the app at once. In the browser they are downloads, and the
  // heading font is 0.8 MB: the first screen waits only for the two small ones (P15, theme.ts).
  const heading = { GentiumBookPlus_700Bold: require('./assets/fonts/GentiumBookPlus-Bold.ttf') };
  const [fonts] = useFonts({ AtkinsonHyperlegible_400Regular, AtkinsonHyperlegible_700Bold, ...(Platform.OS === 'web' ? {} : heading) });
  useFonts(Platform.OS === 'web' ? heading : {});
  const [job, setJob] = useState<Job | null>(null);
  const [nudging, setNudging] = useState(false);
  // Road hazards, limits and fords, and warnings (D109), switched off for one job only: on again for the next (D46).
  // The same for a deployment, kept while a job is open on top of it (D47).
  const [offOn, setOffOn] = useState<{ started: number; hazards?: boolean; limits?: boolean; warnings?: boolean }>({ started: 0 });
  const [offFor, setOffFor] = useState<{ job: number; hazards?: boolean; limits?: boolean; warnings?: boolean }>({ job: 0 });
  const [page, setPage] = useState<Page>('drive'); // Drive or Job (D21)
  const [menu, setMenu] = useState<MenuPage | null>(null); // the menu or one of its pages, over the job
  const [sources, setSources] = useState(false); // Sources and about, from Settings with no job
  const [driving, setDriving] = useState(false); // the directions screen, in place of the job map
  const [finishing, setFinishing] = useState(false); // Back on the job map: asked before it goes
  const [finished, setFinished] = useState(false); // a job was just finished: offer feedback
  const [feedback, setFeedback] = useState(false);
  const [jobSummary, setJobSummary] = useState<JobSummary | null>(null);
  const jobSummaryRef = useRef<JobSummary | null>(null);
  const directionsUp = useRef(false); // and it is really showing, not still finding the way
  // Picking a point with no job yet: Cancel goes back to the address screen.
  const [picking, setPicking] = useState(false);
  const [looking, setLooking] = useState(false); // the map from the menu (F46)
  const [centre, setCentre] = useState<Point | null>(null); // the middle of the member's area
  const [listing, setListing] = useState(false); // Warnings and incidents, from the address screen's line (D71)
  // Choosing the station, or a start for one job (D54). Drawn over whatever is open, which carries on.
  const [iconKey, setIconKey] = useState(false);
  const openKey = useCallback(() => setIconKey(true), []);
  const [choosing, setChoosing] = useState<'station' | 'start' | null>(null);
  const [startFor, setStartFor] = useState<{ job: number; start: Start } | null>(null);
  const [clip, setClip] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [ready, setReady] = useState(false); // settings read, so it is known whether the disclaimer is agreed
  const areaRef = useRef<string | null>(null);
  areaRef.current = settings.area;
  const settingsRef = useRef<Settings>(DEFAULTS);
  settingsRef.current = settings;
  const [about, setAbout] = useState(false); // the Settings and about screen, when open
  const change = useCallback((next: Settings) => { settingsRef.current = next; setSettings(next); saveSettings(next); }, []);
  const [areas, setAreas] = useState<string[] | null>(null); // the area picker, when open
  const [maps, setMaps] = useState(false); // the Offline maps screen, when open
  const [areaDistrict, setAreaDistrict] = useState<string | null>(null);
  const [packNote, setPackNote] = useState<string | null>(null);
  const [packList, setPackList] = useState<string | null>(null);
  const [noMaps, setNoMaps] = useState(false); // no district on the phone yet (D119)
  // Clipboard text already used or dismissed, so it is not offered again.
  const seenClip = useRef<string | null>(null);
  const jobRef = useRef<Job | null>(null);
  jobRef.current = job;
  setJobOpen(!!job);
  // Strike team marks (N17). While one is open Sizeup opens on it;
  // a job opens on top, and Find a place shows the address screen over it.
  const [deployment, setDeployment] = useState<Loaded | { state: 'loading' }>({ state: 'loading' });
  const [finding, setFinding] = useState(false);
  // Find a place on a deployment (N17 step 5): what grid references are measured from, the square
  // being looked at, and a square to mark in once back on the deployment.
  const [findFrom, setFindFrom] = useState<{ point: Point; name: 'the truck' | 'your Staging mark' } | null>(null);
  const [gridFit, setGridFit] = useState<{ text: string; typed: string; fit: Fit; near: string | null } | null>(null);
  const [findTyped, setFindTyped] = useState('');
  const [markAt, setMarkAt] = useState<{ point: Point; why: string } | null>(null);
  const gridFrom = useMemo<From>(() => findFrom ?? (centre ? { point: centre, name: 'your area' } : null), [findFrom, centre]);
  // Past deployments (N24): their own screen, reached only with none open.
  const [past, setPast] = useState(false);
  const [pastCount, setPastCount] = useState(0);
  const [justFinished, setJustFinished] = useState(false);
  useEffect(() => { let live = true; if (!past) pasts.list().then((l) => { if (live) setPastCount(l.length); }, () => {}); return () => { live = false; }; }, [past, deployment.state]);
  useEffect(() => { if (job) setJustFinished(false); }, [job]);
  const [deploymentNote, setDeploymentNote] = useState<string | null>(null);
  const deployed = deployment.state === 'open' || deployment.state === 'unreadable';
  // Water marked on the deployment, for every map and nearest list, a job's included; none once it ends.
  const openNow = useRef<Deployment | null>(null);
  openNow.current = deployment.state === 'open' ? deployment.deployment : null;
  useEffect(() => { setMarkedWater(deployment.state === 'open' ? deployment.deployment.water : []); setDeploymentMarks(deployment.state === 'open' ? deployment.deployment.marks : []); }, [deployment]);
  useEffect(() => {
    let live = true;
    deployments.load().then((l) => { if (live) setDeployment(l); }, () => { if (live) setDeployment({ state: 'unreadable' }); });
    return () => { live = false; };
  }, []);
  const startDeployment = useCallback(async () => {
    const d = newDeployment(Date.now());
    if (await deployments.save(d)) { setDeploymentNote(null); setFinding(false); setJustFinished(false); setDeployment({ state: 'open', deployment: d, note: null }); }
    else setDeploymentNote(NOT_SAVED);
  }, []);
  // A change is saved before it is shown (plan, What is saved).
  // One at a time, each on the last one saved, so a message dismissed as a mark goes on loses neither (X19).
  const changing = useRef<Promise<unknown>>(Promise.resolve());
  const inTurn = useCallback((next: (cur: Deployment | null) => Deployment | null) => {
    const run = changing.current.then(async () => {
      const d = next(openNow.current);
      if (!d || !(await deployments.save(d))) return false;
      openNow.current = d;
      setDeployment((cur) => ({ state: 'open', deployment: d, note: cur.state === 'open' ? cur.note : null }));
      return true;
    });
    changing.current = run.catch(() => {});
    return run;
  }, []);
  const changeDeployment = useCallback((d: Deployment) => inTurn((cur) => (cur ? (cur.started === d.started ? { ...d, quieted: cur.quieted } : d) : null)), [inTurn]);
  const quietDeployment = useCallback((quieted: string[]) => inTurn((cur) => cur && { ...cur, quieted }), [inTurn]);
  useEffect(() => { setDeploymentEdit({ now: () => openNow.current, change: changeDeployment }); return () => setDeploymentEdit(null); }, [changeDeployment]);
  /** Finish: kept in Past deployments first, then closed. One that can't be read is only deleted. */
  const endDeployment = useCallback((): Promise<Finished['state']> => {
    const run = changing.current.then(async (): Promise<Finished['state']> => {
      let r: Finished;
      const open = openNow.current;
      if (open) {
        const at = placeOf(open);
        // Its name is a nicety: finishing never waits long for it.
        const near = at && await Promise.race([nearestLocality(at).catch(() => null), new Promise<null>((ok) => { setTimeout(() => ok(null), 1500); })]);
        r = await pasts.finish(near && nice(near), Date.now());
      } else r = (await deployments.end()) ? { state: 'done', kept: false } : { state: 'not-closed' };
      if (r.state === 'done') { openNow.current = null; setDeployment({ state: 'none' }); setFinding(false); setJustFinished(r.kept); }
      return r.state;
    });
    changing.current = run.catch(() => {});
    return run;
  }, []);

  // Directions start by themselves, once, for an exact point and for an estimated one whose road
  // is within 1 km (D76, check.ts startsByItself). Not for one
  // already sent to Google Maps or Waze, or once the crew has chosen another place.
  const started = useRef(0);
  useEffect(() => {
    if (!job?.point || started.current === job.receivedAt || job.locating || job.resolving) return;
    started.current = job.receivedAt;
    if (startsByItself(job)) setDriving(true);
  }, [job]);

  /** Look for an address in the pack and put the result on the job (if it is still the same job). */
  const findAddress = useCallback((receivedAt: number, text: string, exact = false) => {
    lookUp(text, areaRef.current, exact)
      .then(
        (m) => setJob((cur) => (cur && cur.receivedAt === receivedAt ? withMatch(cur, m) : cur)),
        (e) => setJob((cur) => (cur && cur.receivedAt === receivedAt ? { ...cur, locating: false, note: e instanceof NoMaps ? NO_MAPS_YET : NO_ADDRESSES_OPEN } : cur)),
      );
  }, []);

  const start = useCallback((text: string, source: Source) => {
    const j = makeJob(text, source);
    setNudging(false);
    setPage('drive'); setMenu(null); setSources(false); setIconKey(false);
    setDriving(false); setFinishing(false); setFinished(false); setFeedback(false);
    setPicking(false);
    setPast(false);
    setLooking(false); setListing(false); // drawn before a job, so they would hide it (X6)
    setAbout(false);
    setMaps(false);
    setAreas(null); setChoosing(null);
    setJob(j);
    if (j.locating) findAddress(j.receivedAt, j.address ?? text);
    if (j.shortlink) {
      resolveShortLink(j.shortlink).then((r) => {
        setJob((cur) => {
          if (!cur || cur.receivedAt !== j.receivedAt) return cur;
          if (r.kind === 'point') return { ...cur, point: r.point, original: r.point, note: r.note ?? null, resolving: false, found: r };
          if (r.kind === 'address') { findAddress(cur.receivedAt, r.query); return { ...cur, address: r.query, resolving: false, locating: true }; }
          return { ...cur, resolving: false, note: r.kind === 'failed' ? `${r.reason} You can open the link in Google Maps, or place the pin yourself.` : null };
        });
      });
    }
  }, [findAddress]);

  /** A row of the address list was tapped: its own point, with no second search. */
  const startRow = useCallback((text: string, m: Match) => {
    setDriving(false); setFinished(false); setPage('drive'); setMenu(null);
    setJob(withMatch({ ...makeJob(text, 'typed'), locating: false }, m));
  }, []);

  const fromLaunch = useCallback((l: Launch | null) => {
    const widgetAction = parseWidgetAction(l?.data);
    if (widgetAction) {
      setMenu(null);
      setAbout(false);
      setMaps(false);
      setSources(false);
      if (widgetAction === 'map') {
        setLooking(true);
      } else if (widgetAction === 'find') {
        setLooking(false);
        if (deployment.state === 'open') setFinding(true);
      } else if (widgetAction === 'paste') {
        setLooking(false);
        void Clipboard.getStringAsync().then((raw) => {
          const t = raw.trim();
          if (t && t.length <= CLIP_MAX && readsAsJob(t)) start(t, 'clipboard');
        }).catch(() => {});
      } else if (widgetAction === 'deployment' || widgetAction === 'mark') {
        setLooking(false);
        setFinding(false);
      } else if (widgetAction === 'job') {
        setLooking(false);
      }
      return;
    }
    const incident = parseIncidentLink(l?.data);
    if (incident) {
      setLooking(false);
      setMenu(null);
      setAbout(false);
      setMaps(false);
      setSources(false);
      setPage('drive');
      setJob({ ...makeJob('', 'link'), title: incident.title, point: incident.point, original: incident.point });
      setDriving(true);
      return;
    }
    const text = launchText(l);
    if (text) start(text, l?.action?.endsWith('VIEW') ? 'link' : 'shared');
  }, [start, deployment.state]);

  const readClipboard = useCallback(async () => {
    if (jobRef.current) return;
    try {
      const t = (await Clipboard.getStringAsync()).trim();
      setClip(t && t.length <= CLIP_MAX && t !== seenClip.current && readsAsJob(t) ? t : null);
    } catch { setClip(null); }
  }, []);


  // The district the member's area is in, and what is on the phone, for the address screen.
  const refreshPacks = useCallback(async () => {
    const ps = await installed();
    setPackList(packSummary(ps));
    setNoMaps(!ps.length);
    const area = areaRef.current;
    const c = area ? (await addressPacks().catch(() => [])).map((o) => o.pack.centre(area)).find(Boolean) : undefined;
    // Until the area's own district is on the phone its middle isn't known: the station stands in for it (D119).
    const st = settingsRef.current.station?.point ?? null;
    setCentre(c ? { lat: c.lat, lon: c.lon } : st);
    setAreaDistrict(c ? districtOf(districts, c) : st && districtNear(districts, st));
  }, []);
  useEffect(() => { refreshPacks(); return onPacksChanged(refreshPacks); }, [refreshPacks, settings.area, settings.station]);
  /** The area is the locality the station is in (F4), when the station is set. */
  const stationArea = (p: Point) => { nearestLocality(p).then((area) => { if (area) change({ ...settingsRef.current, area }); }, () => {}); };
  // The first maps have arrived: the area can be set from the station, and a job that came before them found.
  const hadNone = useRef(false);
  useEffect(() => {
    if (noMaps) { hadNone.current = true; return; }
    if (!hadNone.current) return;
    hadNone.current = false;
    const { area, station } = settingsRef.current, j = jobRef.current;
    if (!area && station) stationArea(station.point);
    if (j && !j.point && j.note === NO_MAPS_YET) {
      setJob({ ...j, note: null, locating: true });
      findAddress(j.receivedAt, j.address ?? j.text);
    }
  }, [noMaps]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { warmState?.(); }, []); // not there where a test stands in for basemap.ts
  useEffect(() => { warmRouting(); dropOldCopies?.(); }, []);

  // Once a day, with no job open and on Wi-Fi, bring the packs up to date.
  const update = useCallback(() => {
    if (jobRef.current) return;
    dailyUpdate().then((n) => n && setPackNote(n), () => {});
  }, []);

  useEffect(() => {
    // Settings first, so a job that opened the app knows whether to go straight through.
    let live = true;
    loadSettings().catch(() => DEFAULTS).then((st) => {
      if (!live) return;
      const s2 = { ...DEFAULTS, ...st };
      settingsRef.current = s2; setSettings(s2); setReady(true);
      fromLaunch(takeLaunch());
    });
    const sub = onNewIntent(fromLaunch);
    readClipboard();
    update();
    const app = AppState.addEventListener('change', (st) => { if (st === 'active') { readClipboard(); update(); setNow(Date.now()); } });
    const tick = setInterval(() => setNow(Date.now()), 30000);
    return () => { live = false; sub.remove(); app.remove(); clearInterval(tick); };
  }, [fromLaunch, readClipboard, update]);

  // Crash reports (B17), once the notice that names them is agreed, and again on each return, for signal. Never waited for.
  const told = ready && settings.notice >= NOTICE;
  useEffect(() => {
    if (!told) return;
    void sendCrashes(settings.crashReports);
    const app = AppState.addEventListener('change', (st) => { if (st === 'active') void sendCrashes(settings.crashReports); });
    return () => app.remove();
  }, [told, settings.crashReports]);

  // Back: close the moving map, a menu page, the menu, the Job page, then directions to the job map, then go from the job to the address screen.
  // Listened for once, so whatever is open on a screen (a tapped mark, the layers) always hears Back before this does.
  const onBack = useRef<() => boolean>(() => false);
  onBack.current = () => {
    if (iconKey) { setIconKey(false); return true; }
    if (choosing) { setChoosing(null); return true; }
    if (feedback) { setFeedback(false); return true; }
    if (finishing) { setFinishing(false); return true; }
    if (areas) { setAreas(null); return true; }
    if (maps) { setMaps(false); return true; }
    if (sources) { setSources(false); return true; }
    if (listing) { setListing(false); return true; }
    if (about) { setAbout(false); return true; }
    if (picking) { setPicking(false); return true; }
    if (nudging) { setNudging(false); return true; }
    if (menu) { setMenu(menu === 'menu' ? null : menu === 'about' ? 'settings' : 'menu'); return true; }
    if (page === 'job') { setPage('drive'); return true; }
    if (driving && directionsUp.current) { setDriving(false); return true; }
    if (job) { setFinishing(true); return true; }
    if (gridFit) { setGridFit(null); return true; }
    if (past) { setPast(false); return true; }
    if (finding) { setFinding(false); return true; }
    return false;
  };
  useEffect(() => {
    const h = BackHandler.addEventListener('hardwareBackPress', () => onBack.current());
    return () => h.remove();
  }, []);

  // A page over the map (What the icons mean, choosing a place) leaves the map under it, still listening. After every
  // draw, so this one is always the last to have asked and hears Back first: Back closes the page, not the map.
  useEffect(() => {
    if (!iconKey && !choosing) return;
    const h = BackHandler.addEventListener('hardwareBackPress', () => onBack.current());
    return () => h.remove();
  });

  const finish = () => {
    const snap = jobSummaryRef.current ? { ...jobSummaryRef.current, ...(job ? { openSeconds: Math.max(0, Math.round((Date.now() - job.receivedAt) / 1000)) } : {}) } : null;
    jobSummaryRef.current = null;
    forgetPhotos(); setDriving(false); setFinishing(false); setJob(null); setFinding(false); readClipboard();
    if (TEST_BUILD && !openNow.current) { setJobSummary(snap); setFinished(true); setFeedback(true); }
    else { setJobSummary(null); setFinished(TEST_BUILD); }
  };
  const openAreas = () => { localities().then(setAreas, () => setAreas([])); };
  /** Settings, from the first screen or from a job's menu. In a job the area can't be changed: it would close the job. */
  const settingsScreen = (back: () => void, toSources: () => void, onArea?: () => void) => (
    <SettingsScreen area={settings.area} onArea={onArea} station={settings.station ? stationName(settings.station) : null} onStation={() => setChoosing('station')}
      look={settings.look} onLook={(look) => change({ ...settingsRef.current, look })}
      marker={settings.marker} onMarker={(marker) => change({ ...settingsRef.current, marker })}
      truck={settings.truck} onTruck={(truck) => change({ ...settingsRef.current, truck })} view={settings.view} onView={(view) => change({ ...settingsRef.current, view })}
      arrows={settings.arrows} onArrows={(arrows) => change({ ...settingsRef.current, arrows })}
      topo={settings.contours} onTopo={(contours) => change({ ...settingsRef.current, contours })}
      crashReports={settings.crashReports} onCrashReports={(crashReports) => change({ ...settingsRef.current, crashReports })}
      incidentAlerts={settings.incidentAlerts} onIncidentAlerts={(incidentAlerts) => { change({ ...settingsRef.current, incidentAlerts }); if (incidentAlerts) void requestNotifyPermission(); }}
      onSources={toSources} onBack={back} />
  );
  const since = deployment.state === 'open' ? deployment.deployment.started : 0;
  const dOff = offOn.started === since ? offOn : { started: since };
  const off = job && offFor.job === job.receivedAt ? offFor : { job: job?.receivedAt ?? 0 };
  const from: Start | null = job && startFor?.job === job.receivedAt ? startFor.start : null; // never the station unasked (D113)
  const mode = modeFor(settings.look, useColorScheme());
  useLayoutEffect(() => coverMaps(mode), [mode]); // before a map is made
  const activeDep = deployment.state === 'open' ? deployment.deployment : null;
  useEffect(() => { setWidgetLook(mode); }, [mode]);
  useEffect(() => {
    setWidgetQuickLaunch({ deploymentActive: !!activeDep, deploymentName: activeDep?.brief?.team ?? activeDep?.brief?.sector ?? null });
    if (!activeDep) setWidgetDeployment(null);
  }, [activeDep]);
  useEffect(() => {
    if (!job) {
      setWidgetActiveJob(null);
      setWidgetNearestWater({ jobActive: false, hydrants: [], unverified: [] });
    }
  }, [job]);

  const root = [s.root, { backgroundColor: palettes[mode].page }];
  if (!fonts) return <View style={root} />;

  return (
    <LookProvider value={mode}>
    <SatelliteProvider on={settings.satellite === true} set={(satellite) => change({ ...settingsRef.current, satellite })}
      told={settings.satelliteTold === true} onTold={() => change({ ...settingsRef.current, satelliteTold: true })}>
    <OpenKeyProvider value={openKey}>
    <SafeAreaProvider>
    {/* Android draws edge to edge: keep clear of the status bar and the gesture or button bar, with a little more (Alex). */}
    <SafeAreaView style={root} edges={['top', 'bottom', 'left', 'right']} onStartShouldSetResponderCapture={touched}>
      <StatusBar style={mode === 'day' ? 'dark' : 'light'} />
      <KeyboardAvoidingView style={s.inner} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
        <View style={{ flex: 1 }} importantForAccessibility={choosing || iconKey ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={!!choosing || iconKey}>
        {!ready ? null : settings.notice < NOTICE ? (
          // Before anything else, a shared job included: it opens once this is agreed (D23).
          <Disclaimer onAgree={() => { change({ ...settingsRef.current, notice: NOTICE }); askLocation().catch(() => {}); }} />
        ) : settings.setup < SETUP && !job ? (
          // Once, after the notice (F4): truck, station and its area, then maps. A job comes first.
          <Setup truck={settings.truck} onTruck={(truck) => change({ ...settingsRef.current, truck })}
            onStation={(station) => { change({ ...settingsRef.current, station }); stationArea(station.point); }}
            district={settings.station ? districtNear(districts, settings.station.point) : areaDistrict} area={settings.area} near={centre} now={now}
            onDone={() => change({ ...settingsRef.current, setup: SETUP })} />
        ) : feedback ? (
          <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
            <Feedback startOpen summary={jobSummary} onDone={() => { setFeedback(false); setFinished(false); setJobSummary(null); }} />
          </ScrollView>
        ) : areas ? (
          <AreaPicker areas={areas} current={settings.area}
            onCancel={() => setAreas(null)}
            onPick={(area) => { change({ ...settingsRef.current, area }); setAreas(null); }} />
        ) : maps ? (
          <OfflineMaps suggest={areaDistrict} now={now} onBack={() => setMaps(false)} />
        ) : sources ? (
          <Sources now={now} onBack={() => setSources(false)} back={about ? 'Back to Settings' : 'Back'} />
        ) : about ? (
          settingsScreen(() => setAbout(false), () => setSources(true), openAreas)
        ) : listing ? (
          <WarningsListPage from={centre} fromName={settings.area ? nice(settings.area) : 'your area'} now={now} onBack={() => setListing(false)} />
        ) : looking ? (
          <LookMap now={now} area={centre} marker={settings.marker} truck={settings.truck}
            arrows={settings.arrows} onArrows={(arrows) => change({ ...settingsRef.current, arrows })}
            hazards={!dOff.hazards} onHazards={(on) => setOffOn({ ...dOff, hazards: !on })} limits={!dOff.limits} onLimits={(on) => setOffOn({ ...dOff, limits: !on })} warned={!dOff.warnings} onWarned={(on) => setOffOn({ ...dOff, warnings: !on })}
            onBack={() => setLooking(false)}
            onDirections={(pt, name) => { setLooking(false); setDriving(false); setPage('drive'); setMenu(null); setJob({ ...makeJob('', 'map'), title: name, point: pt, original: pt }); setDriving(true); }} />
        ) : picking ? (
          <PlacePoint point={null} start={centre}
            onCancel={() => setPicking(false)}
            onDone={(pt) => { setDriving(false); setPage('drive'); setMenu(null); setJob({ ...makeJob('', 'map'), point: pt, original: pt }); setPicking(false); }} />
        ) : job && nudging ? (
          <PlacePoint point={job.point} original={job.original} start={job.match?.level === 'locality' ? job.match.point : centre}
            moved={movedBy(job) >= 1 ? { metres: movedBy(job), onPutBack: () => { setDriving(false); setJob({ ...job, point: job.original }); setNudging(false); } } : null}
            onCancel={() => setNudging(false)}
            onDone={(p) => { setDriving(false); setJob({ ...job, point: p }); setNudging(false); }} />
        ) : job ? (
          <JobScreen key={job.receivedAt} job={job} now={now} from={from} onStart={() => setChoosing('start')}
            onSummary={(sum) => { jobSummaryRef.current = sum; }}
            onMove={() => { setMenu(null); setNudging(true); }}
            onAddress={(a) => { setJob({ ...job, address: a, locating: true, match: null }); findAddress(job.receivedAt, a); }}
            onPick={(t) => { started.current = job.receivedAt; setDriving(false); setJob({ ...job, address: null, point: null, original: null, locating: true, match: null }); findAddress(job.receivedAt, t, true); }}
            onFinish={finish} onFinishAsk={() => { setMenu(null); setFinishing(true); }}
            page={page} onPage={setPage} menu={menu} onMenu={setMenu} settings={(back, toSources) => settingsScreen(back, toSources)}
            driving={driving} starting={!!job?.point && started.current !== job.receivedAt && !job.locating && !job.resolving && startsByItself(job)} onDriving={setDriving} onShowing={(up) => { directionsUp.current = up; }}
            marker={settings.marker} sound={settings.sound} onSound={(sound) => change({ ...settingsRef.current, sound })} truck={settings.truck}
            view={settings.view} onView={(view) => change({ ...settingsRef.current, view })}
            arrows={settings.arrows} onArrows={(arrows) => change({ ...settingsRef.current, arrows })}
            topo={settings.contours} onTopo={(contours) => change({ ...settingsRef.current, contours })}
            hazards={!off.hazards} onHazards={(on) => setOffFor({ ...off, hazards: !on })} limits={!off.limits} onLimits={(on) => setOffFor({ ...off, limits: !on })} warned={!off.warnings} onWarned={(on) => setOffFor({ ...off, warnings: !on })} />
        ) : deployment.state === 'loading' ? (
          <View style={{ flex: 1 }} />
        ) : deployed && finding && gridFit ? (
          <GridScreen text={gridFit.text} fit={gridFit.fit} near={gridFit.near} marker={settings.marker}
            from={gridFrom}
            onBack={() => setGridFit(null)}
            onMark={() => {
              const w = within(gridFit.fit);
              setMarkAt({ point: gridFit.fit.middle, why: `Placed in grid square ${gridFit.text}${w ? `, ${w}` : ''}. Move the pin to the spot if you can see it.` });
              setGridFit(null); setFinding(false);
            }}
            onDirections={() => {
              const { text, fit } = gridFit, w = within(fit);
              setGridFit(null); setFinding(false);
              setDriving(false); setPage('drive'); setMenu(null);
              setJob({ ...makeJob('', 'map'), title: `Grid ${text}${w ? `, ${w}` : ''}`, point: fit.middle, original: fit.middle });
              setDriving(true);
            }} />
        ) : deployed && !finding ? (
          <DeploymentScreen deployment={deployment.state === 'open' ? deployment.deployment : null}
            note={deployment.state === 'open' ? deployment.note : null} now={now} area={centre} marker={settings.marker}
            arrows={settings.arrows} onArrows={(arrows) => change({ ...settingsRef.current, arrows })} truckSet={settings.truck}
            hazards={!dOff.hazards} onHazards={(on) => setOffOn({ ...dOff, hazards: !on })} limits={!dOff.limits} onLimits={(on) => setOffOn({ ...dOff, limits: !on })} warned={!dOff.warnings} onWarned={(on) => setOffOn({ ...dOff, warnings: !on })}
            onFind={(point, name) => { setFindFrom(point && name ? { point, name } : null); setFindTyped(''); setFinding(true); }} markAt={markAt} onMarkAt={() => setMarkAt(null)} onSettings={() => setAbout(true)} onSources={() => setSources(true)} onMaps={() => { setPackNote(null); setMaps(true); }} onEnd={endDeployment} onChange={changeDeployment} onQuieted={quietDeployment}
            onDirections={(pt, name) => { setDriving(false); setPage('drive'); setMenu(null); setJob({ ...makeJob('', 'map'), title: name, point: pt, original: pt }); setDriving(true); }} />
        ) : past ? (
          <PastScreen now={now} onBack={() => setPast(false)}
            onCarryOn={(d) => { setPast(false); setJustFinished(false); setFinding(false); setDeployment({ state: 'open', deployment: d, note: null }); }} />
        ) : (
          <AddressScreen clip={clip}
            onPaste={() => { if (!clip) return; seenClip.current = clip; setClip(null); start(clip, 'clipboard'); }}
            onRow={startRow}
            onText={(text) => start(text, 'typed')}
            onPickOnMap={() => setPicking(true)}
            onLook={() => setLooking(true)}
            near={centre} onWarnings={() => setListing(true)}
            onGoogle={(typed) => { Linking.openURL(googleMapsUrl(typed)).catch(() => {}); }}
            area={settings.area} onArea={openAreas}
            packs={packList} noMaps={noMaps} packNote={packNote}
            onMaps={() => { setPackNote(null); setMaps(true); }}
            onSettings={() => setAbout(true)} onSources={() => setSources(true)}
            onFeedback={finished ? () => setFeedback(true) : undefined}
            note={deploymentNote}
            past={deployed ? null : { count: pastCount, justFinished, go: () => { setJustFinished(false); setPast(true); } }}
            grid={deployed && finding ? { from: gridFrom, typed: findTyped, onFit: (typed, fit, near) => { setFindTyped(typed); setGridFit({ text: readGrid(typed)?.text ?? typed, typed, fit, near }); } } : null}
            deployment={deployed
              ? { name: 'Back to the deployment', under: 'Your marks on the map', go: () => setFinding(false) }
              : { name: 'Start a deployment', under: `Strike team marks, kept on this ${thing()}`, go: startDeployment }} />
        )}
        {job && finishing && <Finishing onKeep={() => setFinishing(false)} onFinish={finish} />}
        </View>
        {iconKey && <View style={[s.over, { backgroundColor: palettes[mode].page, zIndex: 1 }]}><IconKey marker={settings.marker} onBack={() => setIconKey(false)} /></View>}
        {choosing && (
          <View style={[s.over, { backgroundColor: palettes[mode].page }]}>
            <ChoosePlace key={choosing} kind={choosing} area={settings.area} near={centre ?? job?.point ?? null}
              onCancel={() => setChoosing(null)}
              onClear={choosing === 'station' && settings.station ? () => { change({ ...settingsRef.current, station: null }); setChoosing(null); } : undefined}
              station={choosing === 'start' ? settings.station : null}
              onPick={(p, isStation = false) => {
                if (choosing === 'station') { change({ ...settingsRef.current, station: p }); stationArea(p.point); }
                else if (job) setStartFor({ job: job.receivedAt, start: { ...p, station: isStation } });
                setChoosing(null);
              }} />
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
    </SafeAreaProvider>
    </OpenKeyProvider>
    </SatelliteProvider>
    </LookProvider>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  inner: { flex: 1, paddingTop: 8, paddingBottom: 8 },
  over: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, paddingTop: 8, paddingBottom: 8 },
  ask: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopWidth: 1, padding: 16 },
  askIn: { gap: 12, width: '100%', maxWidth: 640, alignSelf: 'center' },
  askRow: { flexDirection: 'row', gap: 8 },
  askBtn: { flex: 1, minHeight: 60, justifyContent: 'center' },
});

/** Back on the job map asks first: finishing a job can't be undone. */
function Finishing({ onKeep, onFinish }: { onKeep: () => void; onFinish: () => void }) {
  const { c, ui } = useLook();
  return (
    <View style={[s.ask, { backgroundColor: c.page, borderTopColor: c.rule }]} accessibilityViewIsModal>
      <View style={s.askIn}>
      <Text style={ui.h2} accessibilityRole="header">Finish this job?</Text>
      <Text style={ui.body}>It is cleared from this {thing()}. This can't be undone.</Text>
      <View style={s.askRow}>
        <Pressable style={[ui.btn, s.askBtn]} onPress={onKeep} accessibilityRole="button"><Text style={ui.btnText}>Keep the job</Text></Pressable>
        <Pressable style={[ui.btn, s.askBtn]} onPress={onFinish} accessibilityRole="button"><Text style={ui.btnText}>Finish job</Text></Pressable>
      </View>
      </View>
    </View>
  );
}

export default function App() {
  return <CrashNote><Sizeup /></CrashNote>;
}
