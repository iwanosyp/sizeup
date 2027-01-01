// Past deployments (N24, D51, D53, docs/mockups/n24.html): the list, and one opened as two pages
// swapped on the strip, Map and Timeline. A tap on a timeline line goes to its spot on the map; a
// tap on a mark goes to its line in the timeline. Reads only its own files: nothing here
// reaches a job or an open deployment, except Carry on, which opens it again.
import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, BackHandler, Keyboard, PanResponder, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ask } from './Ask.tsx';
import type { Deployment } from './deployment.ts';
import { pasts } from './deploymentDisk.ts';
import { NOT_SAVED } from './deploymentStore.ts';
import { CheckGlyph, CrossGlyph } from './MarkedWater.tsx';
import { FLAME_OLD, isFlame, MarkGlyph, NoteGlyph } from './MarkTag.tsx';
import { PageStrip, Slid, STRIP_H, useSlide } from './PageStrip.tsx';
import type { Page } from './Pages.tsx';
import { canCarryOn, CARRY_ON_MS, countOf, deleteLine, type Line, lineWords, NAME_MAX, nameOf, type Past, spanOf, timeline } from './pastDeployment.ts';
import { PastMap } from './PastMap.tsx';
import type { Kept } from './pastStore.ts';
import { themed } from './theme.ts';
import { thing } from './tablet.ts';
import { clock, dated, dayOf } from './time.ts';
import { Back, PageTop, useLook, Warning } from './ui.tsx';

const NOT_DELETED = "Couldn't delete it. Try again.";
const ACTION_W = 92;
const ACTIONS_W = ACTION_W * 2;

/** B18: swipe a past deployment row left to reveal Rename and Delete side by side. */
function PastRow({ started, past: p, now, open, onSwipe, onPress, onRename, onDelete }: {
  started: number; past: Past | null; now: number; open: boolean;
  onSwipe: (open: boolean) => void; onPress: () => void; onRename: () => void; onDelete: () => void;
}) {
  const { mode, ui } = useLook();
  const s = sheet(mode);
  const x = useRef(new Animated.Value(0)).current;
  const isOpen = useRef(open);
  const onSwipeRef = useRef(onSwipe);
  onSwipeRef.current = onSwipe;
  useEffect(() => {
    isOpen.current = open;
    Animated.spring(x, { toValue: open ? -ACTIONS_W : 0, useNativeDriver: true, bounciness: 0 }).start();
  }, [open, x]);
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_e, g) => Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
    onPanResponderMove: (_e, g) => {
      const base = isOpen.current ? -ACTIONS_W : 0;
      x.setValue(Math.max(-ACTIONS_W, Math.min(0, base + g.dx)));
    },
    onPanResponderRelease: (_e, g) => {
      const base = isOpen.current ? -ACTIONS_W : 0;
      const next = base + g.dx < -ACTIONS_W / 3 || g.vx < -0.4;
      Animated.spring(x, { toValue: next ? -ACTIONS_W : 0, useNativeDriver: true, bounciness: 0 }).start();
      onSwipeRef.current(next);
    },
    onPanResponderTerminate: () => {
      Animated.spring(x, { toValue: isOpen.current ? -ACTIONS_W : 0, useNativeDriver: true, bounciness: 0 }).start();
    },
  }), [x]);
  const title = p ? nameOf(p) : "Can't be read";
  if (!p) {
    return (
      <Pressable style={s.item} onPress={onPress} accessibilityRole="button" testID={`past-${started}`}>
        <Text style={ui.name}>{title}</Text>
        <Text style={ui.small}>{`Started ${dated(started, now)}`}</Text>
        <Text style={ui.small}>Tap to delete it</Text>
      </Pressable>
    );
  }
  return (
    <View style={s.swipeWrap}>
      <View style={s.swipeActions} importantForAccessibility={open ? 'auto' : 'no-hide-descendants'} accessibilityElementsHidden={!open}>
        <Pressable style={[s.swipeBtn, s.swipeRename]} onPress={onRename} accessibilityRole="button" accessibilityLabel={`Rename ${title}`} testID={`past-rename-${started}`}>
          <Text style={ui.btnText}>Rename</Text>
        </Pressable>
        <Pressable style={[s.swipeBtn, s.swipeDelete]} onPress={onDelete} accessibilityRole="button" accessibilityLabel={`Delete ${title}`} testID={`past-delete-${started}`}>
          <Text style={ui.stopText}>Delete</Text>
        </Pressable>
      </View>
      <Animated.View {...pan.panHandlers} style={[s.swipeFront, { transform: [{ translateX: x }] }]}>
        <Pressable style={s.swipeItem} onPress={() => (open ? onSwipe(false) : onPress())} accessibilityRole="button" testID={`past-${started}`}
          accessibilityActions={[{ name: 'rename', label: 'Rename' }, { name: 'delete', label: 'Delete' }]}
          onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'rename') onRename(); if (e.nativeEvent.actionName === 'delete') onDelete(); }}>
          <Text style={ui.name}>{title}</Text>
          <Text style={ui.small}>{spanOf(p, now)}</Text>
          <Text style={ui.small}>{countOf(p.deployment)}</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

