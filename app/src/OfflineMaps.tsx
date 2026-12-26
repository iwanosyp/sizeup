// "Offline maps" (roadmap N3): download, update and remove district packs.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { districts } from './basemap.ts';
import { builtAt, bytes, label, type Manifest, mb, OLD_MS } from './packs.ts';
import { fetchManifest, hostOf, install, type Installed, installed, loadState, onWifi, type Progress, remove, saveState } from './packStore.ts';
import { themed } from './theme.ts';
import { useLook, Warning } from './ui.tsx';

type Props = { suggest: string | null; now: number; onBack: () => void };

type Offer = { district: string; manifest: Manifest | null; problem: string | null };

export function OfflineMaps({ suggest, now, onBack }: Props) {
  const { mode, c, ui } = useLook();
  const s = styles(mode);
  const [packs, setPacks] = useState<Installed[] | null>(null);
  const [host, setHost] = useState('');
  const [hostDraft, setHostDraft] = useState('');
  const [offers, setOffers] = useState<Record<string, Offer>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmData, setConfirmData] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const abort = useRef<AbortController | null>(null);

  const reload = useCallback(async () => {
    setPacks(await installed());
    const st = await loadState();
    setHost(hostOf(st)); setHostDraft(st.host ?? '');
  }, []);
  useEffect(() => { reload(); return () => abort.current?.abort(); }, [reload]);

  /** Ask the host what the district's newest pack is. */
  const look = useCallback(async (district: string) => {
    setOffers((o) => ({ ...o, [district]: { district, manifest: null, problem: null } }));
    const m = await fetchManifest(hostOf(await loadState()), district);
    setOffers((o) => ({ ...o, [district]: typeof m === 'string' ? { district, manifest: null, problem: m } : { district, manifest: m, problem: null } }));
    const st = await loadState();
    await saveState({ ...st, lastCheck: Date.now() });
  }, []);

  async function get(district: string, mobileOk = false) {
    const m = offers[district]?.manifest;
    if (!m) return;
    if (!mobileOk && !(await onWifi())) { setConfirmData(district); return; }
    setConfirmData(null); setMessage(null); setBusy(district); setProgress(null);
    abort.current = new AbortController();
    try {
      await install(host, m, setProgress, abort.current.signal);
      setMessage(`${label(district)} is on the phone and ready offline.`);
    } catch (e) {
      setMessage(String(e));
    }
    setBusy(null); setProgress(null);
    await reload();
  }

  const have = (d: string) => packs?.find((p) => p.district === d) ?? null;
  const row = (district: string, why?: string) => {
    const p = have(district);
    const o = offers[district];
    const m = o?.manifest;
    const update = p && m && m.version !== p.version ? m : null;
    const size = m ? bytes(p, m) : 0;
    const old = p && now - builtAt(p) > OLD_MS;
    return (
      <View key={district} style={ui.section}>
        <View style={ui.head}>
          <Text style={ui.h2}>{label(district)}</Text>
          {why && <Text style={ui.small}>{why}</Text>}
        </View>
        {p && <Text style={ui.body}>On the phone: map, addresses, water and roads from {p.built}.</Text>}
        {old && <Warning>Over a month old: update it when you can.</Warning>}
        {busy === district ? (
          <View style={s.gap}>
            <View style={s.bar}><View style={[s.fill, { width: `${progress ? Math.round((progress.done / progress.total) * 100) : 0}%` }]} /></View>
            <Text style={ui.small}>{progress ? `${mb(progress.done)} of ${mb(progress.total)}` : 'Starting...'}</Text>
            <Pressable style={ui.btn} onPress={() => abort.current?.abort()} accessibilityRole="button"><Text style={ui.btnText}>Stop</Text></Pressable>
          </View>
        ) : o && !m && !o.problem ? <ActivityIndicator color={c.ink} style={{ alignSelf: 'flex-start' }} />
          : o?.problem ? <Text style={ui.body}>{o.problem}</Text>
          : null}
        {busy !== district && (
          <View style={ui.buttons}>
            {m && (!p || update) ? (
              <Pressable style={[ui.btn, confirmData !== district && ui.main]} onPress={() => get(district)} disabled={!!busy} accessibilityRole="button">
                <Text style={[ui.btnText, confirmData !== district && ui.mainText]}>{p ? `Update (${mb(size)})` : `Download (${mb(size)})`}</Text>
              </Pressable>
            ) : (!o || o.problem || m) ? (
              <Pressable style={ui.btn} onPress={() => look(district)} disabled={!!busy} accessibilityRole="button">
                <Text style={ui.btnText}>{p ? 'Check for an update' : 'See the download size'}</Text>
              </Pressable>
            ) : null}
            {m && p && !update && <Text style={ui.small}>Up to date.</Text>}
            {p && (
              <Pressable style={ui.btn} onPress={async () => { await remove(district); setMessage(`${label(district)} removed.`); reload(); }} disabled={!!busy} accessibilityRole="button">
                <Text style={ui.btnText}>Remove</Text>
              </Pressable>
            )}
          </View>
        )}
        {confirmData === district && (
          <View style={s.gap}>
            <Warning>This phone is not on Wi-Fi. Download {mb(size)} on mobile data?</Warning>
            <View style={ui.buttons}>
              <Pressable style={[ui.btn, ui.main]} onPress={() => get(district, true)} accessibilityRole="button"><Text style={[ui.btnText, ui.mainText]}>Use mobile data</Text></Pressable>
              <Pressable style={ui.btn} onPress={() => setConfirmData(null)} accessibilityRole="button"><Text style={ui.btnText}>Wait for Wi-Fi</Text></Pressable>
            </View>
          </View>
        )}
      </View>
    );
  };

  const mine = (packs ?? []).map((p) => p.district);
  const listed = new Set([...mine, ...(suggest ? [suggest] : [])]);

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={ui.page} keyboardShouldPersistTaps="handled">
      <Pressable onPress={onBack} style={ui.link} accessibilityRole="button"><Text style={ui.linkText}>Back</Text></Pressable>
      <Text style={ui.h1}>Offline maps</Text>
      <Text style={ui.body}>The map, addresses, water points and roads for a CFA district, kept on this phone so the card works with no signal. Most districts are 15 to 60 MB. Get the district your brigade is in, and the next one if you often cross the border.</Text>
      {packs === null ? <ActivityIndicator color={c.ink} /> : packs.length === 0 && <Text style={ui.small}>No district on the phone yet: the map and addresses cover the Geelong and Bellarine test area only.</Text>}
      {inTab() && <Warning>In a browser tab, the maps can be cleared after about a week unused. Add Sizeup to your Home Screen (in Safari: Share, then Add to Home Screen) and open it from there to keep them.</Warning>}
      {!host && <Warning>No pack host is set up yet, so districts cannot be downloaded. Set one under Pack host below.</Warning>}
      {message && <Text style={ui.name}>{message}</Text>}

      {mine.map((d) => row(d, d === suggest ? 'Your area' : undefined))}
      {suggest && !mine.includes(suggest) && row(suggest, 'Your area')}

      <Pressable style={ui.btn} onPress={() => setShowAll(!showAll)} accessibilityRole="button">
        <Text style={ui.btnText}>{showAll ? 'Hide the other districts' : 'Another district'}</Text>
      </Pressable>
      {showAll && districts.filter((d) => !listed.has(d.id)).map((d) => row(d.id))}

      <View style={ui.section}>
        <Text style={ui.h2}>Pack host</Text>
        <Text style={ui.small}>Where the packs are downloaded from. Leave empty for the default{host && !hostDraft ? ` (${host})` : ''}.</Text>
        <TextInput style={ui.input} value={hostDraft} onChangeText={setHostDraft} autoCapitalize="none" autoCorrect={false}
          placeholder="https://..." placeholderTextColor={c.quiet} accessibilityLabel="Pack host" />
        <Pressable style={ui.btn} accessibilityRole="button" onPress={async () => {
          const st = await loadState();
          await saveState({ ...st, host: hostDraft.trim() || null });
          setOffers({}); reload(); setMessage('Pack host saved.');
        }}><Text style={ui.btnText}>Save the pack host</Text></Pressable>
      </View>
      <Text style={ui.small}>Maps: Protomaps, © OpenStreetMap contributors. Addresses and districts: Vicmap, © State of Victoria (CC BY 4.0).</Text>
    </ScrollView>
  );
}

/** The browser version, opened in a tab rather than from the home screen (S28). */
function inTab() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  return !window.matchMedia?.('(display-mode: standalone)').matches && !(navigator as { standalone?: boolean }).standalone;
}

const styles = themed((c) => StyleSheet.create({
  gap: { gap: 12 },
  bar: { height: 12, borderWidth: 1, borderColor: c.ink },
  fill: { height: 10, backgroundColor: c.ink },
}));
