// "No offline map here" with the districts to download right there (F28): on the job map, when
// placing a point, and on the deployment maps. On a job it is the job's district and any other
// missing district on the way there (F36). One queue for the app (F31), kept going if the map
// that asked for it closes; Offline maps in the menu stays the place to choose many.
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { districtNear, label, labels, type Manifest, mb } from './packs.ts';
import { districts as all, type MapSource } from './basemap.ts';
import type { Point } from './location.ts';
import { metresBetween } from './nav/route.ts';
import { fetchManifest, hostOf, installed, loadState, network, onPacksChanged, type RoutingManifest, vicOffer } from './packStore.ts';
import { askWords, type Unsure } from './DataAsk.tsx';
import { downloading, downloads, startDownloads, stopDownloads, useDownloads } from './downloads.ts';
import { useLook, Warning } from './ui.tsx';

type Getting = { key: string; state: 'looking' | 'ask' | 'getting' | 'done' | 'failed'; ms?: Manifest[]; /** Directions for all of Victoria (D78), when they aren't on the phone yet. */ route?: RoutingManifest; /** Asked for, but the map server had none to give (X16). */ missed?: string[]; problem?: string; /** Why it asks. */ net?: Unsure };
let now: Getting | null = null;
const seen = new Set<(g: Getting | null) => void>();
const set = (g: Getting | null) => { now = g; for (const f of seen) f(g); };

/** Every district a straight line, or the way if there is one, passes through, from the start to the end. */
export function districtsOnWay(from: Point, to: Point, way: Point[] = []): string[] {
  if (!all?.length) return [];
  const pts = way.length > 1 ? way : [from, to];
  const out: string[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[i + 1] ?? a;
    const n = Math.max(1, Math.ceil(metresBetween(a, b) / 2000));
    for (let k = 0; k <= n; k++) {
      const d = districtNear(all, { lat: a.lat + ((b.lat - a.lat) * k) / n, lon: a.lon + ((b.lon - a.lon) * k) / n });
      if (d && !out.includes(d)) out.push(d);
    }
  }
  return out;
}

/** Ask the host for the districts, then download them on Wi-Fi, or ask before using mobile data. */
export async function getDistrict(want: string | string[], mobileOk = false) {
  const list = typeof want === 'string' ? [want] : want, key = list.join(',');
  if (now && (now.state === 'getting' || now.state === 'looking')) return;
  const host = hostOf(await loadState());
  // Asked again after some were missed: look for them all again. Files already here aren't downloaded twice.
  const again = now?.key === key && !(now.state === 'done' && now.missed?.length) ? now : null;
  let ms = again?.ms, route = again?.route, missed = again?.missed ?? [];
  if (!ms) {
    set({ key, state: 'looking' });
    // As from Offline maps: without them there is no way to a job in this district from outside it.
    const [got, vic] = await Promise.all([Promise.all(list.map((d) => fetchManifest(host, d))), vicOffer(host)]);
    route = vic ?? undefined;
    ms = got.filter((r): r is Manifest => typeof r !== 'string');
    missed = list.filter((_, i) => typeof got[i] === 'string');
    if (!ms.length) { set({ key, state: 'failed', problem: got[0] as string }); return; }
  }
  const net = mobileOk ? 'wifi' : await network();
  if (net !== 'wifi') { set({ key, state: 'ask', ms, route, missed, net }); return; }
  if (downloading()) { set({ key, state: 'failed', ms, route, missed, problem: 'Other maps are downloading. Try again when they finish.' }); return; }
  set({ key, state: 'getting', ms, route, missed });
  await startDownloads(host, route ? [...ms, route] : ms);
  const end = downloads();
  set(end.failed ? { key, state: 'failed', ms, route, missed, problem: end.said ?? undefined } : { key, state: 'done', ms, missed });
}

/** For tests. */
export const forgetGetting = () => { now = null; };

function useGetting() {
  const [g, setG] = useState(now);
  useEffect(() => { seen.add(setG); setG(now); return () => { seen.delete(setG); }; }, []);
  return g;
}

/** The districts on the phone, kept up to date. */
function useHave() {
  const [have, setHave] = useState<string[] | null>(null);
  useEffect(() => {
    let live = true;
    const read = () => { installed().then((p) => { if (live) setHave(p.map((x) => x.district)); }, () => {}); };
    read();
    const off = onPacksChanged(read);
    return () => { live = false; off(); };
  }, []);
  return have;
}

/** Said over a street map read over the internet, not stored (D96). */
export const ONLINE = 'Street map needs signal here. Not saved.';

/**
 * Why the map is empty here and, for a district not on the phone, a button to get it, with any
 * other missing district on the way (also). Null when the map is there.
 */