export function PastScreen({ now, onBack, onCarryOn }: { now: number; onBack: () => void; onCarryOn: (d: Deployment) => void }) {
  const { mode, ui } = useLook();
  const s = sheet(mode);
  const [list, setList] = useState<Kept[] | null>(null);
  const [opened, setOpened] = useState<number | null>(null);
  const [swiped, setSwiped] = useState<number | null>(null);
  const [renaming, setRenaming] = useState<{ past: Past; text: string } | null>(null);
  const [deleting, setDeleting] = useState<Past | null>(null);
  const [broken, setBroken] = useState<number | null>(null); // one that can't be read: asked about deleting
  const [problem, setProblem] = useState<string | null>(null);
  const load = useCallback(() => pasts.list().then(setList, () => { setList([]); setProblem("Couldn't read past deployments."); }), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (broken === null && !deleting && !renaming) return;
    const h = BackHandler.addEventListener('hardwareBackPress', () => {
      if (broken !== null) setBroken(null);
      else if (deleting) setDeleting(null);
      else if (renaming) setRenaming(null);
      return true;
    });
    return () => h.remove();
  }, [broken, deleting, renaming]);
  const one = list?.find((k) => k.started === opened)?.past;

  const remove = async (started: number) => {
    setBroken(null); setDeleting(null); setSwiped(null);
    const ok = await pasts.remove(started);
    setProblem(ok ? null : NOT_DELETED);
    if (ok) setOpened(null);
    await load();
    return ok;
  };
  const saveRename = async () => {
    if (!renaming) return;
    const next = { ...renaming.past, name: renaming.text.trim().slice(0, NAME_MAX) || null };
    if (!(await pasts.save(next))) { setProblem(NOT_SAVED); return; }
    setList((l) => l && l.map((k) => (k.started === next.deployment.started ? { ...k, past: next } : k)));
    setProblem(null); setRenaming(null); setSwiped(null);
  };
  if (renaming) {
    return (
      <ScrollView style={{ flex: 1 }} contentContainerStyle={[ui.page, { gap: 12 }]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <Text style={ui.h1} accessibilityRole="header">Rename</Text>
        {problem && <Warning>{problem}</Warning>}
        <TextInput style={ui.input} value={renaming.text} onChangeText={(text) => setRenaming({ ...renaming, text })} maxLength={NAME_MAX} autoFocus autoCorrect={false} autoComplete="off" importantForAutofill="no"
          accessibilityLabel="Name" returnKeyType="done" onSubmitEditing={saveRename} />
        <View style={s.row}>
          <Pressable style={[ui.btn, s.grow]} onPress={() => setRenaming(null)} accessibilityRole="button"><Text style={ui.btnText}>Cancel</Text></Pressable>
          <Pressable style={[ui.btn, ui.main, s.grow]} onPress={saveRename} accessibilityRole="button"><Text style={[ui.btnText, ui.mainText]}>Save</Text></Pressable>
        </View>
      </ScrollView>
    );
  }
  if (one) {
    return <PastOne key={one.deployment.started} past={one} now={now} onBack={() => setOpened(null)} onDelete={() => remove(one.deployment.started)}
      onChange={async (p) => { const ok = await pasts.save(p); if (ok) setList((l) => l && l.map((k) => (k.started === p.deployment.started ? { ...k, past: p } : k))); return ok; }}
      onCarryOn={async () => { const d = await pasts.carryOn(one.deployment.started); if (d) onCarryOn(d); return !!d; }} />;
  }
  return (
    <View style={{ flex: 1 }}>
      <View style={s.top}>
        <PageTop title="Past deployments" onBack={onBack} />
        {!!list?.length && <Text style={ui.small} selectable>On this {thing()} only, until you delete them. Swipe left to rename or delete.</Text>}
        {problem && <Warning>{problem}</Warning>}
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={s.list}>
        {list?.length === 0 && !problem && <Text style={ui.body} selectable>None yet. When you finish a deployment, its map and timeline are kept here, on this {thing()} only.</Text>}
        {list?.map(({ started, past: p }) => (
          <PastRow key={started} started={started} past={p} now={now} open={swiped === started}
            onSwipe={(o) => setSwiped(o ? started : swiped === started ? null : swiped)}
            onPress={() => { setProblem(null); setSwiped(null); if (p) setOpened(started); else setBroken(started); }}
            onRename={() => { if (p) { setProblem(null); setSwiped(null); setRenaming({ past: p, text: nameOf(p) }); } }}
            onDelete={() => { if (p) { setProblem(null); setSwiped(null); setDeleting(p); } }} />
        ))}
      </ScrollView>
      {broken !== null && (
        <Ask title="Delete this deployment?" body={`It can't be read. Its file is deleted from this ${thing()}.`} yes="Delete" no="Keep it" onYes={() => remove(broken)} onNo={() => setBroken(null)} />
      )}
      {deleting && (
        <Ask title={`Delete ${nameOf(deleting)}?`} body={`Its map and timeline are deleted from this ${thing()}. This can't be undone.`} yes="Delete" no="Keep it" onYes={() => remove(deleting.deployment.started)} onNo={() => setDeleting(null)} />
      )}
    </View>
  );
}

