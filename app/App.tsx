// Sizeup: find the job (typed, link, share, clipboard, map), show the point on the job map, move it, Go.
// Conditions (N2), offline district packs (N3), water (N4), roads (N5), settings and safety (N6).
import { AtkinsonHyperlegible_400Regular, AtkinsonHyperlegible_700Bold, useFonts } from '@expo-google-fonts/atkinson-hyperlegible';
import * as Clipboard from 'expo-clipboard';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AppState, BackHandler, Linking, Pressable, ScrollView, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { addressPacks, findAddress as lookUp, localities } from './src/addresses.ts';
import { districts } from './src/basemap.ts';
import { OfflineMaps } from './src/OfflineMaps.tsx';
import { districtOf } from './src/packs.ts';
import { dailyUpdate, installed, onPacksChanged } from './src/packStore.ts';
import { AreaPicker } from './src/AreaPicker.tsx';
import { Disclaimer } from './src/Disclaimer.tsx';
import { DEFAULTS, loadSettings, NOTICE, saveSettings, type Settings } from './src/settings.ts';
import { SettingsScreen } from './src/SettingsScreen.tsx';
import { type MenuPage, type Page, Sources } from './src/Pages.tsx';
import { Feedback } from './src/Feedback.tsx';
import { TEST_BUILD } from './src/feedback.ts';
import type { Match } from './src/address.ts';
import { checkPoint } from './src/check.ts';
import { type Job, makeJob, readsAsJob, type Source, withMatch } from './src/job.ts';
import { JobScreen } from './src/JobScreen.tsx';
import { ask as askLocation } from './src/nav/gps.ts';
import { PlacePoint } from './src/PlacePoint.tsx';
import { AddressScreen } from './src/AddressScreen.tsx';
import { googleMapsUrl, type Point } from './src/location.ts';
import { resolveShortLink } from './src/shortlink.ts';
import { modeFor, palettes } from './src/theme.ts';
import { LookProvider, useLook } from './src/ui.tsx';
import { type Launch, launchText, onNewIntent, takeLaunch } from './modules/sizeup-intent';

const CLIP_MAX = 2000;

