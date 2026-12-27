// The open deployment (N17 step 2, docs/strike-team-plan.md, "How it behaves"): Sizeup opens on
// it while one is open. Its map, the layers button (Road hazards, Limits and fords, Wind arrows), the menu on the strip as on a job
// (D46), which says Sizeup is unofficial at the top (D23), and Find a place, which for now is the address
// screen: a job opens on top and Finish job comes back here. Marks (step 3): Mark, at the truck
// in one tap with a good fix or else Place it; each saved before it shows, with Undo; a tapped
// mark gives its full words, Move and Remove. Water (step 4): tap any water for Directions, Empty
// or Can't use; marked water is crossed out on every map and left out of every nearest list.
import { useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { addMark, type Change, clearWater, type Deployment, LABEL, lastActivity, leftOpen, markWater, type MarkKind, moveMark, removeMark, WATER_LABEL, waterNote, type WaterState } from './deployment.ts';
import { fromTruck as awayFromTruck } from './marks.ts';
import { kindLabel, verifiedText, type WaterPoint } from './water.ts';
import { Ask } from './Ask.tsx';
import { DeploymentMap } from './DeploymentMap.tsx';
import { NOT_SAVED, UNREADABLE } from './deploymentStore.ts';
import { countOf, isEmpty } from './pastDeployment.ts';
import type { Finished } from './pastStore.ts';
import { fixProblem, markWords } from './marks.ts';
import { MarkScreen } from './MarkScreen.tsx';
import { PlaceMark } from './PlaceMark.tsx';
import { useHotspots } from './hotspotsStore.ts';
import { useIncidents } from './incidentsStore.ts';
import type { Point } from './location.ts';
import type { StackItem } from './MapStack.tsx';
import { MapStrip, STRIP_H } from './PageStrip.tsx';
import { SHORT } from './safety.ts';
import type { Marker } from './settings.ts';
import { font, themed } from './theme.ts';
import { clock, when } from './time.ts';
import type { Truck } from './truck.ts';
import { useLook, Warning } from './ui.tsx';
import { useHere } from './useHere.ts';
import { useForecast } from './weatherStore.ts';
import { WindBox } from './WindBox.tsx';

/** Somewhere in Victoria, for a map with no truck, no Staging mark and no area. */
const VICTORIA: Point = { lat: -37.0, lon: 144.5 };

type Props = {
  /** The open deployment, or null when its file can't be read. */
  deployment: Deployment | null;
  /** Said once on the map, such as that the last save couldn't be read. */
  note: string | null;
  now: number;
  /** The middle of the member's area, for a map with nothing else to open on. */
  area: Point | null;
  marker: Marker;
  arrows: boolean;
  onArrows: (on: boolean) => void;
  /** Two switches that are on again for a new deployment, and when Sizeup is opened again (D47). */
  hazards: boolean;
  onHazards: (on: boolean) => void;
  limits: boolean;
  onLimits: (on: boolean) => void;
  truckSet: Truck | null;
  /** Find a place, measured from the truck if there is a position now, else the Staging mark. */
  onFind: (from: Point | null, name: 'the truck' | 'your Staging mark' | null) => void;
  /** From a grid reference (step 5): mark something there. Taken once, then onMarkAt(null). */
  markAt?: { point: Point; why: string } | null;
  onMarkAt?: () => void;
  onSettings: () => void;
  onSources: () => void;
  /** Moves it to Past deployments (N24), or deletes it if it can't be read. */
  onEnd: () => Promise<Finished['state']>;
  /** Saves the deployment as changed. False if it couldn't be: then the change is not shown. */
  onChange: (d: Deployment) => Promise<boolean>;
  /** Directions to a water point: a job opens on top. */
  onDirections: (p: Point, name: string) => void;
};

/** The Saved strip stays this long, or until the next thing is done. */
export const SAVED_MS = 20_000;

type Placing = { kind: MarkKind; moving: string | null; why: string | null; seen: number; start: Point };

export function DeploymentScreen({ deployment: d, note, now, area, marker, arrows, onArrows, hazards, onHazards, limits, onLimits, truckSet, onFind, onSettings, onSources, onEnd, onChange, onDirections, markAt = null, onMarkAt = () => {} }: Props) {
  const { mode, ui } = useLook();
  const s = sheet(mode);
  const [menu, setMenu] = useState(false);
  const [ending, setEnding] = useState(false);
  const [endFailed, setEndFailed] = useState<string | null>(null);
  const [noteGone, setNoteGone] = useState(false);
  // Asked once each time Sizeup comes back to the deployment; it never ends by itself.
  const [stillAsked, setStillAsked] = useState(false);
  const here = useHere(!!d);
  const staging = d?.marks.find((m) => m.kind === 'staging')?.point ?? null;
  // The forecast for the Staging mark's area, else the truck's, rounded to about 10 km (D30).
  const wind = useForecast(staging ?? here.fix?.point ?? null);
  const incidents = useIncidents(!!d);
  const hot = useHotspots(!!d);
  const windNow = useMemo(() => ({ f: wind.forecast, now }), [wind.forecast, now]);

  const truck = here.you?.point ?? null;
  const home = truck ?? staging ?? area ?? VICTORIA;
  // Opened again on the truck, once, when its first position comes in after the map opened elsewhere.
  const opensOn = truck ? 'truck' : 'elsewhere';

  const [marking, setMarking] = useState(false);
  // A grid square to mark in: every kind is placed there, none at the truck.
  const [placeAt, setPlaceAt] = useState<{ point: Point; why: string } | null>(null);
  useEffect(() => { if (markAt) { setPlaceAt(markAt); setMarking(true); onMarkAt(); } }, [markAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const find = () => onFind(truck ?? staging, truck ? 'the truck' : staging ? 'your Staging mark' : null);
  const [placing, setPlacing] = useState<Placing | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [together, setTogether] = useState<string[]>([]); // every mark in the tag tapped, that one first
  const [done, setDone] = useState<{ said: string; before: Deployment } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { if (!done) return; const t = setTimeout(() => setDone(null), SAVED_MS); return () => clearTimeout(t); }, [done]);
  const mark = chosen ? d?.marks.find((m) => m.id === chosen) ?? null : null;
  const beside = mark ? together.filter((id) => id !== chosen).flatMap((id) => d?.marks.find((m) => m.id === id) ?? []) : [];
  const [water, setWater] = useState<WaterPoint | null>(null);

  const asking = !!d && !stillAsked && leftOpen(d, now);
  const over = menu || ending || asking;
  useEffect(() => {
    if (!menu && !ending && !marking && !placing && !chosen && !water) return;
    const h = BackHandler.addEventListener('hardwareBackPress', () => {
      if (ending) setEnding(false); else if (menu) setMenu(false); else if (placing) setPlacing(null); else if (marking) { setMarking(false); setPlaceAt(null); } else if (water) setWater(null); else setChosen(null);
      return true;
    });
    return () => h.remove();
  }, [menu, ending, marking, placing, chosen, water]);

  /** Saved first, shown after: a mark that isn't on the phone is never shown as saved. */
  const apply = async (c: Change | null, said: string) => {
    if (!c) return;
    setChosen(null); setWater(null); setDone(null); setFailed(false);
    if (await onChange(c.after)) setDone({ said, before: c.before });
    else setFailed(true);
  };
  const undo = async () => {
    if (!done) return;
    const before = done.before;
    setDone(null);
    if (!(await onChange(before))) setFailed(true);
  };
  const atTruck = (k: MarkKind) => {
    if (!d) return;
    const t = Date.now(), problem = fixProblem(here.fix, t);
    setMarking(false);
    if (problem || !here.fix) { setPlacing({ kind: k, moving: null, why: problem, seen: t, start: here.fix?.point ?? home }); return; }
    const c = addMark(d, k, here.fix.point, t, 'truck');
    apply(c, `${c.said}${c.said.endsWith('here') ? '' : ' here'}, ${clock(t)}`);
  };
  const seenFrom = (k: MarkKind) => {
    setMarking(false);
    setPlacing({ kind: k, moving: null, why: placeAt?.why ?? null, seen: Date.now(), start: placeAt?.point ?? truck ?? home });
    setPlaceAt(null);
  };
  const placed = (p: Point) => {
    if (!d || !placing) return;
    const { kind, moving, seen } = placing;
    setPlacing(null);
    if (moving) { apply(moveMark(d, moving, p, seen), `${LABEL[kind]} moved, ${clock(seen)}`); return; }
    const c = addMark(d, kind, p, seen, 'placed');
    apply(c, c.said.endsWith('here') ? `${LABEL[kind]} moved, seen ${clock(seen)}` : `${LABEL[kind]}, seen ${clock(seen)}`);
  };

  const end = async () => {
    const r = await onEnd();
    if (r === 'done') return;
    setEndFailed(r === 'not-kept' ? "Not finished: couldn't keep it. Is the phone full? Your marks are still here." : "Couldn't close the deployment's files. Try again.");
    setEnding(false);
  };

  // Only what is drawn on the map, as on a job (D46). Topo has no switch here (D36).
  const stack: StackItem[] = [
    { key: 'hazards', label: 'Road hazards', icon: 'hazards', on: hazards, onPress: () => onHazards(!hazards) },
    { key: 'limits', label: 'Limits and fords', icon: 'limits', on: limits, onPress: () => onLimits(!limits) },
    { key: 'wind', label: 'Wind arrows', icon: 'wind', on: arrows, onPress: () => onArrows(!arrows) },
  ];

  if (!d) {
    return (
      <View style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={ui.page}>
          <Text style={ui.h1} accessibilityRole="header">Deployment</Text>
          <Warning stop>{UNREADABLE}</Warning>
          {endFailed && <Warning>{endFailed}</Warning>}
          <Pressable style={[ui.btn, s.big]} onPress={() => setEnding(true)} accessibilityRole="button"><Text style={ui.btnText}>End deployment</Text></Pressable>
          <Pressable style={ui.link} onPress={onSources} accessibilityRole="button"><Text style={ui.linkText}>Sources and about</Text></Pressable>
        </ScrollView>
        {ending && <Ask title="End this deployment?" body="It can't be read, so it is deleted from this phone." yes="End deployment" no="Keep it" onYes={end} onNo={() => setEnding(false)} />}
      </View>
    );
  }

  if (marking) {
    return <MarkScreen now={now} onTruck={atTruck} onPlace={seenFrom} onCancel={() => { setMarking(false); setPlaceAt(null); }}
      placeOnly={placeAt ? 'In the grid square. Say what it is, then place it on the map.' : null} />;
  }
  if (placing) {
    return (
      <PlaceMark kind={placing.kind} moving={!!placing.moving} start={placing.start} you={here.you} marker={marker}
        others={d.marks.filter((m) => m.id !== placing.moving)} why={placing.why} seen={placing.seen} now={now}
        onSave={placed} onCancel={() => setPlacing(null)} />
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }} importantForAccessibility={over ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={over}>
        <View style={s.top}>
          <Text style={ui.h2} accessibilityRole="header">Deployment</Text>
          <Text style={ui.small}>Started {when(d.started, now)}. Your marks, on this phone only.</Text>
        </View>
        <DeploymentMap key={opensOn} home={home} you={here.you} staging={staging} hazards={hazards} limits={limits} truck={truckSet} marker={marker} wind={windNow} arrows={arrows}
          hotspots={hot} incidents={incidents.feed} stack={stack} shown={!over}
          marks={d.marks} chosen={chosen} onMark={(id, also = []) => { setChosen(id); setTogether(id ? [id, ...also] : []); if (id) { setDone(null); setWater(null); } }} now={now}
          water={d.water} pickedWater={water} onWater={(w) => { setWater(w); if (w) { setDone(null); setChosen(null); } }}>
          <WindBox f={wind.forecast} busy={wind.busy} now={now} arrows={arrows} full onPress={() => onArrows(!arrows)} />
        </DeploymentMap>
        <View style={s.bar}>
          {note && !noteGone && (
            <Pressable onPress={() => setNoteGone(true)} accessibilityRole="button" accessibilityHint="Tap to close"><Warning>{note}</Warning></Pressable>
          )}
          {endFailed && <Warning>{endFailed}</Warning>}
          {failed && <Warning stop>{NOT_SAVED}</Warning>}
          {mark && (() => { const w = markWords(mark, truck, now); return (
            <View style={s.strip} accessibilityLiveRegion="polite" testID="mark-strip">
              <View style={s.row}>
                <View style={{ flex: 1 }}>
                  <Text style={ui.name}>{w.title}</Text>
                  {w.lines.map((l) => <Text key={l} style={ui.body}>{l}</Text>)}
                </View>
                <Pressable style={s.close} onPress={() => setChosen(null)} accessibilityRole="button" accessibilityLabel="Close"><Text style={ui.btnText}>Close</Text></Pressable>
              </View>
              {beside.length > 0 && (
                <View style={{ gap: 8 }}>
                  <Text style={ui.small}>Also here</Text>
                  <ScrollView style={{ maxHeight: 170, flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
                  {beside.map((m) => (
                    <Pressable key={m.id} style={ui.btn} onPress={() => setChosen(m.id)} accessibilityRole="button" testID={`beside-${m.id}`}>
                      <Text style={ui.btnText}>{LABEL[m.kind]} {clock(m.at)}</Text>
                    </Pressable>
                  ))}
                  </ScrollView>
                </View>
              )}
              <View style={s.row}>
                <Pressable style={[ui.btn, s.grow]} onPress={() => { setChosen(null); setPlacing({ kind: mark.kind, moving: mark.id, why: null, seen: Date.now(), start: mark.point }); }} accessibilityRole="button"><Text style={ui.btnText}>Move</Text></Pressable>
                <Pressable style={[ui.btn, s.grow]} onPress={() => apply(removeMark(d, mark.id, Date.now()), `${LABEL[mark.kind]} removed`)} accessibilityRole="button"><Text style={ui.btnText}>Remove</Text></Pressable>
              </View>
            </View>
          ); })()}
          {water && !mark && (() => {
            const note = waterNote(d.water, water), hydrant = water.kind === 'hydrant';
            const title = hydrant ? 'Hydrant' : `Unverified ${kindLabel[water.kind].toLowerCase()}`;
            const away = awayFromTruck(truck, { lat: water.lat, lon: water.lon });
            const said = (st: WaterState) => `${title} marked ${WATER_LABEL[st].toLowerCase()}, ${clock(Date.now())}`;
            const set = (st: WaterState) => apply(markWater(d, { id: water.id, kind: water.kind, point: { lat: water.lat, lon: water.lon } }, st, Date.now()), said(st));
            return (
              <View style={s.strip} accessibilityLiveRegion="polite" testID="water-strip">
                <View style={s.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={ui.name}>{title}</Text>
                    {away && <Text style={ui.body}>{away}, in a straight line.</Text>}
                    <Text style={ui.small}>{hydrant ? `${verifiedText(water.verified) ?? 'Listed by the water corporation'}. Vicmap Hydro.` : 'Mapped, never checked. Vicmap Hydro.'}</Text>
                    {note && <Text style={ui.name}>You marked it {WATER_LABEL[note.state].toLowerCase()}, {when(note.at, now)}.</Text>}
                  </View>
                  <Pressable style={s.close} onPress={() => setWater(null)} accessibilityRole="button" accessibilityLabel="Close"><Text style={ui.btnText}>Close</Text></Pressable>
                </View>
                <Pressable style={[ui.btn, ui.main, s.grow]} onPress={() => { setWater(null); onDirections({ lat: water.lat, lon: water.lon }, title); }} accessibilityRole="button" accessibilityLabel={`Directions to the ${title.toLowerCase()}`}>
                  <Text style={[ui.btnText, ui.mainText]}>Directions</Text>
                </Pressable>
                <View style={s.row}>
                  {note ? (
                    <Pressable style={[ui.btn, s.grow]} onPress={() => apply(clearWater(d, water, Date.now()), `${title}: your note taken off`)} accessibilityRole="button"><Text style={ui.btnText}>Take the note off</Text></Pressable>
                  ) : (
                    <>
                      <Pressable style={[ui.btn, s.grow]} onPress={() => set('empty')} accessibilityRole="button" accessibilityLabel={`Mark the ${title.toLowerCase()} empty`}><Text style={ui.btnText}>Empty</Text></Pressable>
                      <Pressable style={[ui.btn, s.grow]} onPress={() => set('cant-use')} accessibilityRole="button" accessibilityLabel={`Mark the ${title.toLowerCase()} can't use`}><Text style={ui.btnText}>Can't use</Text></Pressable>
                    </>
                  )}
                </View>
              </View>
            );
          })()}
          {done && !mark && !water && (
            <View style={[s.row, s.strip]} accessibilityLiveRegion="polite" testID="saved-strip">
              <View style={{ flex: 1 }}>
                <Text style={ui.name}>{done.said}</Text>
                <Text style={ui.small}>Saved on this phone.</Text>
              </View>
              <Pressable style={[ui.btn, s.undo]} onPress={undo} accessibilityRole="button" accessibilityLabel={`Undo: ${done.said}`}><Text style={ui.btnText}>Undo</Text></Pressable>
            </View>
          )}
          {here.access && here.access !== 'yes' && (
            <View style={s.row}>
              <Text style={[ui.name, { flex: 1 }]}>{here.access === 'settings' ? "Sizeup needs your exact location to show the truck. Allow it in the phone's settings." : 'Sizeup needs your location to show the truck.'}</Text>
              {here.access === 'no' && <Pressable style={ui.btn} onPress={here.allow} accessibilityRole="button" accessibilityLabel="Allow location"><Text style={ui.btnText}>Allow</Text></Pressable>}
            </View>
          )}
          {!mark && !water && (
            <View style={s.row}>
              <Pressable style={[ui.btn, ui.main, s.big, { flex: 3 }]} onPress={() => { setDone(null); setFailed(false); setMarking(true); }} accessibilityRole="button" accessibilityLabel="Mark" accessibilityHint="Mark a place at the truck or on the map">
                <Text style={[ui.btnText, ui.mainText, s.bigText]}>Mark</Text>
              </Pressable>
              <Pressable style={[ui.btn, s.big, { flex: 2 }]} onPress={find} accessibilityRole="button" accessibilityHint="An address, coordinates or grid reference.">
                <Text style={ui.btnText}>Find a place</Text>
              </Pressable>
            </View>
          )}
        </View>
      </View>
      <View importantForAccessibility={ending || asking ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={ending || asking}>
        <MapStrip menu={menu} onMap={() => setMenu(false)} onMenu={() => setMenu(!menu)} />
      </View>

      {menu && (
        <View style={s.over}>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={ui.page}>
            <Text style={ui.h1} accessibilityRole="header">Menu</Text>
            <Text style={ui.name}>{SHORT}</Text>
            {([
              ['Find a place', 'An address, coordinates or grid reference', find],
              ['Settings', 'Your area, station, truck, wind arrows, look', onSettings],
              ['Sources and about', 'Where each thing comes from', onSources],
              ['Finish deployment', 'Asks first, then moves it to Past deployments', () => setEnding(true)],
            ] as const).map(([name, under, go]) => (
              <Pressable key={name} style={s.menuRow} onPress={() => { setMenu(false); go(); }} accessibilityRole="button" accessibilityLabel={name} accessibilityHint={under}>
                <Text style={ui.name}>{name}</Text>
                <Text style={ui.small}>{under}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
      {ending && (
        <Ask title="Finish this deployment?"
          body={isEmpty(d) ? 'Nothing was marked, so nothing is kept.' : `It moves to Past deployments${d.marks.length || d.water.length ? `, with your ${countOf(d)}` : ''}. It stays on this phone until you delete it.`}
          yes="Finish" no="Keep going" onYes={end} onNo={() => setEnding(false)} />
      )}
      {asking && !ending && (
        <Ask title="Still on this deployment?" body={`Nothing has been marked since ${when(lastActivity(d), now)}.`}
          yes="Finish it" no="Keep it" onYes={() => { setStillAsked(true); setEnding(true); }} onNo={() => setStillAsked(true)} />
      )}
    </View>
  );
}

const sheet = themed((c) => StyleSheet.create({
  top: { paddingHorizontal: 16, paddingBottom: 8, gap: 2 },
  bar: { backgroundColor: c.page, borderTopWidth: 1, borderTopColor: c.rule, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, gap: 10 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  big: { minHeight: 72 },
  bigText: { fontSize: 24, fontFamily: font.bold },
  // The strip stays below the menu, to close it from (D46).
  over: { position: 'absolute', left: 0, right: 0, top: 0, bottom: STRIP_H, backgroundColor: c.page },
  menuRow: { minHeight: 60, justifyContent: 'center', borderTopWidth: 1, borderTopColor: c.rule, paddingVertical: 8, gap: 2 },
  strip: { gap: 10 },
  grow: { flex: 1, minHeight: 60, justifyContent: 'center' },
  close: { minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center' },
  undo: { minHeight: 56, minWidth: 96, justifyContent: 'center' },
}));
