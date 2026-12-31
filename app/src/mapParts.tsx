// Shared by the maps: the offline style for a point, the job pin, and the compass that
// puts north back up once a map is turned (D21).
import { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { districts, victoriaHere, type MapSource, mapSource, mapStyle, onlineIn, roughShape, roughStyle, stateLater, stateStyle } from './basemap';
import { boundsOf, type Size, type View as MapView } from './mapView.ts';
import { onPacksChanged } from './packStore.ts';
import { districtNear, label } from './packs.ts';
import { reaches } from './wayDistricts.ts';
import type { Point } from './location.ts';
import { font, type Mode, themed } from './theme.ts';
import { AERIAL_CREDIT, photoOf, photoWords } from './satellite.ts';
import { useSatellite } from './Satellite.tsx';
import { useLook } from './ui.tsx';
import { NO_MAP_OPENS } from './trouble.ts';

let styles: Record<string, object> = {};
onPacksChanged(() => { styles = {}; });

/** A map style that comes this quickly is shown straight away, with nothing in its place first. */
const QUICK_MS = 300;
const wait = (ms: number) => new Promise<null>((ok) => setTimeout(() => ok(null), ms));

/**
 * The offline map style for a point, from the pack that holds it. `state`: with the rest of Victoria round it.
 * `rough`: what shows is the rough state map alone, while the street map is still to come (speed plan,
 * P13), or because it couldn't be had. Then the street map is put over it on the same map when it comes.
 */
export function useMapStyle(point: Point | null, mode: Mode, state = false) {
  const [src, setSrc] = useState<MapSource | null>(null);
  const [got, setGot] = useState<{ mode: Mode; style: object; rough: boolean } | null>(null);
  /** Ready to show: what failed and what to do. */
  const [error, setError] = useState<string | null>(null);
  const [gen, setGen] = useState(0);
  useEffect(() => onPacksChanged(() => setGen((g) => g + 1)), []);
  const at = point ? `${point.lat.toFixed(3)},${point.lon.toFixed(3)}` : '';
  useEffect(() => {
    let live = true;
    (async () => {
      const m = await mapSource(point);
      const key = `${m.key}:${mode}${state ? ':state' : ''}`;
      const show = (st: object, rough = false) => { if (live) { setSrc(m); setGot({ mode, style: st, rough }); setError(null); } };
      // The state map, once saved, when it was read in pieces (step 4): the same map, from the file.
      const after = (st: object) => {
        const saved = stateLater(st);
        if (saved) saved.then(async () => { const w = state ? await stateStyle(m, mode) : await mapStyle(m, mode); styles[key] = w; show(w); }, () => {});
      };
      if (styles[key]) { show(styles[key]); after(styles[key]); return; }
      // A state map that can't be had (no signal on a first visit) leaves the district's map alone,
      // which is tried with the state again next time.
      let whole = true;
      const full = state ? stateStyle(m, mode).catch(() => { whole = false; return mapStyle(m, mode); }) : mapStyle(m, mode);
      const quick = await Promise.race([full.catch(() => null), wait(QUICK_MS)]);
      let done = !!quick;
      if (!quick) roughStyle(mode, roughShape(m, state)).then((r) => { if (!done) show(r, true); }, () => {});
      let st: object;
      try { st = quick ?? await full; } catch (e) {
        done = true;
        // The rough map stays up if it came, saying it is rough; else the map couldn't open.
        const r = await roughStyle(mode, roughShape(m, state)).catch(() => null);
        if (r) { show(r, true); return; }
        throw e;
      }
      done = true;
      // Not kept when the street map over the internet couldn't be had: asked again next time (D96).
      if (whole && !(m.missing && !onlineIn(st))) styles[key] = st;
      show(st); after(st);
    })().catch(() => { if (live) setError(NO_MAP_OPENS); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, gen, mode, state]);
  // Never the other mode's: the browser's map keeps the style it was made with.
  const style = got?.mode === mode ? got.style : null;
  /** The district whose street map is read over the internet, not stored (D96). */
  return { style, rough: got?.mode === mode && got.rough, online: onlineIn(style), error, src };
}

/**
 * The offline map for one that moves away from where it opened: the pin being placed, or the truck.
 * The streets come from the district it has moved to when that is on the phone, else from the one
 * where it opened, with the rest of Victoria under both, so past a district's edge is never black.
 * A district that isn't on the phone is never asked for over the internet for being looked at (D96).
 * `past`: why there is only the rough map where it is now.
 */
export function useMapAlong(first: Point | null, now: Point | null, mode: Mode, size: Size) {
  const [base, setBase] = useState(first);
  const [gen, setGen] = useState(0);
  useEffect(() => onPacksChanged(() => setGen((g) => g + 1)), []);
  const key = now ? `${now.lat.toFixed(2)},${now.lon.toFixed(2)}` : '';
  useEffect(() => {
    if (!now) return;
    const id = base && districtNear(districts, base), d = districts.find((x) => x.id === id);
    let live = true;
    (async () => {
      // Kept to about 1 km past its edge, so a road along the border doesn't swap maps back and forth.
      if (base && d && reaches(d, now)) { const b = await mapSource(base); if (!b.missing) return; }
      const m = await mapSource(now);
      if (live) setBase(m.missing || m.outside || !districtNear(districts, now) ? first : now);
    })().catch(() => {}); // the map it has stays
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, gen]);
  const got = useMapStyle(base, mode, true);
  const past = usePastMap(useMemo(() => now && { ...now, zoom: 14 }, [key]), size); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...got, past: got.src?.missing || got.online ? null : past };
}

/**
 * Why the map has only the rough state map where it is looking (V1): past the edge of every
 * district on the phone. Looked up again only when the view moves to another 0.02 degree square.
 */
export function usePastMap(view: MapView | null, size: Size): string | null {
  const [said, setSaid] = useState<string | null>(null);
  const [gen, setGen] = useState(0);
  useEffect(() => onPacksChanged(() => setGen((g) => g + 1)), []);
  const at = view ? `${(Math.round(view.lat * 50) / 50).toFixed(2)},${(Math.round(view.lon * 50) / 50).toFixed(2)}` : '';
  useEffect(() => {
    if (!view) return;
    let live = true;
    // Outside every district, but with Victoria on the screen (the bay, the sea off the coast): nothing to say (F41).
    mapSource(view).then((m) => { if (live) setSaid(m.missing ? `Past the offline map here: rough map only. Download ${label(m.missing)} for streets, water and limits.` : m.outside && !victoriaHere(view, boundsOf(view, size)) ? 'No map here. Sizeup covers Victoria only.' : null); }, () => {});
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, gen, view && Math.round(view.zoom)]);
  return view ? said : null;
}

/**
 * A style's layers, as a short key: a map whose style changes only its files keeps the same map
 * (the browser swaps them in place); other layers make a new one.
 */
export function shapeOf(style: object | null): string {
  const ids = ((style as { layers?: { id: string }[] } | null)?.layers ?? []).map((l) => l.id).join(',');
  let h = 0;
  for (let i = 0; i < ids.length; i++) h = (h * 31 + ids.charCodeAt(i)) | 0;
  return `${ids.length}.${(h >>> 0).toString(36)}`;
}

/** Said on a map showing the rough state map while its street map is still to come (P13). */
export const ROUGH = 'Rough map only. The street map is still downloading.';

/** Why the map is empty here, or null. */
export const noMap = (src: MapSource | null) => (src?.missing ? `No offline map here. Download ${label(src.missing)}.` : src?.outside ? 'No map here. Sizeup covers Victoria only.' : null);

/** A map pin, 34 x 41, its tip at the middle of the bottom edge. */
export function Pin() {
  const s = sheet(useLook().mode);
  // A circle with one square corner, turned so the corner is the tip: half a diagonal (24)
  // below the middle of the 34 square.
  return (
    <View pointerEvents="none" style={s.pinBox}>
      <View style={s.pinHead}><View style={s.pinDot} /></View>
    </View>
  );
}

/** Shows which way north is on a turned map. Tapping it puts north back up. */
export function NorthUp({ bearing, onPress, style }: { bearing: number; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  const { mode, c } = useLook();
  const s = sheet(mode);
  return (
    <Pressable style={[s.north, style]} onPress={onPress} accessibilityRole="button" accessibilityLabel="Compass. Put north up" testID="north-up">
      <Svg width={30} height={30} viewBox="0 0 30 30" style={{ transform: [{ rotate: `${-bearing}deg` }] }}>
        <Path d="M15 2 L20 15 H10 Z" fill={c.magenta} />
        <Path d="M15 28 L10 15 H20 Z" fill={c.ink} />
      </Svg>
    </Pressable>
  );
}

const sheet = themed((c) => StyleSheet.create({
  north: { width: 52, height: 52, borderRadius: 26, backgroundColor: c.page, borderWidth: 1, borderColor: c.rule, alignItems: 'center', justifyContent: 'center' },
  pinBox: { width: 34, height: 41 },
  pinHead: { width: 34, height: 34, borderRadius: 17, borderBottomRightRadius: 0, transform: [{ rotate: '45deg' }], backgroundColor: c.magenta, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: c.page },
  pinDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: c.white },
}));

/** How long the map's credit shows in full before it shrinks to its "i" (D23). */
export const CREDIT_MS = 5000;
/** How long the first-time Satellite line stays: long enough to read. */
export const TOLD_MS = 8000;
export const CREDIT = '© OpenStreetMap contributors, Protomaps';
export const COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';

/**
 * The map's credit (D23), in place of MapLibre's own: in full, see-through, when the map opens,
 * then a small "i" dot after 5 seconds or once the map is touched. Tapping the dot shows it
 * again; tapping the words opens OpenStreetMap's copyright page. With Satellite on it credits the
 * photo too, and says above it when there is none, or only the wide one (N26): here because every map has it.
 */
export function MapCredit({ map, style, touched = 0, hint = null }: { /** "Zoom in to see the water": over the credit, so neither covers the other (D95, U15). */ hint?: string | null; /** The map's own style, which knows its photo. */ map: object; style?: StyleProp<ViewStyle>; touched?: number }) {
  const { c, mode } = useLook();
  const s = credit(mode);
  const [open, setOpen] = useState(true);
  useEffect(() => { if (!open) return; const t = setTimeout(() => setOpen(false), CREDIT_MS); return () => clearTimeout(t); }, [open]);
  useEffect(() => { if (touched) setOpen(false); }, [touched]);
  const sat = useSatellite(), photo = photoOf(map);
  const words = photoWords({ ...sat, photo }), first = sat.on && !!photo && !sat.told;
  useEffect(() => { if (!first) return; const t = setTimeout(sat.onTold, TOLD_MS); return () => clearTimeout(t); }, [first]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (sat.on && photo) setOpen(true); }, [sat.on, !photo]);
  const text = sat.on && photo ? `${AERIAL_CREDIT} Map: ${CREDIT}` : CREDIT;
  return (
    <View style={[s.at, style]} pointerEvents="box-none">
      {words && <View pointerEvents="none" style={s.words} accessibilityLiveRegion="polite" testID="photo-words"><Text style={s.wordsText} maxFontSizeMultiplier={1.2}>{words}</Text></View>}
      {hint && <View pointerEvents="none" style={s.hint} testID="zoom-hint"><Text style={s.hintText} maxFontSizeMultiplier={1.2}>{hint}</Text></View>}
      {/* One at a time: both would cover the truck on the directions map. */}
      {open && !words ? (
        <Pressable style={s.full} onPress={() => Linking.openURL(COPYRIGHT_URL).catch(() => {})} accessibilityRole="link" accessibilityLabel={`Map data ${text}`} testID="credit-full">
          <Text style={s.text} maxFontSizeMultiplier={1} numberOfLines={text === CREDIT ? 1 : undefined}>{text}</Text>
        </Pressable>
      ) : (
        <Pressable style={s.dot} onPress={() => setOpen(true)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Map data credit" testID="credit-dot">
          <Text style={[s.i, { color: c.ink }]} maxFontSizeMultiplier={1}>i</Text>
        </Pressable>
      )}
    </View>
  );
}

const credit = themed((c) => StyleSheet.create({
  at: { position: 'absolute', left: 8, bottom: 8 },
  words: { alignSelf: 'flex-start', backgroundColor: c.page, borderRadius: 4, paddingHorizontal: 10, paddingVertical: 6, marginBottom: 6 },
  wordsText: { color: c.ink, fontFamily: font.regular, fontSize: 17, lineHeight: 21 },
  hint: { alignSelf: 'flex-start', backgroundColor: c.page, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 4, marginBottom: 6 },
  hintText: { color: c.ink, fontFamily: font.regular, fontSize: 14, lineHeight: 20 },
  full: { alignSelf: 'flex-start', backgroundColor: c.page + 'B3', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3 },
  text: { color: c.ink, fontFamily: font.regular, fontSize: 13, lineHeight: 17 },
  dot: { width: 24, height: 24, borderRadius: 12, backgroundColor: c.page + '99', borderWidth: 1, borderColor: c.rule, alignItems: 'center', justifyContent: 'center' },
  i: { fontFamily: font.bold, fontSize: 14, lineHeight: 17 },
}));
