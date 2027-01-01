// The open deployment (N17 step 2, docs/strike-team-plan.md, "How it behaves"): Sizeup opens on
// it while one is open. Its map, the layers button (Road hazards, Limits and fords, Wind arrows), the menu on the strip as on a job
// (D46), which points to VicEmergency for warnings at the top (D23, D68), and Find a place, which for now is the address
// screen: a job opens on top and Finish job comes back here. Marks (step 3): Mark, at the truck
// in one tap with a good fix or else Place it; each saved before it shows, with Undo; a tapped
// mark gives its full words, Move and Remove. Water (step 4): tap any water for Directions, Empty
// or Can't use. Notes (N30, D98) is a second page on the strip, or opens from a tablet's panel; marked water is crossed out on every map and left out of every nearest list.
import { useSatelliteItem } from './Satellite.tsx';
import { aboutWater } from './mapNotes.ts';
import { useWaterFrom } from './waterFrom.ts';
import { forgetToasts } from './Toast.tsx';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { addMark, addNote, BRIEF_LABEL, type Change, checkWords, clearWater, deleteNote, type Deployment, editNote, lastActivity, leftOpen, MARK_NOTE_LEN, markName, markWater, type MarkKind, moveMark, NAME_LEN, NOTE_LEN, noteMark, ONE_ONLY, removeMark, setBrief, WATER_LABEL, waterNote, type WaterState } from './deployment.ts';
import { fromTruck as awayFromTruck } from './marks.ts';
import { kindLabel, verifiedText, type WaterPoint } from './water.ts';
import { Ask } from './Ask.tsx';
import { DeploymentMap } from './DeploymentMap.tsx';
import { NOT_SAVED, UNREADABLE } from './deploymentStore.ts';
import { countOf, hasAny, isEmpty } from './pastDeployment.ts';
import type { Finished } from './pastStore.ts';
import { fixProblem, markWords, namesToOffer } from './marks.ts';
import { FillScreen, LastSpotScreen } from './FillScreen.tsx';
import { MarkScreen } from './MarkScreen.tsx';
import { MarksList } from './MarksList.tsx';
import { MenuButton } from './Pages.tsx';
import { RoundButton, type StackItem, warningsItem } from './MapStack.tsx';
import { PANEL_UP, thing, useTablet } from './tablet.ts';
import { PlaceMark } from './PlaceMark.tsx';
import { useHotspots } from './hotspotsStore.ts';
import { useWarnings } from './warningsStore.ts';
import { useDangerChip } from './FireDangerLine.tsx';
import { useIncidents } from './incidentsStore.ts';
import type { Point } from './location.ts';
import { NotesPage } from './NotesPage.tsx';
import { PageStrip, shutOff, Slid, STRIP_H, useSlide } from './PageStrip.tsx';
import type { Page } from './Pages.tsx';
import { LEAVE_OUT, WriteScreen } from './WriteScreen.tsx';
import { SHORT } from './safety.ts';
import type { Marker } from './settings.ts';
import { font, palettes, themed } from './theme.ts';
import { SPOT_NAME, SpotStrip } from './SpotStrip.tsx';
import { clock, when } from './time.ts';
import type { Truck } from './truck.ts';
import { RowIcon } from './RowIcons.tsx';
import { useLook, Warning } from './ui.tsx';
import { useHere } from './useHere.ts';
import { useForecast } from './weatherStore.ts';
import { useDeploymentWindNotice } from './useNotify.ts';
import { buildConditionsWidget, buildDeploymentWidget, buildNearbyWidget } from './widgets.ts';
import { setWidgetConditions, setWidgetDeployment, setWidgetNearby } from './widgetStore.ts';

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
  /** The Warnings switch (D109), the same. */
  warned?: boolean;
  onWarned?: (on: boolean) => void;
  truckSet: Truck | null;
  /** Find a place, measured from the truck if there is a position now, else the Staging mark. */
  onFind: (from: Point | null, name: 'the truck' | 'your Staging mark' | null) => void;
  /** From a grid reference (step 5): mark something there. Taken once, then onMarkAt(null). */
  markAt?: { point: Point; why: string } | null;
  onMarkAt?: () => void;
  onSettings: () => void;
  onSources: () => void;
  /** Offline maps, over the deployment (F43). */
  onMaps?: () => void;
  /** Moves it to Past deployments (N24), or deletes it if it can't be read. */
  onEnd: () => Promise<Finished['state']>;
  /** Saves the deployment as changed. False if it couldn't be: then the change is not shown. */
  onChange: (d: Deployment) => Promise<boolean>;
  /** What was dismissed, saved over whatever the deployment is by then. */
  onQuieted: (quieted: string[]) => Promise<boolean>;
  /** Directions to a water point: a job opens on top. */
  onDirections: (p: Point, name: string) => void;
};

