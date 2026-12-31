// The wind on the deployment map and the Map, made small (`docs/mockups/quiet-map.html` (not in the public copy), D75): a
// round dot with the arrow and speed, and behind it a smaller circle counting the notices about
// missing data once their toasts have gone. A tap on either opens one card with the wind in full
// and every notice; the arrow on the card folds it back. The yellow ring is the arrows' own (D55),
// the magenta spot a forecast wind change, a dashed ring a forecast over an hour old.
// When the job or the truck is inside a warning, or something is on the way, the dot becomes one
// small round folder (D95): the wind on top, then an icon for each. Each message shows for its first
// seconds and then folds into it; a tap opens one card with everything.
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useAnyTap } from './anyTap.ts';
import { Arrow } from './Conditions.tsx';
import { CloseRing, type Ends, Swipe } from './Popup.tsx';
import { font, themed } from './theme.ts';
import { TOAST_MS, Toasts } from './Toast.tsx';
import { RowIcon } from './RowIcons.tsx';
import { useLook } from './ui.tsx';
import { foldMessage, messageEnds, useFresh } from './useMessages.ts';
import { ago, clock } from './time.ts';
import { airSay, airWords, changeBetween, changeWindow, compass, type Forecast, gustWords, STALE_MS, windChange } from './weather.ts';
import { sunDown } from './sun.ts';

/** From this speed the ring goes yellow, as the arrows do (D55). */
export const STRONG_KMH = 40;
/** What the notices say when there is no forecast: in the circle with the rest. */
export const NO_WIND = 'No wind forecast';