export function NoMap({ src, also = [], online = false }: { src: MapSource | null; also?: string[]; /** The street map is read over the internet (D96). */ online?: boolean }) {
  const { ui } = useLook();
  const g = useGetting();
  const dl = useDownloads();
  const have = useHave();
  if (!src?.missing) return src?.outside ? <Warning>No map here. Sizeup covers Victoria only.</Warning> : null;
  const list = [src.missing, ...also.filter((d) => d !== src.missing && !(have ?? []).includes(d))].sort();
  const name = labels(list);
  // The last ask that covers these: one that has since arrived leaves the list, and what was said of it stays (X16).
  const asked = g?.key.split(',') ?? [], mine = g && list.every((d) => asked.includes(d)) ? g : null;
  // Said of the ones the map server gave, never of one it didn't.
  const got = mine?.ms?.map((m) => m.district) ?? list, gotName = labels(got), missed = mine?.missed ?? [];
  const btn = (text: string, onPress: () => void, main = false, a11y = text) => (
    <Pressable key={text} style={[ui.btn, main && ui.main, s.btn]} onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y}>
      <Text style={[ui.btnText, main && ui.mainText]}>{text}</Text>
    </Pressable>
  );
  const busy = dl.district && list.includes(dl.district) ? dl : null;
  const pct = busy?.progress ? Math.round((busy.progress.done / busy.progress.total) * 100) : 0;
  const size = (ms: Manifest[], route?: RoutingManifest) => mb((route?.files['routing.tar'].size ?? 0) + ms.reduce((n, m) => n + Object.values(m.files).reduce((k, f) => k + f.size, 0), 0));
  return (
    <Warning detail={
      <View style={s.gap} testID="get-district">
        {online && !busy && mine?.state !== 'done' && <Text style={ui.small}>Water, limits and directions here need {name} on the phone.</Text>}
        {list.length > 1 && !busy && mine?.state !== 'done' && <Text style={ui.small}>On the way here: {name}.</Text>}
        {busy ? (
          <>
            <Text style={ui.small} accessibilityLiveRegion="polite">Downloading {label(busy.district!)}{busy.of > 1 ? `, ${busy.at} of ${busy.of}` : ''}: {busy.progress ? `${mb(busy.progress.done)} of ${mb(busy.progress.total)}` : 'starting'}</Text>
            <View style={[s.track, { borderColor: ui.warning.borderColor }]}><View style={[s.fill, { width: `${pct}%`, backgroundColor: ui.warning.borderColor }]} /></View>
            <View style={s.row}>{btn('Stop', stopDownloads, false, 'Stop the download')}</View>
          </>
        ) : mine?.state === 'looking' ? <Text style={ui.small}>Asking for {name}...</Text>
          : mine?.state === 'ask' && mine.ms ? (
            <>
              <Text style={ui.small}>{mine.net === 'unknown' ? "This browser can't tell if you're on Wi-Fi." : 'Not on Wi-Fi.'} {gotName} {got.length > 1 ? 'are' : 'is'} {size(mine.ms, mine.route)}{mine.route ? ', with directions for all of Victoria' : ''}.{missed.length ? ` Couldn't find ${labels(missed)}.` : ''}</Text>
              <View style={s.row}>{btn('Not now', () => set(null))}{btn(askWords(mine.net ?? 'other').yes, () => void getDistrict(list, true), true)}</View>
            </>
          ) : mine?.state === 'done' ? (
            <>
              <Text style={ui.small}>{gotName} {got.length > 1 ? 'are' : 'is'} on the phone. The map fills in now.</Text>
              {missed.length > 0 && <Text style={ui.small}>Couldn't download {labels(missed)}. Try again later.</Text>}
              {missed.length > 0 && <View style={s.row}>{btn('Try again', () => void getDistrict(list), true, `Download ${labels(missed)}`)}</View>}
            </>
          )
          : (
            <>
              {mine?.state === 'failed' && <Text style={ui.small}>{mine.problem}</Text>}
              <View style={s.row}>{btn(mine?.state === 'failed' ? 'Try again' : list.length > 1 ? `Download ${list.length} districts` : `Download ${name}`, () => void getDistrict(list), true, `Download ${name}`)}</View>
            </>
          )}
      </View>
    }>{online ? ONLINE : 'No offline map here.'}</Warning>
  );
}

const s = StyleSheet.create({
  gap: { gap: 8, marginTop: 4 },
  row: { flexDirection: 'row', gap: 10 },
  btn: { minHeight: 48, paddingVertical: 8 },
  track: { height: 8, borderWidth: 1, borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%' },
});