/** The Saved strip stays this long, or until the next thing is done. */
export const SAVED_MS = 20_000;

type Placing = { kind: MarkKind; name?: string; moving: string | null; why: string | null; seen: number; start: Point };

export function DeploymentScreen({ deployment: d, note, now, area, marker, arrows, onArrows, hazards, onHazards, limits, onLimits, warned = true, onWarned = () => {}, truckSet, onFind, onSettings, onSources, onMaps, onEnd, onChange, onQuieted, onDirections, markAt = null, onMarkAt = () => {} }: Props) {
  useEffect(() => { forgetToasts(); }, []); // a new deployment: what is missing is said again
  const { mode, ui } = useLook();
  const s = sheet(mode);
  // On a tablet (N27) a panel lists the marks: beside the map sideways, under it upright.
  const tab = useTablet(), side = !!tab?.side, { height: winH } = useWindowDimensions();
  const [goTo, setGoTo] = useState<{ point: Point } | null>(null);
  const [menu, setMenu] = useState(false);
  const [ending, setEnding] = useState(false);
  const [endFailed, setEndFailed] = useState<string | null>(null);
  const [noteGone, setNoteGone] = useState(false);
  // Asked each time Sizeup comes back to the deployment, and again a day after the answer while it stays open. It never ends by itself.
  const [answered, setAnswered] = useState(0);
  const here = useHere(!!d);
  const staging = d?.marks.find((m) => m.kind === 'staging')?.point ?? null;
  // The forecast for the Staging mark's area, else the truck's, rounded to about 10 km (D30).
  const wind = useForecast(staging ?? here.fix?.point ?? null);
  useDeploymentWindNotice(!!d, wind.forecast, now);
  const incidents = useIncidents(!!d);
  const hot = useHotspots(!!d).feed;
  const warnings = useWarnings(!!d);
  const windNow = useMemo(() => ({ f: wind.forecast, now }), [wind.forecast, now]);
  useEffect(() => {
    setWidgetDeployment(buildDeploymentWidget(d, wind.forecast, now));
    setWidgetNearby(buildNearbyWidget(warnings.feed, incidents.feed, staging ?? here.fix?.point ?? area ?? null, now));
    if (wind.forecast) setWidgetConditions(buildConditionsWidget(wind.forecast, d?.brief?.team ?? d?.brief?.sector ?? null, now));
  }, [d, wind.forecast, warnings.feed, incidents.feed, staging, here.fix?.point, area, now]);

  const truck = here.you?.point ?? null;
  const danger = useDangerChip(warnings.feed, truck ?? staging, now);
  const home = truck ?? staging ?? area ?? VICTORIA;
  // Opened again on the truck, once, when its first position comes in after the map opened elsewhere.
  const opensOn = truck ? 'truck' : 'elsewhere';

  const [marking, setMarking] = useState(false);
  // A grid square to mark in: every kind is placed there, none at the truck.
  // From a long press (F37), exact: the mark is saved right there, with Undo.
  const [placeAt, setPlaceAt] = useState<{ point: Point; why: string; exact?: boolean } | null>(null);
  useEffect(() => { if (markAt) { setPlaceAt(markAt); setMarking(true); onMarkAt(); } }, [markAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const find = () => onFind(truck ?? staging, truck ? 'the truck' : staging ? 'your Staging mark' : null);
  const [placing, setPlacing] = useState<Placing | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [together, setTogether] = useState<string[]>([]); // every mark in the tag tapped, that one first
  /** What was just saved, with Undo; `mark` when it was a new mark, which a note can go on. */
  const [done, setDone] = useState<{ said: string; before: Deployment; mark?: string } | null>(null);
  const [page, setPage] = useState<Page>('drive'); // the map, or 'job' for Notes
  const slide = useSlide(page);
  const [naming, setNaming] = useState(false); // saying what an Other mark is
  // Writing a note: on the mark with this id, or a general one, new (null) or already there.
  const [writing, setWriting] = useState<{ on: 'mark'; id: string } | { on: 'notes'; id: string | null } | null>(null);
  const write = (w: typeof writing) => { setDone(null); setFailed(false); setWriting(w); };
  const [failed, setFailed] = useState(false);
  useEffect(() => { if (!done) return; const t = setTimeout(() => setDone(null), SAVED_MS); return () => clearTimeout(t); }, [done]);
  const mark = chosen ? d?.marks.find((m) => m.id === chosen) ?? null : null;
  const beside = mark ? together.filter((id) => id !== chosen).flatMap((id) => d?.marks.find((m) => m.id === id) ?? []) : [];
  const [water, setWater] = useState<WaterPoint | null>(null);
  const [dropped, setDropped] = useState<Point | null>(null); // an empty spot tapped (D112)
  /** Mark right there: from a long press, or Mark here on a tapped spot. */
  const markThere = (p: Point, why: string) => { setDropped(null); startMark(); setPlaceAt({ point: p, why, exact: true }); setMarking(true); };
  const waterSrc = useWaterFrom(water && water.kind !== 'hydrant' ? water : null);

  const [tool, setTool] = useState<'fill' | 'last' | null>(null);
  const asking = !!d && leftOpen(d, now, answered);
  const typing = naming || !!writing, notesOpen = page === 'job';
  const over = menu || ending || asking || marking || typing || notesOpen || !!tool;
  // Sideways, the menu and the choice of mark are over the panel only: the map stays in use.
  const mapOver = ending || asking || typing || !!tool || (notesOpen && !side) || (menu && !side) || (marking && !tab);
  useEffect(() => {
    if (!menu && !ending && !marking && !placing && !chosen && !water && !dropped && !typing && !notesOpen && !tool) return;
    const h = BackHandler.addEventListener('hardwareBackPress', () => {
      if (ending) setEnding(false); else if (tool) setTool(null); else if (writing) setWriting(null); else if (naming) setNaming(false); else if (menu) setMenu(false); else if (placing) setPlacing(null); else if (marking) { setMarking(false); setPlaceAt(null); } else if (notesOpen) setPage('drive'); else if (water) setWater(null); else if (dropped) setDropped(null); else setChosen(null);
      return true;
    });
    return () => h.remove();
  }, [menu, ending, marking, placing, chosen, water, dropped, naming, writing, typing, notesOpen, tool]);

  /** Saved first, shown after: a mark that isn't on the phone is never shown as saved. */
  const apply = async (c: Change | null, said: string, mark?: string): Promise<boolean> => {
    if (!c) return false;
    setChosen(null); setWater(null); setDone(null); setFailed(false);
    const ok = await onChange(c.after);
    if (ok) setDone({ said, before: c.before, mark });
    else setFailed(true);
    return ok;
  };
  /** The words typed stay on the screen until they are saved. */
  const saveNote = async (text: string) => {
    if (!d || !writing) return;
    const c = writing.on === 'mark' ? noteMark(d, writing.id, text) : writing.id ? editNote(d, writing.id, text) : addNote(d, text, Date.now());
    if (!c || await apply(c, c.said)) setWriting(null);
  };
  const dropNote = async () => {
    if (!d || writing?.on !== 'notes' || !writing.id) return;
    const c = deleteNote(d, writing.id);
    if (!c || await apply(c, c.said)) setWriting(null);
  };
  const undo = async () => {
    if (!done) return;
    const before = done.before;
    setDone(null);
    if (!(await onChange(before))) setFailed(true);
  };
  const seenFrom = (k: MarkKind, name?: string) => {
    if (k === 'other' && !name) { setNaming(true); return; }
    setMarking(false); setNaming(false);
    if (placeAt?.exact && d) {
      const t = Date.now(), c = addMark(d, k, placeAt.point, t, 'placed', name), called = markName({ kind: k, name });
      setPlaceAt(null);
      apply(c, ONE_ONLY.includes(k) && d.marks.some((m) => m.kind === k) ? `${called} moved, ${clock(t)}` : `${called}, ${clock(t)}`, c.after.marks.at(-1)!.id);
      return;
    }
    setPlacing({ kind: k, name, moving: null, why: placeAt?.why ?? fixProblem(here.fix, Date.now()), seen: Date.now(), start: placeAt?.point ?? truck ?? home });
    setPlaceAt(null);
  };
  const placed = (p: Point) => {
    if (!d || !placing) return;
    const { kind, name, moving, seen } = placing, called = markName({ kind, name });
    setPlacing(null);
    if (moving) { apply(moveMark(d, moving, p, seen), `${called} moved, ${clock(seen)}`); return; }
    const c = addMark(d, kind, p, seen, 'placed', name);
    apply(c, ONE_ONLY.includes(kind) && d.marks.some((m) => m.kind === kind) ? `${called} moved, seen ${clock(seen)}` : `${called}, seen ${clock(seen)}`, c.after.marks.at(-1)!.id);
  };

  const end = async () => {
    const r = await onEnd();
    if (r === 'done') return;
    setEndFailed(r === 'not-kept' ? "Not finished: couldn't keep it. Is the " + thing() + " full? Your marks are still here." : "Couldn't close the deployment's files. Try again.");
    setEnding(false);
  };

  // Only what is drawn on the map, as on a job (D46). Topo has no switch here (D36).
  const satellite = useSatelliteItem();
  const stack: StackItem[] = [
    { key: 'hazards', label: 'Road hazards', icon: 'hazards', on: hazards, onPress: () => onHazards(!hazards) },
    { key: 'limits', label: 'Height and load limits, fords', icon: 'limits', on: limits, onPress: () => onLimits(!limits) },
    warningsItem(warned, onWarned),
    { key: 'wind', label: 'Wind arrows', icon: 'wind', on: arrows, onPress: () => onArrows(!arrows) },
    ...satellite,
  ];

  if (!d) {
    return (
      <View style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={ui.page}>
          <Text style={ui.h1} accessibilityRole="header">Deployment</Text>
          <Warning stop>{UNREADABLE}</Warning>
          {endFailed && <Warning>{endFailed}</Warning>}
          <Pressable style={[ui.btn, s.big]} onPress={() => setEnding(true)} accessibilityRole="button"><Text style={ui.btnText}>Delete deployment</Text></Pressable>
          <Pressable style={ui.link} onPress={onSources} accessibilityRole="button"><Text style={ui.linkText}>Sources and about</Text></Pressable>
        </ScrollView>
        {ending && <Ask title="Delete this deployment?" body={`Its marks can't be loaded. It is deleted from this ${thing()}, and no copy is kept.`} yes="Delete" no="Keep it" onYes={end} onNo={() => setEnding(false)} />}
      </View>
    );
  }

  if (placing) {
    return (
      <PlaceMark kind={placing.kind} name={placing.name} replaces={placing.moving || !ONE_ONLY.includes(placing.kind) ? null : d.marks.find((m) => m.kind === placing.kind)?.at ?? null} moving={!!placing.moving} start={placing.start} you={here.you} marker={marker}
        others={d.marks.filter((m) => m.id !== placing.moving)} why={placing.why} seen={placing.seen} now={now}
        onSave={placed} onCancel={() => setPlacing(null)} />
    );
  }

  const startMark = () => { setDone(null); setFailed(false); if (tab) { setChosen(null); setWater(null); setMenu(false); } };
  const header = (
    <View style={s.top}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={ui.h2} accessibilityRole="header">Deployment</Text>
          <Text style={ui.small}>Started {when(d.started, now)} · on this {thing()} only</Text>
        </View>
        {danger.chip}
      </View>
      {danger.line}
    </View>
  );
  const markButton = (
    <Pressable style={[ui.btn, ui.main, s.big, !side && { flex: 3 }]} onPress={() => { startMark(); setMarking(true); }} accessibilityRole="button" accessibilityLabel="Mark" accessibilityHint="Mark a place at the truck or on the map">
      <Text style={[ui.btnText, ui.mainText, s.bigText]}>Mark</Text>
    </Pressable>
  );
  const findButton = (
    <Pressable style={[ui.btn, s.big, { flex: 2 }]} onPress={find} accessibilityRole="button" accessibilityHint="An address, coordinates or grid reference.">
      <Text style={ui.btnText}>Find a place</Text>
    </Pressable>
  );

  const savedStrip = done && (
    <View style={s.strip} accessibilityLiveRegion="polite" testID="saved-strip">
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <Text style={ui.body}><Text style={ui.name}>{done.said}</Text>{done.said.endsWith(' saved') ? '' : ' · saved'} on this {thing()}</Text>
        </View>
        {!done.mark && <Pressable style={[ui.btn, s.undo]} onPress={undo} accessibilityRole="button" accessibilityLabel={`Undo: ${done.said}`}><Text style={ui.btnText}>Undo</Text></Pressable>}
      </View>
      {done.mark && (
        <View style={s.row}>
          <Pressable style={[ui.btn, s.undo, { flex: 1 }]} onPress={() => write({ on: 'mark', id: done.mark! })} accessibilityRole="button"><Text style={ui.btnText}>Add a note</Text></Pressable>
          <Pressable style={[ui.btn, s.undo, { flex: 1 }]} onPress={undo} accessibilityRole="button" accessibilityLabel={`Undo: ${done.said}`}><Text style={ui.btnText}>Undo</Text></Pressable>
        </View>
      )}
    </View>
  );
  const notesName = d.notes.length ? `Notes (${d.notes.length})` : 'Notes';
  const notes = (
    <NotesPage notes={d.notes} marks={d.marks} brief={d.brief} now={now} onAdd={() => write({ on: 'notes', id: null })} onOpen={(n) => write({ on: 'notes', id: n.id })}
      onBrief={(k, text) => apply({ before: d, after: setBrief(d, k, text), said: `${BRIEF_LABEL[k]} saved` }, `${BRIEF_LABEL[k]} saved`)}
      onMark={(m) => { setDone(null); setWater(null); setChosen(m.id); setTogether([m.id]); setGoTo({ point: m.point }); setPage('drive'); }}
      onBack={tab ? () => setPage('drive') : undefined}>
      {failed && <Warning stop>{NOT_SAVED}</Warning>}
      {savedStrip}
    </NotesPage>
  );
  const notedMark = writing?.on === 'mark' ? d.marks.find((m) => m.id === writing.id) : null;
  const openNote = writing?.on === 'notes' ? d.notes.find((n) => n.id === writing.id) : null;

  // One tree for every layout, so turning a tablet moves the panel and leaves the map as it is.
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1, paddingLeft: side ? tab!.panel : 0 }} {...shutOff(notesOpen && !tab)} importantForAccessibility={(tab ? mapOver : over) ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={tab ? mapOver : over}>
        {!side && header}
        <DeploymentMap warned={warned} opensOn={opensOn} dropped={dropped}
          onTap={(p) => { if (!over) setDropped(dropped ? null : p); }} onHold={(p) => markThere(p, 'Where you held the map.')} home={home} you={here.you} staging={staging} hazards={hazards} limits={limits} truck={truckSet} marker={marker} wind={windNow} busy={wind.busy} arrows={arrows} onDirections={(p, name) => onDirections(p, name)}
          hotspots={hot} incidents={incidents.feed} warnings={warnings.feed} stack={stack} shown={tab ? !mapOver : !over} held={tab && marking ? placeAt?.point ?? null : null} goTo={goTo}
          marks={d.marks} chosen={chosen} quieted={d.quieted} onQuieted={(quieted) => { void onQuieted(quieted); }} onMark={(id, also = []) => { setDropped(null); setChosen(id); setTogether(id ? [id, ...also] : []); if (id) { setDone(null); setWater(null); } }} now={now}
          water={d.water} pickedWater={water} onWater={(w) => { setDropped(null); setWater(w); if (w) { setDone(null); setChosen(null); } }}>
        </DeploymentMap>
        <View style={tab ? [s.panel, side ? [s.panelSide, { width: tab.panel }] : { height: Math.round(winH * PANEL_UP) }] : s.bar} testID={tab ? 'panel' : undefined}
          importantForAccessibility={tab && (menu || marking) ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={!!tab && (menu || marking)}>
          {side && header}
          <Bar tab={!!tab} style={s.panelBody}>
          {note && !noteGone && (
            <Pressable onPress={() => setNoteGone(true)} accessibilityRole="button" accessibilityHint="Tap to close"><Warning>{note}</Warning></Pressable>
          )}
          {endFailed && <Warning>{endFailed}</Warning>}
          {failed && <Warning stop>{NOT_SAVED}</Warning>}
          {mark && (() => { const w = markWords(mark, truck, now, thing()); return (
            <View style={s.strip} accessibilityLiveRegion="polite" testID="mark-strip">
              <View style={s.row}>
                <View style={{ flex: 1 }}>
                  <Text style={ui.name}>{w.title}</Text>
                  {w.lines.map((l) => <Text key={l} style={ui.body}>{l}</Text>)}
                  {!!mark.note && <Text style={ui.name}>{mark.note}</Text>}
                </View>
                <Pressable style={s.close} onPress={() => setChosen(null)} accessibilityRole="button" accessibilityLabel="Close"><Text style={ui.btnText}>Close</Text></Pressable>
              </View>
              {beside.length > 0 && (
                <View style={{ gap: 8 }}>
                  <Text style={ui.small}>Also here</Text>
                  <ScrollView style={{ maxHeight: 170, flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
                  {beside.map((m) => (
                    <Pressable key={m.id} style={ui.btn} onPress={() => setChosen(m.id)} accessibilityRole="button" testID={`beside-${m.id}`}>
                      <Text style={ui.btnText}>{markName(m)} {clock(m.at)}</Text>
                    </Pressable>
                  ))}
                  </ScrollView>
                </View>
              )}
              <View style={s.row}>
                <Pressable style={[ui.btn, ui.main, s.grow]} onPress={() => { setChosen(null); onDirections(mark.point, markName(mark)); }} accessibilityRole="button" accessibilityLabel={`Directions to ${markName(mark)}`}><Text style={[ui.btnText, ui.mainText]}>Directions</Text></Pressable>
              </View>
              <View style={s.row}>
                <Pressable style={[ui.btn, s.grow, s.third]} onPress={() => { setChosen(null); write({ on: 'mark', id: mark.id }); }} accessibilityRole="button"><Text style={ui.btnText}>{mark.note ? 'Edit note' : 'Add a note'}</Text></Pressable>
                <Pressable style={[ui.btn, s.grow, s.third]} onPress={() => { setChosen(null); setPlacing({ kind: mark.kind, name: mark.name, moving: mark.id, why: null, seen: Date.now(), start: mark.point }); }} accessibilityRole="button"><Text style={ui.btnText}>Move</Text></Pressable>
                <Pressable style={[ui.btn, s.grow, s.third]} onPress={() => apply(removeMark(d, mark.id, Date.now()), `${markName(mark)} removed`)} accessibilityRole="button"><Text style={ui.btnText}>Remove</Text></Pressable>
              </View>
            </View>
          ); })()}
          {water && !mark && (() => {
            const note = waterNote(d.water, water), hydrant = water.kind === 'hydrant';
            const title = hydrant ? 'Hydrant' : `Unverified ${kindLabel[water.kind].toLowerCase()}`;
            const away = awayFromTruck(truck, { lat: water.lat, lon: water.lon });
            const said = (st: WaterState) => (st === 'has-water' ? `${title}: has water, ${clock(Date.now())}` : `${title} marked ${WATER_LABEL[st].toLowerCase()}, ${clock(Date.now())}`);
            const set = (st: WaterState) => apply(markWater(d, { id: water.id, kind: water.kind, point: { lat: water.lat, lon: water.lon } }, st, Date.now()), said(st));
            return (
              <View style={s.strip} accessibilityLiveRegion="polite" testID="water-strip">
                <View style={s.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={ui.name}>{title}</Text>
                    {away && <Text style={ui.body}>{away}, in a straight line.</Text>}
                    {hydrant ? <Text style={ui.small}>{`${verifiedText(water.verified) ?? 'Listed by the water corporation'}. Vicmap Hydro.`}</Text> : <>
                      <Text style={ui.body} selectable>{aboutWater(water, waterSrc).what}</Text>
                      <Text style={ui.small} selectable>{aboutWater(water, waterSrc).source}</Text>
                    </>}
                    {note && <Text style={ui.name}>{note.state === 'has-water' ? `You found water in it, ${when(note.at, now)}.` : `You marked it ${WATER_LABEL[note.state].toLowerCase()}, ${when(note.at, now)}.`}</Text>}
                    {note?.state === 'has-water' && <Text style={ui.small}>{checkWords(note.at, now)}</Text>}
                  </View>
                  <Pressable style={s.close} onPress={() => setWater(null)} accessibilityRole="button" accessibilityLabel="Close"><Text style={ui.btnText}>Close</Text></Pressable>
                </View>
                <Pressable style={[ui.btn, ui.main, s.grow]} onPress={() => { setWater(null); onDirections({ lat: water.lat, lon: water.lon }, title); }} accessibilityRole="button" accessibilityLabel={`Directions to the ${title.toLowerCase()}`}>
                  <Text style={[ui.btnText, ui.mainText]}>Directions</Text>
                </Pressable>
                <View style={s.row}>
                  {note ? (
                    <>
                      {note.state === 'has-water' && <Pressable style={[ui.btn, s.grow]} onPress={() => set('has-water')} accessibilityRole="button" accessibilityLabel={`Checked again: the ${title.toLowerCase()} has water`}><Text style={ui.btnText}>Checked again</Text></Pressable>}
                      <Pressable style={[ui.btn, s.grow]} onPress={() => apply(clearWater(d, water, Date.now()), `${title}: your note taken off`)} accessibilityRole="button"><Text style={ui.btnText}>Take the note off</Text></Pressable>
                    </>
                  ) : (
                    <>
                      {!hydrant && <Pressable style={[ui.btn, s.grow]} onPress={() => set('has-water')} accessibilityRole="button" accessibilityLabel={`Mark the ${title.toLowerCase()}: has water`}><Text style={ui.btnText}>Has water</Text></Pressable>}
                      <Pressable style={[ui.btn, s.grow]} onPress={() => set('empty')} accessibilityRole="button" accessibilityLabel={`Mark the ${title.toLowerCase()} empty`}><Text style={ui.btnText}>Empty</Text></Pressable>
                      <Pressable style={[ui.btn, s.grow]} onPress={() => set('cant-use')} accessibilityRole="button" accessibilityLabel={`Mark the ${title.toLowerCase()} can't use`}><Text style={ui.btnText}>Can't use</Text></Pressable>
                    </>
                  )}
                </View>
              </View>
            );
          })()}
          {dropped && !mark && !water && (
            <SpotStrip at={dropped} from={truck ?? staging} fromName={truck ? 'the truck' : 'Staging'} warnings={warnings.feed} now={now} onClose={() => setDropped(null)}
              onDirections={() => { setDropped(null); onDirections(dropped, SPOT_NAME); }} onMark={() => markThere(dropped, 'The spot you tapped.')} />
          )}
          {!mark && !water && !notesOpen && savedStrip}
          {here.access && here.access !== 'yes' && (
            <View style={s.row}>
              <Text style={[ui.name, { flex: 1 }]}>{here.access === 'settings' ? `Sizeup needs your exact location to show the truck. Allow it in the ${thing()}'s settings.` : 'Sizeup needs your location to show the truck.'}</Text>
              {here.access === 'no' && <Pressable style={ui.btn} onPress={here.allow} accessibilityRole="button" accessibilityLabel="Allow location"><Text style={ui.btnText}>Allow</Text></Pressable>}
            </View>
          )}
          {side && !mark && !water && !dropped && markButton}
          {tab && !mark && !water && !dropped && <Pressable style={ui.btn} onPress={() => { setMenu(false); setPage('job'); }} accessibilityRole="button"><Text style={ui.btnText}>{notesName}</Text></Pressable>}
          {tab && !mark && !water && !dropped && <MarksList marks={d.marks} from={truck} now={now} tab={tab} onPick={(m) => { setDone(null); setWater(null); setChosen(m.id); setTogether([m.id]); setGoTo({ point: m.point }); }} />}
          </Bar>
          {tab && (
            <View style={s.foot}>
              {!side && markButton}
              {findButton}
              <MenuButton onPress={() => setMenu(!menu)} style={{ minHeight: 72 }} />
            </View>
          )}
          {!tab && !mark && !water && !dropped && (
            <View style={s.row}>
              {markButton}
              {findButton}
            </View>
          )}
        </View>
      </View>
      {/* Notes slides in over the map, which stays where it is (N30). On a tablet it covers the panel, or all of it upright. */}
      {!tab && slide.job && (
        <View style={s.notes}>
          <Slid slide={slide} which="job" importantForAccessibility={notesOpen && !menu && !typing ? 'auto' : 'no-hide-descendants'} accessibilityElementsHidden={!notesOpen || menu || typing}>{notes}</Slid>
        </View>
      )}
      {tab && notesOpen && <View style={side ? [s.panelSide, { width: tab.panel }] : StyleSheet.absoluteFill}>{notes}</View>}
      <View importantForAccessibility={ending || asking || typing ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={ending || asking || typing}>
        {!tab && <PageStrip page={page} onPage={(p) => { setMenu(false); if (p === 'job') { setChosen(null); setWater(null); } setPage(p); }} slide={slide} other={notesName} menu={menu} onMenu={() => setMenu(!menu)} />}
      </View>

      {menu && (
        <View style={[s.over, tab && { bottom: 0 }, side && { width: tab!.panel }]}>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={ui.page}>
            <Text style={ui.h1} accessibilityRole="header">Menu</Text>
            <Text style={ui.name}>{SHORT}</Text>
            {/* Option A during a deployment (F43): a new job over it, or finish it, first. */}
            <Text style={ui.small}>Deployment started {when(d.started, now)}{hasAny(d) ? `, ${countOf(d)}` : ''}. On this {thing()} only.</Text>
            <View style={s.starts}>
            <Pressable style={[ui.btn, ui.main, s.start]} onPress={() => { setMenu(false); find(); }} accessibilityRole="button" accessibilityLabel="New job" accessibilityHint="Find a place over the deployment, which keeps going" testID="menu-new-job">
              <Text style={[ui.btnText, ui.mainText]}>New job</Text>
            </Pressable>
            <Pressable style={[ui.btn, s.start]} onPress={() => { setMenu(false); setEnding(true); }} accessibilityRole="button" accessibilityLabel="Finish deployment" accessibilityHint="Asks first, then moves it to Past deployments">
              <Text style={ui.btnText}>Finish deployment</Text>
            </Pressable>
            </View>
            {([
              ['Fill', 'Your fill points, then hydrants, then unverified water', () => setTool('fill'), 'water'],
              ['Last spot', 'Directions back to your Working mark', () => setTool('last'), 'pin'],
              ...(onMaps ? [['Offline maps', `Districts on this ${thing()}`, onMaps, 'down'] as const] : []),
              ['Settings', 'Your area, station, truck, wind arrows, look', onSettings, 'gear'],
              ['Sources and about', 'How it works, sources, privacy', onSources, 'info'],
            ] as const).map(([name, under, go, icon]) => (
              <Pressable key={name} style={[s.menuRow, s.iconRow]} onPress={() => { setMenu(false); go(); }} accessibilityRole="button" accessibilityLabel={name} accessibilityHint={under}>
                <RowIcon name={icon} size={28} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={ui.name}>{name}</Text>
                  <Text style={ui.small}>{under}</Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
          {tab && <RoundButton icon="close" label="Close" onPress={() => setMenu(false)} style={s.closeMenu} testID="deployment-menu-close" />}
        </View>
      )}
      {tool && (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: palettes[mode].page }]}>
          {tool === 'fill' && <FillScreen marks={d.marks} from={truck ?? staging} now={now} onDirections={(p, name) => { setTool(null); onDirections(p, name); }} onBack={() => setTool(null)} />}
          {tool === 'last' && <LastSpotScreen marks={d.marks} from={truck ?? staging} now={now} onDirections={(p, name) => { setTool(null); onDirections(p, name); }} onBack={() => setTool(null)} />}
        </View>
      )}
      {ending && (
        <Ask title="Finish this deployment?"
          body={isEmpty(d) ? 'Nothing was marked or noted, so nothing is kept.' : `It moves to Past deployments${hasAny(d) ? `, with your ${countOf(d)}` : ''}. It stays on this ${thing()} until you delete it.`}
          yes="Finish" no="Keep going" onYes={end} onNo={() => setEnding(false)} />
      )}
      {asking && !ending && (
        <Ask title="Still on this deployment?" body={`Nothing has been marked or noted since ${when(lastActivity(d), now)}.`}
          yes="Finish it" no="Keep it" onYes={() => { setAnswered(now); setEnding(true); }} onNo={() => setAnswered(now)} />
      )}
      {/* Over the map, not instead of it, so the map is still drawn when the crew comes back (V2). */}
      {marking && (
        <View style={[{ backgroundColor: palettes[mode].page }, !tab ? StyleSheet.absoluteFill : side ? [s.panelSide, { width: tab.panel, paddingTop: 8 }] : [s.markUp, { height: Math.round(winH * PANEL_UP) }]]} testID="mark-over">
          <MarkScreen columns={tab && !side ? 4 : 2} now={now} onPick={seenFrom} onCancel={() => { setMarking(false); setPlaceAt(null); }}
            line={placeAt?.exact ? `${placeAt.why} Say what it is and it is saved there.` : placeAt ? 'In the grid square. Say what it is, then place it on the map.' : 'Say what it is, then place it on the map. It starts at the truck.'} />
        </View>
      )}
      {typing && (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: palettes[mode].page }]} accessibilityViewIsModal>
          {naming ? (
            <WriteScreen title="What is it?" under="Tap one, or type a short name" max={NAME_LEN} lines={1} label="Name" placeholder={`Up to ${NAME_LEN} letters`} picks={namesToOffer(d.marks)}
              hint="Don't use it to mark a place as safe." save={placeAt?.exact ? 'Save' : 'Next'} onSave={(t) => seenFrom('other', t.trim())} onCancel={() => setNaming(false)} />
          ) : notedMark ? (
            <WriteScreen title={`Note on ${markName(notedMark)}`} under={`Marked ${when(notedMark.at, now)}`} start={notedMark.note} max={MARK_NOTE_LEN} lines={3} label="Note" placeholder={`Up to ${MARK_NOTE_LEN} letters`}
              hint={LEAVE_OUT} empty={!!notedMark.note} failed={failed} onSave={saveNote} onCancel={() => { setFailed(false); setWriting(null); }} />
          ) : (
            <WriteScreen title={openNote ? 'Edit note' : 'Add a note'} under={openNote ? `Written ${when(openNote.at, now)}` : 'For this deployment'} start={openNote?.text} max={NOTE_LEN} lines={4} label="Note" placeholder="Channel, fuel, crew change"
              hint={LEAVE_OUT} failed={failed} onSave={saveNote} onCancel={() => { setFailed(false); setWriting(null); }} onDelete={openNote ? dropNote : undefined} />
          )}
        </View>
      )}
    </View>
  );
}

/** What the bar holds: as it is on a phone, scrolling in a tablet's panel. */
function Bar({ tab, style, children }: { tab: boolean; style: object; children: ReactNode }) {
  return tab ? <ScrollView style={{ flex: 1 }} contentContainerStyle={style}>{children}</ScrollView> : <>{children}</>;
}

const sheet = themed((c) => StyleSheet.create({
  top: { paddingHorizontal: 16, paddingBottom: 8, gap: 2 },
  bar: { backgroundColor: c.page, borderTopWidth: 1, borderTopColor: c.rule, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, gap: 10 },
  // No taller than the panel it is in: what doesn't fit scrolls, and Find a place and Menu stay put.
  panel: { backgroundColor: c.page, borderTopWidth: 1, borderTopColor: c.rule },
  panelSide: { position: 'absolute', left: 0, top: 0, bottom: 0, borderTopWidth: 0, borderRightWidth: 1, borderRightColor: c.rule },
  markUp: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopWidth: 1, borderTopColor: c.rule, paddingTop: 8 },
  panelBody: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12, gap: 10 },
  foot: { flexDirection: 'row', gap: 8, borderTopWidth: 1, borderTopColor: c.rule, paddingHorizontal: 16, paddingVertical: 12 },
  closeMenu: { position: 'absolute', left: 12, bottom: 12 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  big: { minHeight: 72 },
  bigText: { fontSize: 24, fontFamily: font.bold },
  // The strip stays below the menu, to close it from (D46).
  over: { position: 'absolute', left: 0, right: 0, top: 0, bottom: STRIP_H, backgroundColor: c.page },
  iconRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: 14 },
  menuRow: { minHeight: 60, justifyContent: 'center', borderTopWidth: 1, borderTopColor: c.rule, paddingVertical: 8, gap: 2 },
  start: { minHeight: 52, paddingVertical: 8 },
  starts: { gap: 10 },
  strip: { gap: 10 },
  grow: { flex: 1, minHeight: 60, justifyContent: 'center' },
  close: { minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center' },
  notes: { position: 'absolute', left: 0, right: 0, top: 0, bottom: STRIP_H, overflow: 'hidden' },
  third: { paddingHorizontal: 6 },
  undo: { minHeight: 56, minWidth: 96, justifyContent: 'center' },
}));
