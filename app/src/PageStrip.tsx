// The strip along the bottom of a job, Map | Job and the menu's three bars, and the two pages it slides (D33, D46,
// docs/mockups/n19.html). Tap a name, or swipe along the strip: never on the map, where a drag
// moves the map. Both pages follow the finger. It stays put while they move.
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SLIDE_MS, useReduceMotion } from './Motion.tsx';
import { Glyph } from './MapStack.tsx';
import type { Page } from './Pages.tsx';
import { font, themed } from './theme.ts';
import { useLook } from './ui.tsx';

/** A finger this far along the strip is a swipe, not a tap. */
const START = 8;
/** Let go past this far, or this fast (px per ms), and the page changes. */
const FAR = 40, FAST = 0.3;
/** The pages move further than the finger: across the whole screen for this much of the strip. */
const REACH = 0.6;
/** The menu's part of the strip, at the right-hand end. */
const MENU_W = 84;
/** How high the strip is. */
export const STRIP_H = 48;

/** Where the pages are, 0 on the map to 1 on the Job page, with the finger dx along from where it started. */
export const swipeAt = (page: Page, dx: number, width: number) => Math.min(1, Math.max(0, (page === 'job' ? 1 : 0) - dx / (width * REACH)));
/** The page to land on when the finger lifts. Swiping left goes on to Job, right goes back to the map. */
export const swipeTo = (page: Page, dx: number, vx: number): Page => (dx < -FAR || (dx < -START && vx < -FAST) ? 'job' : dx > FAR || (dx > START && vx > FAST) ? 'drive' : page);

export type Slide = {
  /** 0 on the map, 1 on the Job page. */
  at: Animated.Value;
  /** The Job page is on the screen, or on its way in or out. */
  job: boolean;
  /** Draw the Job page, ready to be dragged in. */
  peek: (on: boolean) => void;
  settle: (p: Page) => void;
};

/** Slides the pages to the one asked for, 0.25 s, at once with Remove animations on. */
export function useSlide(page: Page): Slide {
  const still = useReduceMotion(), at = useRef(new Animated.Value(page === 'job' ? 1 : 0)).current;
  const [job, setJob] = useState(page === 'job');
  const leaving = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stay = () => { if (leaving.current) clearTimeout(leaving.current); leaving.current = null; };
  const ms = still ? 0 : SLIDE_MS;
  const settle = (p: Page) => {
    stay();
    if (p === 'job') setJob(true); else leaving.current = setTimeout(() => setJob(false), ms);
    Animated.timing(at, { toValue: p === 'job' ? 1 : 0, duration: ms, useNativeDriver: true }).start();
  };
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } settle(page); }, [page]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => stay, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { at, job: job || page === 'job', settle, peek: (on) => { stay(); if (on) setJob(true); } };
}

/** One of the two pages, moved by the slide. */
export function Slid({ slide, which, children, ...rest }: { slide: Slide; which: Page; children: ReactNode } & Record<string, unknown>) {
  const { width } = useWindowDimensions();
  const x = slide.at.interpolate({ inputRange: [0, 1], outputRange: which === 'job' ? [width, 0] : [0, -width] });
  return <Animated.View {...rest} style={[StyleSheet.absoluteFill, { transform: [{ translateX: x }] }]}>{children}</Animated.View>;
}

/** menu: it is open, over both pages. The strip stays, so Map and Job close it and its bars go back to its rows. */
export function PageStrip({ page, onPage, slide, other = 'Job', menu = false, onMenu }: { page: Page; onPage: (p: Page) => void; slide: Slide; /** The second page's name: Timeline on a past deployment (N24). */ other?: string; menu?: boolean; onMenu: () => void }) {
  const { mode } = useLook();
  const s = sheet(mode);
  const { width } = useWindowDimensions();
  const now = useRef({ page, onPage, slide, width, menu });
  now.current = { page, onPage, slide, width, menu };
  const pan = useMemo(() => {
    const end = (dx: number, vx: number) => {
      const n = now.current, to = swipeTo(n.page, dx, vx);
      if (to === n.page) n.slide.settle(to); else n.onPage(to);
    };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_e, g) => !now.current.menu && Math.abs(g.dx) > START && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderGrant: () => now.current.slide.peek(true),
      onPanResponderMove: (_e, g) => { const n = now.current; n.slide.at.setValue(swipeAt(n.page, g.dx, n.width)); },
      onPanResponderRelease: (_e, g) => end(g.dx, g.vx),
      onPanResponderTerminate: () => end(0, 0),
    });
  }, []);
  const half = (p: Page, name: string) => (
    <Pressable key={p} style={s.half} onPress={() => onPage(p)} accessibilityRole="tab" accessibilityLabel={name} accessibilityState={{ selected: !menu && page === p }}>
      <Text style={[s.name, !menu && page === p && s.here]} maxFontSizeMultiplier={1.3}>{name}</Text>
    </Pressable>
  );
  const bar = slide.at.interpolate({ inputRange: [0, 1], outputRange: [0, (width - MENU_W) / 2] });
  return (
    <View style={s.strip} accessibilityRole="tablist" testID="page-strip" {...pan.panHandlers}>
      {half('drive', 'Map')}{half('job', other)}
      <Bars open={menu} onPress={onMenu} />
      {menu ? <View pointerEvents="none" style={[s.over, { left: width - MENU_W, width: MENU_W }]}><View style={s.bar} /></View>
        : <Animated.View pointerEvents="none" style={[s.over, { width: (width - MENU_W) / 2, transform: [{ translateX: bar }] }]}><View style={s.bar} /></Animated.View>}
    </View>
  );
}

/** The menu's three bars, always in the same spot at the right-hand end. */
function Bars({ open, onPress }: { open: boolean; onPress: () => void }) {
  const { mode, c } = useLook();
  return (
    <Pressable style={sheet(mode).menu} onPress={onPress} accessibilityRole="button" accessibilityLabel="Menu" accessibilityState={{ expanded: open }} testID="strip-menu">
      <Glyph icon="menu" color={open ? c.ink : c.quiet} size={30} />
    </Pressable>
  );
}

/** The same strip for a map with no Job page beside it: the deployment's (N17). Map closes the menu. */
export function MapStrip({ menu, onMap, onMenu }: { menu: boolean; onMap: () => void; onMenu: () => void }) {
  const { mode } = useLook();
  const s = sheet(mode);
  return (
    <View style={s.strip} testID="map-strip">
      <Pressable style={s.half} onPress={onMap} accessibilityRole="button" accessibilityLabel="Map" accessibilityState={{ selected: !menu }}>
        <Text style={[s.name, !menu && s.here]} maxFontSizeMultiplier={1.3}>Map</Text>
      </Pressable>
      <Bars open={menu} onPress={onMenu} />
      <View pointerEvents="none" style={[s.over, menu ? { left: 'auto', right: 0, width: MENU_W } : { right: MENU_W }]}><View style={s.bar} /></View>
    </View>
  );
}

const sheet = themed((c) => StyleSheet.create({
  strip: { flexDirection: 'row', height: STRIP_H, backgroundColor: c.page, borderTopWidth: 1, borderTopColor: c.rule },
  half: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  menu: { width: MENU_W, alignItems: 'center', justifyContent: 'center', borderLeftWidth: 1, borderLeftColor: c.rule },
  name: { color: c.quiet, fontFamily: font.regular, fontSize: 18, lineHeight: 24 },
  here: { color: c.ink, fontFamily: font.bold },
  over: { position: 'absolute', top: 0, left: 0, alignItems: 'center' },
  bar: { width: 64, height: 4, borderRadius: 2, backgroundColor: c.ink },
}));
