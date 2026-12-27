// Shared by the maps: the offline style for a point, the job pin, and the compass that
// puts north back up once a map is turned (D21).
import { useEffect, useState } from 'react';
import { Linking, Pressable, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { type MapSource, mapSource, mapStyle, stateStyle } from './basemap';
import { onPacksChanged } from './packStore.ts';
import { label } from './packs.ts';
import type { Point } from './location.ts';
import { font, type Mode, themed } from './theme.ts';
import { useLook } from './ui.tsx';

let styles: Record<string, object> = {};
onPacksChanged(() => { styles = {}; });

/** In the browser the state map is fetched the first time: with poor signal, the district's map alone after this long. */
const STATE_WAIT_MS = 6000;

/** The offline map style for a point, from the pack that holds it. `state`: with the rest of Victoria round it. */
export function useMapStyle(point: Point | null, mode: Mode, state = false) {
  const [src, setSrc] = useState<MapSource | null>(null);
  const [got, setGot] = useState<{ mode: Mode; style: object } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gen, setGen] = useState(0);
  useEffect(() => onPacksChanged(() => setGen((g) => g + 1)), []);
  const at = point ? `${point.lat.toFixed(3)},${point.lon.toFixed(3)}` : '';
  useEffect(() => {
    let live = true;
    (async () => {
      const m = await mapSource(point);
      const key = `${m.key}:${mode}${state ? ':state' : ''}`;
      const whole = state && !styles[key] ? await Promise.race([stateStyle(m, mode).catch(() => null), new Promise<null>((no) => setTimeout(() => no(null), STATE_WAIT_MS))]) : null;
      const st = styles[key] ?? whole ?? await mapStyle(m, mode);
      if (!state || whole) styles[key] = st; // without the state, it is tried again next time
      if (live) { setSrc(m); setGot({ mode, style: st }); setError(null); }
    })().catch((e) => { if (live) setError(String(e)); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, gen, mode, state]);
  // Never the other mode's: the browser's map keeps the style it was made with.
  return { style: got?.mode === mode ? got.style : null, error, src };
}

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
export const CREDIT = '© OpenStreetMap contributors, Protomaps';
export const COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';

/**
 * The map's credit (D23), in place of MapLibre's own: in full, see-through, when the map opens,
 * then a small "i" dot after 5 seconds or once the map is touched. Tapping the dot shows it
 * again; tapping the words opens OpenStreetMap's copyright page.
 */
export function MapCredit({ style, touched = 0 }: { style?: StyleProp<ViewStyle>; touched?: number }) {
  const { c, mode } = useLook();
  const s = credit(mode);
  const [open, setOpen] = useState(true);
  useEffect(() => { if (!open) return; const t = setTimeout(() => setOpen(false), CREDIT_MS); return () => clearTimeout(t); }, [open]);
  useEffect(() => { if (touched) setOpen(false); }, [touched]);
  return (
    <View style={[s.at, style]} pointerEvents="box-none">
      {open ? (
        <Pressable style={s.full} onPress={() => Linking.openURL(COPYRIGHT_URL).catch(() => {})} accessibilityRole="link" accessibilityLabel={`Map data ${CREDIT}`} testID="credit-full">
          <Text style={s.text} maxFontSizeMultiplier={1.2}>{CREDIT}</Text>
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
  full: { alignSelf: 'flex-start', backgroundColor: c.page + 'B3', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3 },
  text: { color: c.ink, fontFamily: font.regular, fontSize: 13, lineHeight: 17 },
  dot: { width: 24, height: 24, borderRadius: 12, backgroundColor: c.page + '99', borderWidth: 1, borderColor: c.rule, alignItems: 'center', justifyContent: 'center' },
  i: { fontFamily: font.bold, fontSize: 14, lineHeight: 17 },
}));