/** The notices that go in the circle once they have shown as a toast for a while. */
function useTucked(notes: string[]) {
  const key = notes.join('\n');
  const [tucked, setTucked] = useState<string[]>([]);
  useEffect(() => {
    setTucked((t) => t.filter((n) => notes.includes(n)));
    const fresh = notes.filter((n) => !tucked.includes(n));
    if (!fresh.length) return;
    const t = setTimeout(() => setTucked(notes), TOAST_MS);
    return () => clearTimeout(t);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { tucked: notes.filter((n) => tucked.includes(n)), tuck: (n: string) => setTucked((t) => [...t, n]) };
}

/** One thing in the folder. message: still in its first seconds, so it is a line under the dot, not yet in it. */
export type FolderItem = {
  key: string; icon: (size: number) => ReactNode; text: string; small?: string | null; message: boolean;
  /** As a message: when it folds by itself, and folding it now. */ ends?: Ends; onFold?: () => void;
  actions: { text: string; onPress: () => void; /** The card stays open. */ stay?: boolean }[];
};

export function WindDot({ f, busy, now, bearing = 0, notes, items = [], undo = null, room, extra, extraNote = null, onOpen }: {
  f: Forecast | null; busy: boolean; now: number; bearing?: number;
  /** Notices about missing data, as their toasts say them. */
  notes: string[];
  /** The warning, then what is on the way, nearest first. */
  items?: FolderItem[];
  /** The most height the open card may take, where the map around it is short. It scrolls past that. */
  room?: number;
  /** After dismissing one. */
  undo?: { words: string; go: () => void } | null;
  /** Shown under the notices on the card: the Download button once it has been put away. */
  extra?: ReactNode;
  /** The notice that extra says itself, so the card doesn't say it twice. */
  extraNote?: string | null;
  onOpen?: (open: boolean) => void;
}) {
  const { mode, c, ui } = useLook();
  const s = sheet(mode);
  const [open, setOpenRaw] = useState(false), mine = useRef(false);
  const setOpen = (o: boolean) => { mine.current = false; setOpenRaw(o); onOpen?.(o); };
  // Opened by hand, the next tap anywhere puts it back (D115). One on the card is the card's own: its
  // buttons still work, a drag scrolls it, and a tap on anything else in it closes it too.
  useAnyTap(open, () => { if (mine.current) { mine.current = false; return; } setOpen(false); });
  const all = !f && !busy ? [NO_WIND, ...notes] : notes;
  const { tucked, tuck } = useTucked(all);
  const age = f ? now - f.fetchedAt : 0, old = age > STALE_MS;
  const change = f ? windChange(f) : null;
  const sun = f ? sunDown(f.area, now) : null;
  const strong = !!f && f.now.speed >= STRONG_KMH;
  const yellow = mode === 'night' ? '#FFD23F' : '#7A5C00';
  const wind = f ? `Wind from ${compass(f.now.dir)}, ${f.now.speed} kilometres an hour${gustWords(f.now.gust)}${old ? `. Forecast ${Math.floor(age / 3600_000)} hours old` : ''}${change ? '. A change is forecast' : ''}` : busy ? 'Finding the wind forecast' : '';
  const count = tucked.length ? `${tucked.length} ${tucked.length === 1 ? 'notice' : 'notices'}` : '';

  const { height } = useWindowDimensions();
  // The wind change is a message too, then the spot (U14).
  // By its end: the start moves with the clock, and a new key would say it again.
  const changeKey = change ? `wind${compass(change.to)}${change.t}` : null;
  const fresh = useFresh(changeKey ? [changeKey] : []);
  const folded = items.filter((i) => !i.message), lines = items.filter((i) => i.message);
  const undoRow = undo && (
    <View style={s.undo} accessibilityLiveRegion="polite" testID="dismiss-undo">
      <Text style={[ui.body, { flexShrink: 1 }]}>{undo.words}</Text>
      <Pressable style={[s.act, { flexGrow: 0 }]} onPress={undo.go} accessibilityRole="button" accessibilityLabel={`Undo. ${undo.words}`}><Text style={ui.btnText}>Undo</Text></Pressable>
    </View>
  );

  if (open) {
    return (
      <View style={[s.card, items.length > 0 && s.wide, { maxHeight: room ? Math.max(140, room) : height * 0.55 }]} testID="wind-card" accessibilityViewIsModal={false}
        onStartShouldSetResponderCapture={() => { mine.current = true; return false; }}>
        <Pressable style={s.fold} onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel="Fold the wind" testID="wind-fold">
          <View style={s.chev} />
        </Pressable>
        <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ gap: 8 }}>
        <Pressable style={{ gap: 8 }} onPress={() => setOpen(false)} accessible={false} testID="wind-card-in">
        {f ? (
          <View style={{ gap: 4, paddingRight: 40 }} accessible accessibilityLabel={[wind, airSay(f.now)].filter(Boolean).join('. ')}>
            <View style={s.row}>
              {f.now.speed >= 5 && <Arrow from={(((f.now.dir - bearing) % 360) + 360) % 360} size={30} />}
              {f.now.speed < 5 ? <Text style={ui.name}>Light wind</Text> : (
                <Text style={s.unit}><Text style={s.speed}>{f.now.speed}</Text> km/h {compass(f.now.dir)}</Text>
              )}
            </View>
            {(f.now.gust !== null || old) && <Text style={s.unit}>{[f.now.gust === null ? null : `gusts ${f.now.gust}`, old ? `${Math.floor(age / 3600_000)} h old` : null].filter(Boolean).join(' · ')}</Text>}
            <Text style={s.unit}>{[airWords(f.now), sun && now < sun.lastLight + 3600_000 ? `last light ${clock(sun.lastLight)}` : null].filter(Boolean).join(' · ')}</Text>
            <Text style={s.age}>Open-Meteo forecast, {ago(f.fetchedAt, now)}</Text>
            {change && <View style={s.change}><Text style={s.changeText}>{compass(change.to)} {change.speed}, {clock(changeWindow(f!, change, now)[0])} to {clock(change.t)}</Text></View>}
          </View>
        ) : busy ? <ActivityIndicator color={c.ink} /> : null}
        {items.map((i, n) => (
          <View key={i.key} style={[s.item, (n > 0 || !!f || busy) && s.split, n === 0 && !f && !busy && { paddingRight: 40 }]} testID={`folder-${i.key.split(':')[0]}`}>
            <View style={s.itemHead}>
              {i.icon(28)}
              <View style={{ flex: 1 }}>
                <Text style={ui.name}>{i.text}</Text>
                {!!i.small && <Text style={ui.small}>{i.small}</Text>}
              </View>
            </View>
            <View style={s.acts}>
              {i.actions.map((a) => (
                <Pressable key={a.text} style={s.act} onPress={() => { if (!a.stay) setOpen(false); a.onPress(); }} accessibilityRole="button" accessibilityLabel={`${a.text}. ${i.text}`}>
                  <Text style={ui.btnText}>{a.text}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ))}
        {all.length > 0 && (
          <View style={[s.notes, f || busy ? s.split : null]}>
            <Text style={ui.name}>Not shown on this map</Text>
            {all.filter((n) => !extra || n !== extraNote).map((n) => <View key={n} style={s.note}><Text style={ui.body}>{n}</Text></View>)}
          </View>
        )}
        {extra}
        </Pressable>
        </ScrollView>
        {undoRow}
      </View>
    );
  }

  return (
    <View style={s.wrap}>
      <View style={[s.dots, folded.length > 0 && s.dotsBig]}>
        {(f || busy || folded.length > 0) && (
          <Pressable style={[s.dot, folded.length > 0 && s.folder, strong && { borderColor: yellow }, old && s.dashed]} onPress={() => setOpen(true)} accessibilityRole="button"
            accessibilityLabel={`${[wind, ...folded.map((i) => i.text), count].filter(Boolean).join('. ')}. Open`} testID="wind-dot" hitSlop={4}>
            {folded.length > 0 ? (
              <View style={{ alignItems: 'center', gap: 2 }}>
                {f && (
                  <View style={s.top}>
                    {f.now.speed >= 5 && <Arrow from={(((f.now.dir - bearing) % 360) + 360) % 360} size={14} />}
                    <Text style={s.small} maxFontSizeMultiplier={1}>{f.now.speed < 5 ? 'calm' : f.now.speed}</Text>
                  </View>
                )}
                {/* Two at most: the warning, then the nearest thing on the way. The card has the rest. */}
                <View style={s.top}>{folded.slice(0, 2).map((i) => <View key={i.key} testID={`fold-${i.key.split(':')[0]}`}>{i.icon(folded.length > 1 ? 22 : 24)}</View>)}</View>
              </View>
            ) : !f ? <ActivityIndicator color={c.ink} /> : (
              <View style={{ alignItems: 'center' }}>
                {f.now.speed >= 5 && <Arrow from={(((f.now.dir - bearing) % 360) + 360) % 360} size={16} />}
                <Text style={s.small} maxFontSizeMultiplier={1}>{f.now.speed < 5 ? 'calm' : f.now.speed}</Text>
              </View>
            )}
            {change && <View style={s.spot} />}
          </Pressable>
        )}
        {tucked.length > 0 && (
          <Pressable style={[s.bub, folded.length > 0 && s.bubBig, !(f || busy || folded.length) && s.alone]} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`${count}: ${tucked.join('. ')}. Open`} testID="notice-dot" hitSlop={8}>
            <RowIcon name="nosignal" size={14} />
            <Text style={s.small} maxFontSizeMultiplier={1}>{tucked.length}</Text>
          </Pressable>
        )}
      </View>
      {lines.map((i) => (
        <Swipe key={i.key} style={s.line} onAway={() => i.onFold?.()} live>
          <Pressable style={s.lineIn} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`${i.text}. Open`} testID={`message-${i.key.split(':')[0]}`}>
            {i.icon(24)}
            <Text style={[ui.name, { flexShrink: 1 }]}>{i.text}</Text>
          </Pressable>
          <CloseRing label={`Close. ${i.text}`} onPress={() => i.onFold?.()} ends={i.ends} />
        </Swipe>
      ))}
      {change && fresh(changeKey!) && (
        <Swipe style={[s.line, s.lineWind]} onAway={() => foldMessage(changeKey!)} live testID="message-wind">
          <Text style={[ui.name, { flexShrink: 1 }]}>Wind change to {compass(change.to)} {change.speed} km/h between {clock(changeWindow(f!, change, now)[0])} and {clock(change.t)}</Text>
          <CloseRing label="Close. Wind change" onPress={() => foldMessage(changeKey!)} ends={messageEnds(changeKey!)} />
        </Swipe>
      )}
      {undoRow}
      <Toasts texts={all} onAway={tuck} />
    </View>
  );
}

const sheet = themed((c) => StyleSheet.create({
  wrap: { gap: 8, alignItems: 'flex-start', flexShrink: 1 },
  dots: { width: 84, height: 62 },
  dotsBig: { height: 76 },
  folder: { width: 62, height: 62, borderRadius: 31 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: 300, backgroundColor: c.page, borderWidth: 2, borderColor: c.ink, borderRadius: 4, paddingLeft: 10, paddingRight: 4, paddingVertical: 6 },
  lineIn: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1, minHeight: 36 },
  lineWind: { borderColor: c.magenta },
  wide: { width: 330 },
  item: { gap: 8 },
  itemHead: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  act: { minHeight: 48, borderRadius: 8, borderWidth: 1, borderColor: c.ink, paddingHorizontal: 8, flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  undo: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.page, borderWidth: 1, borderColor: c.rule, borderRadius: 4, paddingLeft: 12, paddingRight: 6, paddingVertical: 6, maxWidth: 300 },
  dot: { position: 'absolute', left: 0, top: 0, width: 48, height: 48, borderRadius: 24, borderWidth: 2, borderColor: c.ink, backgroundColor: c.page, alignItems: 'center', justifyContent: 'center', zIndex: 2 },
  dashed: { borderStyle: 'dashed' },
  spot: { position: 'absolute', right: -4, top: -4, width: 14, height: 14, borderRadius: 7, backgroundColor: c.magenta, borderWidth: 2, borderColor: c.page },
  bubBig: { left: 48, top: 44 },
  bub: { flexDirection: 'row', gap: 2, position: 'absolute', left: 38, top: 32, width: 42, height: 30, borderRadius: 15, borderWidth: 2, borderColor: c.magenta, backgroundColor: c.page, alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  alone: { left: 0, top: 0, width: 48, height: 48, borderRadius: 24 },
  small: { color: c.ink, fontFamily: font.bold, fontSize: 14, lineHeight: 16 },
  card: { backgroundColor: c.page, borderWidth: 1, borderColor: c.rule, borderRadius: 6, paddingHorizontal: 12, paddingVertical: 10, gap: 8, width: 250, maxWidth: '100%' },
  fold: { position: 'absolute', right: 0, top: 0, width: 48, height: 48, alignItems: 'center', justifyContent: 'center', zIndex: 2 },
  chev: { width: 12, height: 12, borderLeftWidth: 3, borderTopWidth: 3, borderColor: c.ink, transform: [{ rotate: '45deg' }], marginTop: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  speed: { color: c.ink, fontFamily: font.bold, fontSize: 30, lineHeight: 34 },
  unit: { color: c.ink, fontFamily: font.regular, fontSize: 16, lineHeight: 20 },
  age: { color: c.quiet, fontFamily: font.regular, fontSize: 14, lineHeight: 18 },
  change: { backgroundColor: c.magenta, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 4, alignSelf: 'flex-start' },
  changeText: { color: c.white, fontFamily: font.bold, fontSize: 16, lineHeight: 20 },
  notes: { gap: 6 },
  split: { borderTopWidth: 1, borderTopColor: c.rule, paddingTop: 8 },
  note: { borderLeftWidth: 3, borderLeftColor: c.magenta, paddingLeft: 8 },
}));
