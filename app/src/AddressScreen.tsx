// The first screen (docs/directions-first.md, Address): type part of the address, tap it in
// the list. The list comes from the packs on the phone; nothing typed leaves it, unless the
// crew taps Try Google Maps.
import { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { suggest } from './addresses.ts';
import type { Match } from './address.ts';
import type { Row } from './addressPack.ts';
import { SHOWN } from './addressSearch.ts';
import { nice, preview } from './job.ts';
import { findLocation, formatPoint, tooCoarse } from './location.ts';
import { type Fit, type From, fits as fitsOf, listFits, readAs, readGrid } from './grid.ts';
import { nearestLocality } from './addresses.ts';
import { SHORT } from './safety.ts';
import { font, themed } from './theme.ts';
import { enough, readTyped } from './typeahead.ts';
import { useLook, Warning } from './ui.tsx';
import { ROUND, RoundButton } from './MapStack.tsx';
import { SizeupMark } from './SizeupMark.tsx';
import { roughlyHere } from './nav/gps.ts';
import { dist } from './water.ts';

type Props = {
  /** Clipboard text that reads as a job, or null. */
  clip: string | null;
  onPaste: () => void;
  /** A row was tapped: its own point, not another search. */
  onRow: (text: string, m: Match) => void;
  /** Coordinates or a map link typed or pasted into the field. */
  onText: (text: string) => void;
  onPickOnMap: () => void;
  onGoogle: (typed: string) => void;
  area: string | null;
  onArea: () => void;
  /** The district packs on the phone, as text, or null for none. */
  packs: string | null;
  packNote: string | null;
  onMaps: () => void;
  onSettings: () => void;
  onSources?: () => void;
  /** A job was just finished: offer to say how it went (test group). */
  onFeedback?: () => void;
  /** Strike team marks (N17): Start a deployment, or back to the open one. */
  deployment?: { name: string; under: string; go: () => void } | null;
  /** Past deployments (N24): last in the menu, and a line on the screen just after one is finished. */
  past?: { count: number; justFinished: boolean; go: () => void } | null;
  /** Something to say at the top, such as a deployment that couldn't be saved. */
  note?: string | null;
  /**
   * Find a place on a deployment (N17 step 5): grid references too, listed nearest to `from`
   * first. A tap shows the square; nothing starts directions from a grid reference by itself.
   */
  grid?: { from: From; onFit: (text: string, fit: Fit, near: string | null) => void; typed?: string } | null;
};

type Found = { text: string; rows: Row[]; problem: string | null };

/** The rows for the text, newest text only: a slow answer to older typing is dropped. */
export function useRows(text: string, area: string | null, here: { lat: number; lon: number } | null): Found | null {
  const [found, setFound] = useState<Found | null>(null);
  const want = useRef('');
  useEffect(() => {
    want.current = text;
    if (!text) { setFound(null); return; }
    const t = setTimeout(() => {
      const mine = () => want.current === text;
      suggest(text, area, here).then(
        (rows) => mine() && setFound({ text, rows, problem: null }),
        (e) => mine() && setFound({ text, rows: [], problem: String(e) }),
      );
    }, 60);
    return () => { clearTimeout(t); want.current = ''; };
  }, [text, area, here]);
  return found;
}

export const placeNote = (r: Row) => r.note ?? (r.kind === 'corner' ? 'corner' : r.kind === 'road' ? 'no number' : r.kind === 'place' ? 'suburb only' : null);

export function AddressScreen(p: Props) {
  const { mode, c, ui } = useLook();
  const s = styles(mode);
  const [typed, setTyped] = useState(p.grid?.typed ?? ''); // back from a grid square: what was typed
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    if (!menu) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setMenu(false); return true; });
    return () => sub.remove();
  }, [menu]);
  const text = typed.trim();
  const direct = text ? findLocation(text) : null;
  const isDirect = direct?.kind === 'point' || direct?.kind === 'shortlink';
  // D29: where the phone is, once, to put the nearest places first. Asks nothing; never sent.
  const [here, setHere] = useState<{ lat: number; lon: number } | null>(null);
  useEffect(() => { let live = true; roughlyHere().then((h) => { if (live && h) setHere({ lat: Math.round(h.lat * 1000) / 1000, lon: Math.round(h.lon * 1000) / 1000 }); }); return () => { live = false; }; }, []);
  const gr = p.grid && !isDirect ? readGrid(text) : null;
  const gridList = useMemo(() => (gr && p.grid ? listFits(fitsOf(gr), p.grid.from) : null), [gr?.kind, gr?.text, gr && 'zone' in gr ? gr.zone : null, p.grid?.from]); // eslint-disable-line react-hooks/exhaustive-deps
  const nears = useNears(gridList?.list.slice(0, SHOWN).map((x) => x.middle) ?? []);
  const found = useRows(isDirect || gr ? '' : text, p.area, here);
  const sides = readTyped(text).sides;
  const ready = !!text && !isDirect && sides.every(enough);
  const coarse = isDirect || gr ? null : tooCoarse(text);
  const none = !coarse && ready && found?.text === text && !found.problem && !found.rows.length;
  const rows = text && !isDirect && !gr ? found?.rows ?? [] : [];

  return (
    <View style={s.page}>
      {/* The mark and the name, with the short notice under them (D23, D24). */}
      <View style={s.top} accessible accessibilityLabel={`Sizeup. ${SHORT}`}>
        <SizeupMark />
        <View>
          <Text style={s.brand}>Sizeup</Text>
          <Text style={ui.small}>{SHORT}</Text>
        </View>
      </View>

      <>
          {p.note && <Warning>{p.note}</Warning>}
          {p.past?.justFinished && !typed && (
            <Pressable style={s.menuRow} onPress={p.past.go} accessibilityRole="button" accessibilityLabel="Deployment finished. See it in Past deployments" testID="just-finished">
              <Text style={ui.name}>Deployment finished</Text>
              <Text style={ui.small}>Kept in Past deployments. <Text style={{ textDecorationLine: 'underline' }}>See it</Text></Text>
            </Pressable>
          )}
          <Text style={ui.h1} nativeID="where">{p.grid ? 'Find a place' : "Where's the job?"}</Text>
          <View style={s.fieldRow}>
            <TextInput
              style={s.field}
              value={typed}
              onChangeText={setTyped}
              autoFocus
              placeholder={p.grid ? 'Address, coordinates or grid ref' : '12 High St'}
              placeholderTextColor={c.quiet}
              accessibilityLabel={p.grid ? 'Find a place. Address, coordinates or grid reference' : "Where's the job? Address, street or corner"}
              autoCorrect={false}
              autoComplete="off"
              importantForAutofill="no"
              autoCapitalize="words"
              returnKeyType="done"
            />
            {!!typed && (
              <Pressable style={[ui.btn, s.side]} onPress={() => setTyped('')} accessibilityRole="button" accessibilityLabel="Clear the address"><Text style={ui.btnText}>Clear</Text></Pressable>
            )}
          </View>

          <ScrollView style={s.list} keyboardShouldPersistTaps="always">
            {isDirect && (
              <Pressable style={s.row} onPress={() => p.onText(text)} accessibilityRole="button">
                <Text style={s.street}>{direct.kind === 'point' ? formatPoint(direct.point) : 'Open this map link'}</Text>
                <Text style={s.suburb}>{direct.kind === 'point' ? 'Use this point' : 'Read where it points'}</Text>
              </Pressable>
            )}
            {gr && gridList && (
              <>
                <Text style={[ui.name, s.more]} testID="grid-read">{readAs(gr, gridList.list.length)}{gridList.order && gridList.list.length > 1 ? ` ${gridList.order}` : ''}</Text>
                {gridList.list.length > 1 && !p.grid!.from && <Text style={ui.small}>{gridList.order}</Text>}
                {gridList.list.slice(0, SHOWN).map((x, i) => {
                  const near = nears[i] ? nice(nears[i]!) : null;
                  const title = x.words ?? `Zone ${x.zone}`;
                  return (
                    <Pressable key={`${x.zone}${x.middle.lat}${x.middle.lon}`} style={s.row} accessibilityRole="button"
                      accessibilityLabel={[title, near ? `near ${near}` : null, 'show on the map'].filter(Boolean).join(', ')}
                      onPress={() => p.grid!.onFit(typed, x, near)}>
                      <Text style={s.street}>{title}</Text>
                      <Text style={s.suburb}>{near ? `Near ${near}` : `Zone ${x.zone}`}</Text>
                    </Pressable>
                  );
                })}
                {gridList.list.length > SHOWN && <Text style={[ui.detail, s.more]}>More places fit. These are the nearest.</Text>}
              </>
            )}
            {rows.slice(0, SHOWN).map((r) => {
              const w = placeNote(r), street = nice(r.street);
              // How far, to the suburb's middle: an estimate, so it says about (D29).
              const far = here && Number.isFinite(r.far) && r.far > 0 ? `about ${dist(r.far)}` : null;
              const under = [nice(r.suburb), far].filter(Boolean).join(' · ');
              return (
                <Pressable key={r.key} style={s.row} accessibilityRole="button"
                  accessibilityLabel={[street, w, nice(r.suburb), far ? `${far} away` : null].filter(Boolean).join(', ')}
                  onPress={() => { r.match().then((m) => p.onRow([street, nice(r.suburb)].filter(Boolean).join(', '), m), () => {}); }}>
                  <Text style={s.street} numberOfLines={2}>{street}{w ? <Text style={s.why}>, {w}</Text> : null}</Text>
                  {!!under && <Text style={s.suburb} numberOfLines={1}>{under}</Text>}
                </Pressable>
              );
            })}
            {rows.length > SHOWN && <Text style={[ui.detail, s.more]}>More places fit. Type more, or add the suburb.</Text>}
            {found?.problem && <Warning>Could not open the address data: {found.problem}</Warning>}
            {coarse && <Warning>These could be {coarse} out: too few decimal places. Use coordinates with at least 3, or pick on the map.</Warning>}
            {none && <Text style={[ui.name, s.more]}>Not in the maps on this phone.</Text>}
            {none && (
              <Pressable style={s.row} onPress={() => p.onGoogle(text)} accessibilityRole="button">
                <Text style={s.street}>Try Google Maps</Text>
                <Text style={s.suburb}>Sends what you typed to Google</Text>
              </Pressable>
            )}
            <Pressable style={s.row} onPress={p.onPickOnMap} accessibilityRole="button">
              <Text style={s.street}>Pick on the map</Text>
            </Pressable>
            {!p.area && !here && !text && (
              <Pressable style={ui.link} onPress={p.onArea} accessibilityRole="button"><Text style={ui.linkText}>Set your area to list the nearest first</Text></Pressable>
            )}
            {p.packNote && <Text style={ui.small}>{p.packNote}</Text>}
            {p.onFeedback && !text && (
              <Pressable style={ui.link} onPress={p.onFeedback} accessibilityRole="button"><Text style={ui.linkText}>How did that job go? (test group)</Text></Pressable>
            )}
          </ScrollView>
      </>

      {/* One rule on every screen (D24): Menu bottom left, the main thing to do bottom right. */}
      <RoundButton icon="menu" label="Menu" onPress={() => setMenu(true)} style={s.menu} testID="address-menu" />
      {!typed && p.clip && (
        <Pressable style={[ui.btn, ui.main, s.paste]} onPress={p.onPaste} accessibilityRole="button" accessibilityLabel={`Paste the job: ${preview(p.clip)}`}>
          <Text style={[ui.btnText, ui.mainText]}>Paste the job</Text>
        </Pressable>
      )}
      {menu && (
        <View style={s.over}>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={[ui.page, { paddingBottom: 12 + ROUND + 24 }]}>
            <Text style={ui.h1} accessibilityRole="header">Menu</Text>
            <Text style={ui.name}>{SHORT}</Text>
            {([
              ['Offline maps', p.packs ?? 'Geelong and Bellarine test area only', p.onMaps],
              ['Settings', 'Your area, station, truck, wind arrows, look', p.onSettings],
              ...(p.onSources ? [['Sources and about', 'Where each thing comes from', p.onSources] as const] : []),
              ...(p.deployment ? [[p.deployment.name, p.deployment.under, p.deployment.go] as const] : []),
              ...(p.past ? [['Past deployments', p.past.count ? `${p.past.count} kept on this phone` : 'None yet', p.past.go] as const] : []),
            ] as const).map(([name, under, go]) => (
              <Pressable key={name} style={s.menuRow} onPress={() => { setMenu(false); go(); }} accessibilityRole="button" accessibilityLabel={name} accessibilityHint={under}>
                <Text style={ui.name}>{name}</Text>
                <Text style={ui.small}>{under}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <RoundButton icon="close" label="Close" onPress={() => setMenu(false)} style={s.menu} testID="address-menu-close" />
        </View>
      )}
    </View>
  );
}

const styles = themed((c) => StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 16, paddingTop: 12, gap: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  brand: { color: c.ink, fontFamily: font.heading, fontSize: 24, lineHeight: 28 },
  menu: { position: 'absolute', left: 12, bottom: 12 },
  paste: { position: 'absolute', right: 12, bottom: 12, minHeight: ROUND, justifyContent: 'center', paddingHorizontal: 20 },
  over: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: c.page },
  menuRow: { minHeight: 64, justifyContent: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.rule },
  fieldRow: { flexDirection: 'row', gap: 8 },
  field: { flex: 1, minWidth: 0, minHeight: 68, borderRadius: 8, borderWidth: 2, borderColor: c.ink, color: c.ink, fontFamily: font.regular, fontSize: 26, paddingHorizontal: 14, paddingVertical: 8 },
  side: { minHeight: 68 },
  list: { flex: 1, marginBottom: ROUND + 12 },
  row: { minHeight: 76, justifyContent: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.rule },
  street: { color: c.ink, fontFamily: font.bold, fontSize: 22, lineHeight: 28 },
  why: { color: c.ink, fontFamily: font.regular, fontSize: 19 },
  suburb: { color: c.ink, fontFamily: font.regular, fontSize: 19, lineHeight: 25 },
  more: { paddingVertical: 12 },
}));

/** The nearest locality to each point, from the packs on the phone, for "Near X". */
function useNears(pts: { lat: number; lon: number }[]): (string | null)[] {
  const key = pts.map((p) => `${p.lat},${p.lon}`).join('|');
  const [got, setGot] = useState<{ key: string; names: (string | null)[] }>({ key: '', names: [] });
  useEffect(() => {
    if (!pts.length) return;
    let live = true;
    Promise.all(pts.map((p) => nearestLocality(p).catch(() => null))).then((names) => { if (live) setGot({ key, names }); });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return got.key === key ? got.names : [];
}