type OneProps = {
  past: Past;
  now: number;
  onBack: () => void;
  /** Each false if it couldn't be done: then nothing on the screen changes. */
  onChange: (p: Past) => Promise<boolean>;
  onDelete: () => Promise<boolean>;
  onCarryOn: () => Promise<boolean>;
};

function PastOne({ past, now, onBack, onChange, onDelete, onCarryOn }: OneProps) {
  const { mode, c, ui } = useLook();
  const s = sheet(mode);
  const d = past.deployment;
  const lines = useMemo(() => timeline(d), [d]);
  const [page, setPage] = useState<Page>('drive'); // the map, or 'job' for the timeline
  const slide = useSlide(page);
  const [key, setKey] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);
  const [asking, setAsking] = useState<'all' | 'line' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const line = lines.find((l) => l.key === key) ?? null;
  const going = line && deleteLine(d, line.key);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const showLine = (y: number) => scroll.current?.scrollTo({ y: Math.max(0, y - 100), animated: false });
  const ys = useRef<Record<string, number>>({});
  useEffect(() => { if (page === 'job' && key && ys.current[key] !== undefined) showLine(ys.current[key]); }, [page, key]);

  const back = useRef(() => {});
  back.current = () => {
    if (asking) setAsking(null); else if (naming !== null) setNaming(null); else if (menu) setMenu(false);
    else if (page === 'job') setPage('drive'); else if (key) setKey(null); else onBack();
  };
  useEffect(() => {
    const h = BackHandler.addEventListener('hardwareBackPress', () => { back.current(); return true; });
    return () => h.remove();
  }, []);

  const rename = async () => {
    const name = (naming ?? '').trim().slice(0, NAME_MAX);
    if (name && name !== past.name && !(await onChange({ ...past, name }))) { setProblem(NOT_SAVED); return; }
    setProblem(null); setNaming(null); setMenu(false);
  };
  const dropLine = async () => {
    setAsking(null);
    if (!going) return;
    if (await onChange({ ...past, deployment: going.after })) { ys.current = {}; setKey(null); setProblem(null); } else setProblem(NOT_DELETED);
  };
  const all = async () => { setAsking(null); if (!(await onDelete())) setProblem(NOT_DELETED); };
  const carryOn = async () => { if (!(await onCarryOn())) { setMenu(false); setProblem("Couldn't open it again. Is the phone full?"); } };
  const toPage = (p: Page) => { setMenu(false); setNaming(null); setPage(p); };

  if (naming !== null) {
    return (
      <ScrollView style={{ flex: 1 }} contentContainerStyle={[ui.page, { gap: 12 }]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <Text style={ui.h1} accessibilityRole="header">Rename</Text>
        {problem && <Warning>{problem}</Warning>}
        <TextInput style={ui.input} value={naming} onChangeText={setNaming} maxLength={NAME_MAX} autoFocus autoCorrect={false} autoComplete="off" importantForAutofill="no"
          accessibilityLabel="Name" returnKeyType="done" onSubmitEditing={rename} />
        <View style={s.row}>
          <Pressable style={[ui.btn, s.grow]} onPress={() => setNaming(null)} accessibilityRole="button"><Text style={ui.btnText}>Cancel</Text></Pressable>
          <Pressable style={[ui.btn, ui.main, s.grow]} onPress={rename} accessibilityRole="button"><Text style={[ui.btnText, ui.mainText]}>Save</Text></Pressable>
        </View>
      </ScrollView>
    );
  }
  const covered = menu || !!asking;
  const glyph = (l: Line, on: boolean) => (l.kind === 'note' ? <NoteGlyph color={on ? c.page : c.ink} /> : l.kind === 'water' ? (l.water!.state === 'has-water' ? <CheckGlyph size={22} /> : <CrossGlyph dashed={l.water!.kind !== 'hydrant'} size={22} />) : <MarkGlyph kind={l.kind} color={on ? c.page : isFlame(l.kind) ? FLAME_OLD : c.ink} line={on ? c.page : c.ink} />);
  let day = '';

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }} importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={covered}>
        <View style={s.top}>
          <Back onPress={onBack} />
          <Text style={ui.h2} accessibilityRole="header" numberOfLines={2}>{nameOf(past)}</Text>
          <Warning>Finished {dayOf(past.finished, now)}. Not current</Warning>
          {problem && <Warning stop>{problem}</Warning>}
        </View>
        <View style={{ flex: 1, overflow: 'hidden' }}>
          <Slid slide={slide} which="drive" importantForAccessibility={page === 'drive' ? 'auto' : 'no-hide-descendants'} accessibilityElementsHidden={page !== 'drive'}>
            <PastMap d={d} lines={lines} picked={line} now={now} onAway={() => setKey(null)} onPick={(k) => { setKey(k); setPage('job'); }} />
            {line && !line.note && (
              <View style={s.strip} accessibilityLiveRegion="polite" testID="past-strip">
                <Text style={ui.name} selectable>{line.words}</Text>
                {lineWords(line, now).map((t) => <Text key={t} style={ui.body}>{t}</Text>)}
                <View style={s.row}>
                  <Pressable style={[ui.btn, s.grow]} onPress={() => setKey(null)} accessibilityRole="button"><Text style={ui.btnText}>Close</Text></Pressable>
                  <Pressable style={[ui.btn, s.grow]} onPress={() => setAsking('line')} accessibilityRole="button" accessibilityLabel={`Delete ${line.words}`}><Text style={ui.btnText}>Delete</Text></Pressable>
                </View>
              </View>
            )}
          </Slid>
          {slide.job && (
            <Slid slide={slide} which="job" testID="past-timeline" importantForAccessibility={page === 'job' ? 'auto' : 'no-hide-descendants'} accessibilityElementsHidden={page !== 'job'}>
              <ScrollView ref={scroll} style={{ flex: 1, backgroundColor: c.page }} contentContainerStyle={s.list}>
                {[{ at: d.started, words: 'Started' }, ...lines, { at: past.finished, words: 'Finished' }].map((l) => {
                  const today = dayOf(l.at, now), head = today !== day;
                  day = today;
                  const real = 'key' in l ? l : null, on = !!real && real.key === key;
                  return (
                    <View key={real?.key ?? l.words} onLayout={real ? (e) => { ys.current[real.key] = e.nativeEvent.layout.y; if (on) showLine(e.nativeEvent.layout.y); } : undefined}>
                      {head && <Text style={[ui.h2, s.day]} accessibilityRole="header">{today}</Text>}
                      {real ? (
                        <Pressable style={[s.line, on && ui.on]} onPress={() => { if (real.note) { setKey(on ? null : real.key); return; } setKey(real.key); setPage('drive'); }} accessibilityRole="button" accessibilityState={{ selected: on }}
                          accessibilityLabel={[clock(l.at), l.words, !real.off && real.mark?.note].filter(Boolean).join(', ')} accessibilityHint={real.note ? 'Choose it, to delete it' : 'Shows where on the map'} testID={`line-${real.key}`}>
                          <Text style={[ui.body, s.time, on && ui.onText]}>{clock(l.at)}</Text>
                          <View style={s.icon}>{glyph(real, on)}</View>
                          <View style={s.grow}>
                            <Text style={[ui.body, on && ui.onText]}>{l.words}</Text>
                            {!!real.mark?.note && !real.off && <Text style={[ui.small, on && ui.onText]}>{real.mark.note}</Text>}
                          </View>
                        </Pressable>
                      ) : (
                        <View style={s.line}><Text style={[ui.detail, s.time]} selectable>{clock(l.at)}</Text><View style={s.icon} /><Text style={ui.detail} selectable>{l.words}</Text></View>
                      )}
                    </View>
                  );
                })}
              </ScrollView>
              {line?.note && (
                <View style={s.strip} testID="past-note-strip">
                  <View style={s.row}>
                    <Pressable style={[ui.btn, s.grow]} onPress={() => setKey(null)} accessibilityRole="button"><Text style={ui.btnText}>Close</Text></Pressable>
                    <Pressable style={[ui.btn, s.grow]} onPress={() => setAsking('line')} accessibilityRole="button"><Text style={ui.btnText}>Delete note</Text></Pressable>
                  </View>
                </View>
              )}
            </Slid>
          )}
        </View>
      </View>
      <PageStrip page={page} onPage={toPage} slide={slide} other="Timeline" menu={menu} onMenu={() => { Keyboard.dismiss(); setMenu(!menu); }} />
      {menu && (
        <View style={s.over}>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={ui.page}>
            <Text style={ui.h1} accessibilityRole="header">{nameOf(past)}</Text>
            <Text style={ui.small} selectable>{spanOf(past, now)}</Text>
            {([
              ...(canCarryOn(past, now) ? [['Carry on this deployment', `Finished by mistake? Until ${dated(past.finished + CARRY_ON_MS, now)}`, carryOn] as const] : []),
              ['Rename', `The name stays on this ${thing()}`, () => { setProblem(null); setNaming(nameOf(past)); }],
              ['Delete', 'Asks first', () => { setMenu(false); setAsking('all'); }],
            ] as const).map(([name, under, go]) => (
              <Pressable key={name} style={s.item} onPress={go} accessibilityRole="button" accessibilityLabel={name} accessibilityHint={under}>
                <Text style={ui.name}>{name}</Text>
                <Text style={ui.small}>{under}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
      {asking === 'all' && <Ask title={`Delete ${nameOf(past)}?`} body={`Its map and timeline are deleted from this ${thing()}. This can't be undone.`} yes="Delete" no="Keep it" onYes={all} onNo={() => setAsking(null)} />}
      {asking === 'line' && going && (
        <Ask title={line?.note ? 'Delete this note?' : going.lines.length > 1 ? 'Delete both lines?' : 'Delete this line?'}
          body={line?.note ? "It goes from the timeline. This can't be undone." : `${going.lines.map((l) => `"${clock(l.at)} ${l.words}"`).join(' and ')} ${going.lines.length > 1 ? 'go' : 'goes'} from the timeline${line?.still ? ' and the map' : ''}. This can't be undone.`}
          yes="Delete" no="Keep it" onYes={dropLine} onNo={() => setAsking(null)} />
      )}
    </View>
  );
}

const sheet = themed((c) => StyleSheet.create({
  top: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8, gap: 6, maxWidth: 640, width: '100%', alignSelf: 'center' },
  list: { paddingHorizontal: 16, paddingBottom: 24, maxWidth: 640, width: '100%', alignSelf: 'center' },
  item: { minHeight: 64, justifyContent: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.rule },
  swipeWrap: { overflow: 'hidden', borderBottomWidth: 1, borderBottomColor: c.rule },
  swipeActions: { position: 'absolute', right: 0, top: 0, bottom: 0, flexDirection: 'row' },
  swipeBtn: { width: ACTION_W, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  swipeRename: { backgroundColor: c.rule },
  swipeDelete: { backgroundColor: c.magenta },
  swipeFront: { backgroundColor: c.page },
  swipeItem: { minHeight: 64, justifyContent: 'center', paddingVertical: 10 },
  row: { flexDirection: 'row', gap: 8, marginTop: 6 },
  grow: { flex: 1 },
  strip: { backgroundColor: c.page, borderTopWidth: 1, borderTopColor: c.rule, paddingHorizontal: 16, paddingVertical: 12, gap: 4 },
  day: { paddingTop: 12, paddingBottom: 4 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingVertical: 6, paddingHorizontal: 8, marginHorizontal: -8, borderBottomWidth: 1, borderBottomColor: c.rule },
  time: { width: 50 },
  icon: { width: 24, alignItems: 'center' },
  over: { position: 'absolute', left: 0, right: 0, top: 0, bottom: STRIP_H, backgroundColor: c.page },
}));