export default function App() {
  const [fonts] = useFonts({
    AtkinsonHyperlegible_400Regular, AtkinsonHyperlegible_700Bold,
    GentiumBookPlus_700Bold: require('./assets/fonts/GentiumBookPlus-Bold.ttf'),
  });
  const [job, setJob] = useState<Job | null>(null);
  const [nudging, setNudging] = useState(false);
  const [page, setPage] = useState<Page>('drive'); // Drive or Job (D21)
  const [menu, setMenu] = useState<MenuPage | null>(null); // the menu or one of its pages, over the job
  const [sources, setSources] = useState(false); // Sources and about, from Settings with no job
  const [driving, setDriving] = useState(false); // the directions screen, in place of the job map
  const [finishing, setFinishing] = useState(false); // Back on the job map: asked before it goes
  const [finished, setFinished] = useState(false); // a job was just finished: offer feedback
  const [feedback, setFeedback] = useState(false);
  const directionsUp = useRef(false); // and it is really showing, not still finding the way
  // Picking a point with no job yet: Cancel goes back to the address screen.
  const [picking, setPicking] = useState(false);
  const [centre, setCentre] = useState<Point | null>(null); // the middle of the member's area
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
  // Clipboard text already used or dismissed, so it is not offered again.
  const seenClip = useRef<string | null>(null);
  const jobRef = useRef<Job | null>(null);
  jobRef.current = job;

  // Directions start by themselves, once, for an exact address tapped in the list or a link
  // with exact coordinates in Victoria: the jobs that need no check (check.ts). Not for one
  // already sent to Google Maps or Waze, or once the crew has chosen another place.
  const started = useRef(0);
  useEffect(() => {
    if (!job?.point || started.current === job.receivedAt || job.locating || job.resolving) return;
    started.current = job.receivedAt;
    if (!checkPoint(job)) setDriving(true);
  }, [job]);

  /** Look for an address in the pack and put the result on the job (if it is still the same job). */
  const findAddress = useCallback((receivedAt: number, text: string, exact = false) => {
    lookUp(text, areaRef.current, exact)
      .then(
        (m) => setJob((cur) => (cur && cur.receivedAt === receivedAt ? withMatch(cur, m) : cur)),
        (e) => setJob((cur) => (cur && cur.receivedAt === receivedAt ? { ...cur, locating: false, note: `Could not open the address data: ${String(e)}` } : cur)),
      );
  }, []);

  const start = useCallback((text: string, source: Source) => {
    const j = makeJob(text, source);
    setNudging(false);
    setPage('drive'); setMenu(null); setSources(false);
    setDriving(false); setFinishing(false); setFinished(false); setFeedback(false);
    setPicking(false);
    setAbout(false);
    setMaps(false);
    setAreas(null);
    setJob(j);
    if (j.locating) findAddress(j.receivedAt, j.address ?? text);
    if (j.shortlink) {
      resolveShortLink(j.shortlink).then((r) => {
        setJob((cur) => {
          if (!cur || cur.receivedAt !== j.receivedAt) return cur;
          if (r.kind === 'point') return { ...cur, point: r.point, original: r.point, note: r.note ?? null, resolving: false, found: r };
          if (r.kind === 'address') { findAddress(cur.receivedAt, r.query); return { ...cur, address: r.query, resolving: false, locating: true }; }
          return { ...cur, resolving: false, note: r.kind === 'failed' ? `${r.reason} You can open the link in Google Maps, or place the point yourself.` : null };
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
    const text = launchText(l);
    if (text) start(text, l?.action?.endsWith('VIEW') ? 'link' : 'shared');
  }, [start]);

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
    setPackList(ps.length ? ps.map((p) => `District ${Number(p.district)} (${p.built})`).join(', ') : null);
    const area = areaRef.current;
    const c = area ? (await addressPacks().catch(() => [])).map((o) => o.pack.centre(area)).find(Boolean) : undefined;
    setCentre(c ? { lat: c.lat, lon: c.lon } : null);
    setAreaDistrict(c ? districtOf(districts, c) : null);
  }, []);
  useEffect(() => { refreshPacks(); return onPacksChanged(refreshPacks); }, [refreshPacks, settings.area]);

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

  // Back: close the moving map, a menu page, the menu, the Job page, then directions to the job map, then go from the job to the address screen.
  useEffect(() => {
    const h = BackHandler.addEventListener('hardwareBackPress', () => {
      if (feedback) { setFeedback(false); return true; }
      if (finishing) { setFinishing(false); return true; }
      if (areas) { setAreas(null); return true; }
      if (maps) { setMaps(false); return true; }
      if (sources) { setSources(false); return true; }
      if (about) { setAbout(false); return true; }
      if (picking) { setPicking(false); return true; }
      if (nudging) { setNudging(false); return true; }
      if (menu) { setMenu(menu === 'menu' ? null : menu === 'about' ? 'settings' : 'menu'); return true; }
      if (page === 'job') { setPage('drive'); return true; }
      if (driving && directionsUp.current) { setDriving(false); return true; }
      if (job) { setFinishing(true); return true; }
      return false;
    });
    return () => h.remove();
  }, [feedback, finishing, areas, maps, sources, about, picking, nudging, menu, page, driving, job]);

  const finish = () => { setDriving(false); setFinishing(false); setJob(null); setFinished(TEST_BUILD); readClipboard(); };
  const openAreas = () => { localities().then(setAreas, () => setAreas([])); };
  /** Settings, from the first screen or from a job's menu. In a job the area can't be changed: it would close the job. */
  const settingsScreen = (back: () => void, toSources: () => void, onArea?: () => void) => (
    <SettingsScreen area={settings.area} onArea={onArea}
      look={settings.look} onLook={(look) => change({ ...settingsRef.current, look })}
      marker={settings.marker} onMarker={(marker) => change({ ...settingsRef.current, marker })}
      truck={settings.truck} onTruck={(truck) => change({ ...settingsRef.current, truck })} view={settings.view} onView={(view) => change({ ...settingsRef.current, view })}
      arrows={settings.arrows} onArrows={(arrows) => change({ ...settingsRef.current, arrows })}
      topo={settings.contours} onTopo={(contours) => change({ ...settingsRef.current, contours })} onSources={toSources} onBack={back} />
  );
  const mode = modeFor(settings.look, useColorScheme());
  const root = [s.root, { backgroundColor: palettes[mode].page }];
  if (!fonts) return <View style={root} />;

  return (
    <LookProvider value={mode}>
    <SafeAreaProvider>
    {/* Android draws edge to edge: keep clear of the status bar and the gesture or button bar, with a little more (Alex). */}
    <SafeAreaView style={root} edges={['top', 'bottom', 'left', 'right']}>
      <StatusBar style={mode === 'day' ? 'dark' : 'light'} />
      <View style={s.inner}>
        {!ready ? null : settings.notice < NOTICE ? (
          // Before anything else, a shared job included: it opens once this is agreed (D23).
          <Disclaimer onAgree={() => { change({ ...settingsRef.current, notice: NOTICE }); askLocation().catch(() => {}); }} />
        ) : feedback ? (
          <ScrollView contentContainerStyle={{ padding: 16 }}><Feedback startOpen onDone={() => { setFeedback(false); setFinished(false); }} /></ScrollView>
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
        ) : picking ? (
          <PlacePoint point={null} start={centre}
            onCancel={() => setPicking(false)}
            onDone={(pt) => { setDriving(false); setPage('drive'); setMenu(null); setJob({ ...makeJob('', 'map'), point: pt, original: pt }); setPicking(false); }} />
        ) : job && nudging ? (
          <PlacePoint point={job.point} original={job.original} start={job.match?.level === 'locality' ? job.match.point : centre}
            onCancel={() => setNudging(false)}
            onDone={(p) => { setDriving(false); setJob({ ...job, point: p }); setNudging(false); }} />
        ) : job ? (
          <JobScreen key={job.receivedAt} job={job} now={now}
            onMove={() => { setMenu(null); setNudging(true); }}
            onReset={() => { setMenu(null); setDriving(false); setJob({ ...job, point: job.original }); }}
            onAddress={(a) => { setJob({ ...job, address: a, locating: true, match: null }); findAddress(job.receivedAt, a); }}
            onPick={(t) => { started.current = job.receivedAt; setDriving(false); setJob({ ...job, address: null, point: null, original: null, locating: true, match: null }); findAddress(job.receivedAt, t, true); }}
            onFinish={finish} onFinishAsk={() => setFinishing(true)}
            page={page} onPage={setPage} menu={menu} onMenu={setMenu} settings={(back, toSources) => settingsScreen(back, toSources)}
            driving={driving} onDriving={setDriving} onShowing={(up) => { directionsUp.current = up; }}
            marker={settings.marker} sound={settings.sound} onSound={(sound) => change({ ...settingsRef.current, sound })} truck={settings.truck}
            view={settings.view} onView={(view) => change({ ...settingsRef.current, view })}
            arrows={settings.arrows} onArrows={(arrows) => change({ ...settingsRef.current, arrows })}
            topo={settings.contours} onTopo={(contours) => change({ ...settingsRef.current, contours })} />
        ) : (
          <AddressScreen clip={clip}
            onPaste={() => { if (!clip) return; seenClip.current = clip; setClip(null); start(clip, 'clipboard'); }}
            onRow={startRow}
            onText={(text) => start(text, 'typed')}
            onPickOnMap={() => setPicking(true)}
            onGoogle={(typed) => { Linking.openURL(googleMapsUrl(typed)).catch(() => {}); }}
            area={settings.area} onArea={openAreas}
            packs={packList} packNote={packNote}
            onMaps={() => { setPackNote(null); setMaps(true); }}
            onSettings={() => setAbout(true)} onSources={() => setSources(true)}
            onFeedback={finished ? () => setFeedback(true) : undefined} />
        )}
        {job && finishing && <Finishing onKeep={() => setFinishing(false)} onFinish={finish} />}
      </View>
    </SafeAreaView>
    </SafeAreaProvider>
    </LookProvider>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  inner: { flex: 1, paddingTop: 8, paddingBottom: 8 },
  ask: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopWidth: 1, padding: 16, gap: 12 },
  askRow: { flexDirection: 'row', gap: 8 },
  askBtn: { flex: 1, minHeight: 60, justifyContent: 'center' },
});

/** Back on the job map asks first: a job can't be got back once it's finished. */
function Finishing({ onKeep, onFinish }: { onKeep: () => void; onFinish: () => void }) {
  const { c, ui } = useLook();
  return (
    <View style={[s.ask, { backgroundColor: c.page, borderTopColor: c.rule }]} accessibilityViewIsModal>
      <Text style={ui.h2} accessibilityRole="header">Finish this job?</Text>
      <Text style={ui.body}>It is cleared from this phone, and can't be got back.</Text>
      <View style={s.askRow}>
        <Pressable style={[ui.btn, s.askBtn]} onPress={onKeep} accessibilityRole="button"><Text style={ui.btnText}>Keep the job</Text></Pressable>
        <Pressable style={[ui.btn, s.askBtn]} onPress={onFinish} accessibilityRole="button"><Text style={ui.btnText}>Finish job</Text></Pressable>
      </View>
    </View>
  );
}
