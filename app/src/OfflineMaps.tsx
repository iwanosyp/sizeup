// "Offline maps" (roadmap N3): download, update and remove district packs.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { districts } from './basemap.ts';
import { builtAt, bytes, label, labels, type Manifest, mb, neighbours, OLD_MS } from './packs.ts';
import { askLine, askWords, DataAsk, type Unsure } from './DataAsk.tsx';
import { Ask } from './Ask.tsx';
import { DistrictKey, DistrictMap } from './DistrictMap.tsx';
import { nameOf, startDownloads, stopDownloads, useDownloads } from './downloads.ts';
import { fetchManifest, fetchRouting, hostOf, type Installed, installed, loadState, network, NO_ANSWER, remove, type RoutingManifest, saveState, vicRouting } from './packStore.ts';
import { themed } from './theme.ts';
import { thing } from './tablet.ts';
import { Back, PageTop, Tick, useLook, Warning } from './ui.tsx';

type Props = { suggest: string | null; now: number; onBack: () => void; /** In setup (F4, F22): the step it is, and the way back to the one before. onBack then carries on. */ step?: { name: string; onBack: () => void } };

/** In setup: which maps. */
type Way = 'all' | 'near' | 'pick';

type Offer = { district: string; manifest: Manifest | null; problem: string | null };

