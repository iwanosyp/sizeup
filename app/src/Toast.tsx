// Short notices that something is missing ("No wind forecast", "Road closures not loaded"):
// shown once a job when they first apply, then they fade so they never sit over the map. The Job
// page still says each one in full. A notice that stops applying goes at once; one that comes
// back, or a new one, shows again. Kept across the maps of one job, so going from directions back
// to the job map doesn't say it all again.
import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text } from 'react-native';
import { CloseRing, Swipe } from './Popup.tsx';
import { themed } from './theme.ts';
import { useLook } from './ui.tsx';

/** How long a toast stays before it fades. */
export const TOAST_MS = 5000;
const FADE_MS = 400;

const said = new Set<string>();
/** A new job or deployment: every notice may show again. */
export const forgetToasts = () => said.clear();

/** onAway: put away by hand, before its time. */
export function Toasts({ texts, onAway }: { texts: string[]; onAway?: (text: string) => void }) {
  const [on, setOn] = useState<string[]>([]);
  const shown = useRef(said);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const before = useRef<string[]>([]);
  const key = texts.join('\n');
  useEffect(() => {
    // One of these that no longer applies can show again later (others' notices are theirs).
    for (const t of before.current) if (!texts.includes(t)) shown.current.delete(t);
    before.current = texts;
    const fresh = texts.filter((t) => !shown.current.has(t));
    fresh.forEach((t) => {
      shown.current.add(t);
      clearTimeout(timers.current.get(t));
      timers.current.set(t, setTimeout(() => setOn((o) => o.filter((x) => x !== t)), TOAST_MS));
    });
    setOn((o) => [...o.filter((t) => texts.includes(t)), ...fresh.filter((t) => !o.includes(t))]);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const close = (t: string) => { clearTimeout(timers.current.get(t)); setOn((o) => o.filter((x) => x !== t)); onAway?.(t); };
  return <>{on.map((t) => <Toast key={t} text={t} onClose={() => close(t)} />)}</>;
}

function Toast({ text, onClose }: { text: string; onClose: () => void }) {
  const ends = useRef({ at: Date.now() + TOAST_MS, of: TOAST_MS }).current;
  const { mode, ui } = useLook();
  const s = sheet(mode);
  const fade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const a = Animated.sequence([Animated.delay(TOAST_MS - FADE_MS), Animated.timing(fade, { toValue: 0, duration: FADE_MS, useNativeDriver: true })]);
    a.start();
    return () => a.stop();
  }, [fade]);
  return (
    <Swipe onAway={onClose}>
      <Animated.View style={[s.toast, { opacity: fade }]}>
        <Text style={[ui.warningText, { flexShrink: 1 }]} numberOfLines={3} accessibilityLiveRegion="polite" accessibilityRole="alert">{text}</Text>
        <CloseRing label={`Close. ${text}`} onPress={onClose} ends={ends} />
      </Animated.View>
    </Swipe>
  );
}

const sheet = themed((c) => StyleSheet.create({
  toast: { backgroundColor: c.page, borderWidth: 1, borderColor: c.rule, borderRadius: 4, paddingLeft: 12, paddingRight: 4, paddingVertical: 4, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', maxWidth: 270 },
}));