export function OfflineMaps({ suggest, now, onBack, step }: Props) {
  const { mode, c, ui } = useLook();
  const s = styles(mode);
  const [packs, setPacks] = useState<Installed[] | null>(null);
  const [host, setHost] = useState('');
  const [offers, setOffers] = useState<Record<string, Offer>>({});
  // The downloads run in one queue for the app, so they carry on after this screen closes (F31).
  const dl = useDownloads();
  const busy = dl.district, progress = dl.progress;
  const queue = busy ? { at: dl.at, of: dl.of } : null;
  const [note, setMessage] = useState<string | null>(null);
  const message = note ?? (!busy ? dl.said : null);
  const [confirmData, setConfirmData] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [net, setNet] = useState<Unsure>('other');
  /** On Wi-Fi, or else it asks first: `what` is the district, '*' for the chosen ones, 'vic' for the directions. */
  const mayStart = async (what: string) => { const n = await network(); if (n === 'wifi') return true; setNet(n); setConfirmData(what); return false; };
  const [listed, setListed] = useState(false);
  const [way, setWay] = useState<Way>('all');
  const [chosen, setChosen] = useState<Set<string> | null>(null);
  // Directions for all of Victoria (D78): what the host has, and what is on the phone.
  const [route, setRoute] = useState<{ offer: RoutingManifest | string | null; have: RoutingManifest | null }>({ offer: null, have: null });

  // Reads can overlap (the first one on opening, another when a download ends): only the latest
  // may set what is shown, or an older read finishing late shows a pack as it was before an update.
  const reads = useRef(0);
  const reload = useCallback(async () => {
    const id = ++reads.current;
    const p = await installed();
    if (id !== reads.current) return;
    setPacks(p);
    // Your area is chosen to start with, until it is on the phone.
    // In setup, all of them (F35); otherwise your area, until it is on the phone.
    setChosen((c) => c ?? new Set((step ? districts.map((d) => d.id) : suggest ? [suggest] : []).filter((d) => !p.some((x) => x.district === d))));
    const st = await loadState();
    setHost(hostOf(st));
    const have = (await vicRouting())?.m ?? null;
    if (id !== reads.current) return;
    setRoute({ have, offer: null });
    const offer = await fetchRouting(hostOf(st));
    if (id !== reads.current) return;
    setRoute({ have, offer });
  }, [suggest, !!step]); // eslint-disable-line react-hooks/exhaustive-deps
  /** The statewide routing file, if the host has one newer than the phone's. */
  const routeTodo = () => (route.offer && typeof route.offer !== 'string' && route.offer.version !== route.have?.version ? route.offer : null);
  /** It, when the phone has none: a new district brings it along. */
  const withRoute = () => (route.have ? null : routeTodo());
  useEffect(() => { reload(); }, [reload]);
  // When a queue finishes, show what is on the phone now.
  const was = useRef(busy);
  useEffect(() => { if (was.current && !busy) { reload(); setChosen(new Set()); } was.current = busy; }, [busy, reload]);

  /** Ask the host what the district's newest pack is. */
  const look = useCallback(async (district: string) => {
    setOffers((o) => ({ ...o, [district]: { district, manifest: null, problem: null } }));
    const m = await fetchManifest(hostOf(await loadState()), district);
    setOffers((o) => ({ ...o, [district]: typeof m === 'string' ? { district, manifest: null, problem: m } : { district, manifest: m, problem: null } }));
    if (m === NO_ANSWER) return; // no signal is no check (X17)
    const st = await loadState();
    await saveState({ ...st, lastCheck: Date.now() });
  }, []);

  async function get(district: string, mobileOk = false) {
    const m = offers[district]?.manifest;
    if (!m) return;
    if (!mobileOk && !(await mayStart(district))) return;
    setConfirmData(null); setMessage(null);
    // A new district brings the directions across districts, as a choice of several does (D78). An update doesn't.
    const rt = have(district) ? null : withRoute();
    await startDownloads(host, rt ? [m, rt] : [m]);
  }

  /** Every chosen district that isn't on the phone at its newest, one after another (F22). */
  /** Start the chosen districts in the queue; false when it waits to ask about mobile data. */
  async function getMany(mobileOk = false): Promise<boolean> {
    const todo = [...(chosen ?? [])].sort().map((d) => offers[d]?.manifest).filter((m): m is Manifest => !!m && have(m.district)?.version !== m.version);
    if (!todo.length) return false;
    if (!mobileOk && !(await mayStart('*'))) return false;
    setConfirmData(null); setMessage(null);
    // With the districts, the directions across them (D78), when they are not on the phone yet.
    const rt = routeTodo();
    void startDownloads(host, rt ? [...todo, rt] : todo);
    return true;
  }
  /** In setup: start them, and carry on to the address screen while they come down (F35). */
  const startAndGo = async (mobileOk = false) => { if (await getMany(mobileOk)) onBack(); };

  /** Update every outdated district on this device (and directions for all of Victoria if installed and outdated) in one background queue (B19). */
  async function updateAll(mobileOk = false) {
    const todo = [...outdated, ...(routeUpdate ? [routeUpdate] : [])];
    if (!todo.length) return;
    if (!mobileOk && !(await mayStart('updates'))) return;
    setConfirmData(null); setMessage(null);
    void startDownloads(host, todo);
  }

  const have = (d: string) => packs?.find((p) => p.district === d) ?? null;
  const row = (district: string, why?: string) => {
    const p = have(district);
    const o = offers[district];
    const m = o?.manifest;
    const update = p && m && m.version !== p.version ? m : null;
    const size = m ? bytes(p, m) + (p ? 0 : withRoute()?.files['routing.tar'].size ?? 0) : 0;
    const old = p && now - builtAt(p) > OLD_MS;
    return (
      <View key={district} style={ui.section}>
        <View style={ui.head}>
          <Text style={ui.h2} accessibilityRole="header">{label(district)}</Text>
          {why && <Text style={ui.small} selectable>{why}</Text>}
        </View>
        {p && <Text style={ui.body} selectable>On this {thing()}: map, addresses, water and roads from {p.built}.</Text>}
        {old && <Warning>Over a month old: update it when you can.</Warning>}
        {busy === district && !queue ? (
          <View style={s.gap}>
            <View style={s.bar}><View style={[s.fill, { width: `${progress ? Math.round((progress.done / progress.total) * 100) : 0}%` }]} /></View>
            <Text style={ui.small} selectable>{progress ? `${mb(progress.done)} of ${mb(progress.total)}` : 'Starting...'}</Text>
            <Pressable style={ui.btn} onPress={stopDownloads} accessibilityRole="button"><Text style={ui.btnText}>Stop</Text></Pressable>
          </View>
        ) : (!o || (!m && !o.problem)) ? <ActivityIndicator color={c.ink} style={{ alignSelf: 'flex-start' }} />
          : o.problem ? <Text style={ui.body} selectable>{o.problem}</Text>
          : null}
        {busy !== district && (
          <View style={ui.buttons}>
            {m && (!p || update) ? (
              <Pressable style={[ui.btn, confirmData !== district && ui.main]} onPress={() => get(district)} disabled={!!busy} accessibilityRole="button">
                <Text style={[ui.btnText, confirmData !== district && ui.mainText]}>{p ? `Update, ${mb(size)}` : `Download, ${mb(size)}`}</Text>
              </Pressable>
            ) : o?.problem ? (
              <Pressable style={ui.btn} onPress={() => look(district)} disabled={!!busy} accessibilityRole="button">
                <Text style={ui.btnText}>Try again</Text>
              </Pressable>
            ) : null}
            {m && p && !update && <Text style={ui.small} selectable>Up to date.</Text>}
            {p && (
              <Pressable style={ui.btn} onPress={() => setConfirmRemove(district)} disabled={!!busy} accessibilityRole="button">
                <Text style={ui.btnText}>Remove</Text>
              </Pressable>
            )}
          </View>
        )}
        {confirmData === district && <DataAsk net={net} size={mb(size)} onYes={() => get(district, true)} onNo={() => setConfirmData(null)} />}
      </View>
    );
  };

  // Ask for the newest manifest for every chosen AND installed district straight away, so each button
  // already has its size and Update all is ready without an extra tap (F33, B19).
  const mine = (packs ?? []).map((p) => p.district).sort();
  const checkKey = [...new Set([...(chosen ?? []), ...mine])].sort().join(',');
  useEffect(() => { for (const d of checkKey ? checkKey.split(',') : []) if (!offers[d]) look(d); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [checkKey, look]);
  const pick = chosen ?? new Set<string>();
  const toggle = (d: string) => { const n = new Set(pick); if (n.has(d)) n.delete(d); else n.add(d); setChosen(n); setConfirmData(null); };
  const choose = (ids: string[]) => { setChosen(new Set(ids)); setConfirmData(null); };
  const known = [...pick].map((d) => offers[d]).filter(Boolean);
  const all = pick.size > 0 && [...pick].every((d) => offers[d]?.manifest || offers[d]?.problem);
  const want = [...pick].map((d) => offers[d]?.manifest).filter((m): m is Manifest => !!m && have(m.district)?.version !== m.version);
  // The directions across districts come with them (D78), so they count in the size.
  const size = want.reduce((n, m) => n + bytes(have(m.district), m), 0) + (want.length ? routeTodo()?.files['routing.tar'].size ?? 0 : 0);
  const waiting = known.some((o) => !o.manifest && !o.problem);
  const outdated = mine.map((d) => offers[d]?.manifest).filter((m): m is Manifest => !!m && have(m.district)?.version !== m.version);
  const routeUpdate = route.have ? routeTodo() : null;
  const updateCount = outdated.length + (routeUpdate ? 1 : 0);
  const updateSize = outdated.reduce((n, m) => n + bytes(have(m.district), m), 0) + (routeUpdate ? routeUpdate.files['routing.tar'].size : 0);

  const list = districts.map((d) => (
    <Pressable key={d.id} style={[ui.btn, s.choice, pick.has(d.id) && ui.on]} onPress={() => toggle(d.id)} disabled={!!busy}
      accessibilityRole="checkbox" accessibilityState={{ checked: pick.has(d.id) }} accessibilityLabel={`${label(d.id)}${mine.includes(d.id) ? ', on the phone' : ''}`}>
      <Text style={[ui.btnText, pick.has(d.id) && ui.onText]}>{label(d.id)}{mine.includes(d.id) ? ', on the phone' : ''}</Text>
    </Pressable>
  ));

  if (step) {
    // Setup's last step (D95, U8): one line, three choices, and the button, with its size, always in sight.
    const option = (w: Way, name: string, under: string) => (
      <Pressable key={w} style={[ui.btn, s.way, way === w && ui.on]} accessibilityRole="radio" accessibilityState={{ checked: way === w }} accessibilityLabel={`${name}. ${under}`} disabled={!!busy} testID={`way-${w}`}
        onPress={() => { setWay(w); choose(w === 'all' ? districts.map((d) => d.id) : w === 'near' && suggest ? [suggest, ...neighbours(districts, suggest)] : []); }}>
        {way === w && <Tick />}
        <View style={{ flex: 1 }}>
          <Text style={[ui.name, way === w && ui.onText]}>{name}</Text>
          <Text style={[ui.small, way === w && ui.onText]}>{under}</Text>
        </View>
      </Pressable>
    );
    const problems = [...new Set(known.map((o) => o.problem).filter(Boolean))];
    const sizing = packs === null || (pick.size > 0 && route.offer === null) || waiting || (pick.size > 0 && !all);
    const none = way === 'pick' && !pick.size;
    const nothing = !sizing && !none && !want.length; // no signal, or all of them on the phone already
    return (
      <View style={{ flex: 1 }}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={ui.page}>
          <View style={{ gap: 4 }}>
            <Back onPress={step.onBack} />
            <Text style={ui.small}>{step.name}</Text>
            <Text style={ui.h1} accessibilityRole="header">Offline maps</Text>
            <Text style={ui.body} selectable>So Sizeup works with no signal.</Text>
          </View>
          <View style={{ gap: 10 }} accessibilityRole="radiogroup">
            {option('all', 'All of Victoria', 'About 2 GB, with directions')}
            {suggest && option('near', 'Around my area', 'My district and the ones beside it')}
            {option('pick', 'Pick districts on a map', 'Each is about 27 to 151 MB')}
          </View>
          {way === 'pick' && (
            <>
              <DistrictMap districts={districts} have={new Set(mine)} chosen={pick} busy={busy} onTap={busy ? () => {} : toggle} />
              <Pressable style={ui.link} onPress={() => setListed(!listed)} accessibilityRole="button" accessibilityState={{ expanded: listed }}>
                <Text style={ui.linkText}>{listed ? 'Hide the list' : 'Choose from a list'}</Text>
              </Pressable>
              {listed && list}
            </>
          )}
          {problems.map((p) => <Text key={p} style={ui.body} selectable>{p}</Text>)}
          {problems.length > 0 && nothing && <Text style={ui.body} selectable>You can get them later, from Offline maps in the menu.</Text>}
        </ScrollView>
        <View style={s.foot}>
          <View style={s.footIn}>
            {confirmData === '*' ? (
              <>
                <Warning>{askLine(net, mb(size))}</Warning>
                <View style={s.row}>
                  <Pressable style={[ui.btn, s.grow]} onPress={onBack} accessibilityRole="button"><Text style={ui.btnText}>Later, on Wi-Fi</Text></Pressable>
                  <Pressable style={[ui.btn, ui.main, s.grow]} onPress={() => startAndGo(true)} accessibilityRole="button"><Text style={[ui.btnText, ui.mainText]}>{askWords(net).yes}</Text></Pressable>
                </View>
              </>
            ) : busy || nothing ? (
              <Pressable style={ui.go} onPress={onBack} accessibilityRole="button" testID="setup-continue"><Text style={ui.goText}>{busy ? 'Carry on, still downloading' : 'Carry on'}</Text></Pressable>
            ) : (
              <>
                <Text style={ui.small}>Downloads in the background. You can use Sizeup now.</Text>
                <Pressable style={[ui.go, (sizing || none) && { opacity: 0.6 }]} disabled={sizing || none} onPress={() => startAndGo()} accessibilityRole="button" accessibilityState={{ disabled: sizing || none }} testID="setup-download">
                  <Text style={ui.goText}>{none ? 'Tap a district' : sizing ? 'Working out the size' : `Download, ${mb(size)}`}</Text>
                </Pressable>
                <Pressable style={[ui.link, { alignSelf: 'center' }]} onPress={onBack} accessibilityRole="button" testID="setup-continue"><Text style={ui.linkText}>Not now</Text></Pressable>
              </>
            )}
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
    <ScrollView style={{ flex: 1 }} contentContainerStyle={ui.page} keyboardShouldPersistTaps="handled">
      <PageTop title="Offline maps" onBack={onBack} />
      <Text style={ui.body} selectable>The map, addresses, water and roads for each CFA district. They stay on this {thing()}, so Sizeup works with no signal. Each district is about 27 to 151 MB. All 21 are about 1.8 GB. The first one also brings directions for all of Victoria, about 210 MB. Tap the districts you want.</Text>
      {packs === null && <ActivityIndicator color={c.ink} />}
      {inTab() && <Warning>In a browser tab, the maps can be cleared after about a week unused. To keep them, add Sizeup to your Home Screen and open it from there. In Safari, tap Share, then Add to Home Screen.</Warning>}
      {message && <Text style={ui.name} accessibilityLiveRegion="polite" selectable>{message}</Text>}

      <View style={ui.section}>
        <DistrictMap districts={districts} have={new Set(mine)} chosen={pick} busy={busy} onTap={busy ? () => {} : toggle} />
        <DistrictKey busy={!!busy} />
        <Text style={ui.small} selectable>{mine.length} of {districts.length} on this {thing()}.{suggest ? ` Your area is ${label(suggest)}.` : ''} Tap a district to choose it.</Text>
        <View style={ui.buttons}>
          {suggest && <Pressable style={ui.btn} disabled={!!busy} onPress={() => choose([suggest, ...neighbours(districts, suggest)])} accessibilityRole="button"><Text style={ui.btnText}>Around my area</Text></Pressable>}
          <Pressable style={ui.btn} disabled={!!busy} onPress={() => choose(districts.map((d) => d.id))} accessibilityRole="button"><Text style={ui.btnText}>All 21</Text></Pressable>
          {pick.size > 0 && <Pressable style={ui.btn} disabled={!!busy} onPress={() => choose([])} accessibilityRole="button"><Text style={ui.btnText}>Clear</Text></Pressable>}
        </View>
        {!suggest && <Text style={ui.small} selectable>Set your area in Settings to choose the districts around it in one tap.</Text>}
        <Pressable style={ui.link} onPress={() => setListed(!listed)} accessibilityRole="button" accessibilityState={{ expanded: listed }}>
          <Text style={ui.linkText}>{listed ? 'Hide the list' : 'Choose from a list'}</Text>
        </Pressable>
        {listed && list}

        {pick.size > 0 && <Text style={ui.name} selectable>Chosen: {pick.size > 3 ? `${pick.size} districts` : labels([...pick].sort())}.</Text>}
        {[...new Set(known.map((o) => o.problem).filter(Boolean))].map((t) => <Text key={t} style={ui.body} selectable>{t}</Text>)}
        {queue ? (
          <View style={s.gap}>
            <Text style={ui.body} selectable>{nameOf(busy!)}{queue.of > 1 ? `, ${queue.at} of ${queue.of}` : ''}</Text>
            <View style={s.bar}><View style={[s.fill, { width: `${progress ? Math.round((progress.done / progress.total) * 100) : 0}%` }]} /></View>
            <Text style={ui.small} selectable>{progress ? `${mb(progress.done)} of ${mb(progress.total)}` : 'Starting...'}</Text>
            <Pressable style={ui.btn} onPress={stopDownloads} accessibilityRole="button"><Text style={ui.btnText}>Stop</Text></Pressable>
          </View>
        ) : waiting || (pick.size > 0 && !all) ? (
          <View style={s.row}><ActivityIndicator color={c.ink} /><Text style={ui.small}>Working out the download size...</Text></View>
        )
          : pick.size > 0 && (
          <View style={ui.buttons}>
            {all && want.length > 0 ? (
              <Pressable style={[ui.btn, confirmData !== '*' && ui.main]} onPress={() => getMany()} disabled={!!busy} accessibilityRole="button">
                <Text style={[ui.btnText, confirmData !== '*' && ui.mainText]}>{want.length > 1 ? `Download ${want.length} districts, ${mb(size)}` : `Download ${label(want[0].district)}, ${mb(size)}`}</Text>
              </Pressable>
            ) : <Text style={ui.small} selectable>{known.every((o) => o.problem) ? '' : 'Up to date.'}</Text>}
          </View>
        )}
        {confirmData === '*' && <DataAsk net={net} size={mb(size)} onYes={() => getMany(true)} onNo={() => setConfirmData(null)} />}
      </View>

      {busy && <Text style={ui.body} selectable>Districts download one after another while you use Sizeup. The menu shows how far along they are. Keep Sizeup open until they finish.</Text>}
      {/* In district order, so nothing moves when a download finishes (V6, F23). */}
      {mine.length > 0 && (
        <View style={ui.head}>
          <Text style={ui.h2} accessibilityRole="header">On this {thing()}</Text>
          {!busy && (
            <Pressable style={ui.link} onPress={() => { mine.forEach((d) => { void look(d); }); void reload(); }} accessibilityRole="button">
              <Text style={ui.linkText}>Check again</Text>
            </Pressable>
          )}
        </View>
      )}
      {updateCount > 0 && !busy && (
        <View style={s.gap} testID="update-all">
          <Pressable style={[ui.btn, confirmData !== 'updates' && ui.main, { alignSelf: 'flex-start' }]} onPress={() => updateAll()} accessibilityRole="button">
            <Text style={[ui.btnText, confirmData !== 'updates' && ui.mainText]}>Update all, {mb(updateSize)}</Text>
          </Pressable>
          {confirmData === 'updates' && <DataAsk net={net} size={mb(updateSize)} onYes={() => updateAll(true)} onNo={() => setConfirmData(null)} />}
        </View>
      )}
      {mine.map((d) => row(d, d === suggest ? 'Your area' : undefined))}

      {/* The first district brings these (D111). On their own only when they are missing, or there are newer ones. */}
      {!route.have && typeof route.offer === 'string' && !busy && (
        <View style={ui.section} testID="vic-routing-problem">
          <Text style={ui.body} selectable>Directions for all of Victoria aren't on this {thing()} yet.</Text>
          <Text style={ui.small} selectable>{route.offer}</Text>
        </View>
      )}
      {routeTodo() && !busy && (
        <View style={ui.section} testID="vic-routing">
          <Text style={ui.body} selectable>{route.have ? 'Newer directions for all of Victoria are ready.' : mine.length ? `Directions for all of Victoria aren't on this ${thing()} yet.` : 'Directions for all of Victoria come with the first district you download. You can also download them on their own.'}</Text>
          <Pressable style={[ui.btn, { alignSelf: 'flex-start' }]} onPress={async () => { if (await mayStart('vic')) void startDownloads(host, [routeTodo()!]); }} accessibilityRole="button" testID="vic-routing-get">
            <Text style={ui.btnText}>{route.have ? 'Update' : 'Download'} directions, {mb(routeTodo()!.files['routing.tar'].size)}</Text>
          </Pressable>
          {confirmData === 'vic' && <DataAsk net={net} size={mb(routeTodo()!.files['routing.tar'].size)} onNo={() => setConfirmData(null)}
            onYes={() => { setConfirmData(null); void startDownloads(host, [routeTodo()!]); }} />}
        </View>
      )}

      <Text style={ui.small} selectable>Maps: Protomaps, © OpenStreetMap contributors. Addresses and districts: Vicmap, © State of Victoria (CC BY 4.0).</Text>
    </ScrollView>
    {confirmRemove && (
      <Ask title={`Remove ${label(confirmRemove)}?`}
        body={`Its offline map, addresses, water and road data will be removed from this ${thing()}.`}
        no="Keep it" yes="Remove map"
        onNo={() => setConfirmRemove(null)}
        onYes={async () => { const d = confirmRemove; setConfirmRemove(null); await remove(d); setMessage(`${label(d)} removed.`); reload(); }} />
    )}
    </View>
  );
}

/** The browser version, opened in a tab rather than from the home screen (S28). */
export function inTab() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  return !window.matchMedia?.('(display-mode: standalone)').matches && !(navigator as { standalone?: boolean }).standalone;
}

const styles = themed((c) => StyleSheet.create({
  gap: { gap: 12 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  way: { minHeight: 64, justifyContent: 'flex-start', paddingVertical: 8 },
  foot: { borderTopWidth: 1, borderTopColor: c.rule, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 4 },
  footIn: { width: '100%', maxWidth: 608, alignSelf: 'center', gap: 8 },
  grow: { flex: 1 },
  choice: { alignItems: 'flex-start' },
  bar: { height: 12, borderWidth: 1, borderColor: c.ink },
  fill: { height: 10, backgroundColor: c.ink },
}));
