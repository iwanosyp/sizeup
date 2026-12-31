// An alert over a map (D115): a small X with a ring round it that runs down while the alert is
// about to go by itself, and a swipe to either side does the same as the X. What going away means
// is the caller's: most alerts fold into the wind dot, where they stay.
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, type StyleProp, StyleSheet, type ViewStyle } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useLook } from './ui.tsx';

/** A swipe this far (points), or this fast (points a millisecond), sends it off. */
const FAR = 70, FAST = 0.5;
/** The ring moves this often: smooth to the eye at this size, and no work for the map under it. */
const STEP_MS = 250;
const SIZE = 32, R = 14, ROUND = 2 * Math.PI * R;

/** ends: when it goes by itself, and how long it had. Without it there is only the X. */
export type Ends = { at: number; of: number };

export function CloseRing({ label, onPress, ends = null, color }: { label: string; onPress: () => void; ends?: Ends | null; color?: string }) {
  const { c } = useLook();
  const ink = color ?? c.ink, [, tick] = useState(0), running = !!ends;
  useEffect(() => { if (!running) return; const t = setInterval(() => tick((n) => n + 1), STEP_MS); return () => clearInterval(t); }, [running]);
  const left = ends ? Math.max(0, Math.min(1, (ends.at - Date.now()) / ends.of)) : 0;
  return (
    <Pressable style={s.close} onPress={onPress} hitSlop={8} accessibilityRole="button" accessibilityLabel={label} testID="alert-close">
      <Svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
        <Circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke={ink} strokeOpacity={0.3} strokeWidth={2} />
        {ends && <Circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke={ink} strokeWidth={3} strokeDasharray={[ROUND * left, ROUND]} transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`} />}
        <Path d="M11 11 L21 21 M21 11 L11 21" stroke={ink} strokeWidth={2.5} strokeLinecap="round" />
      </Svg>
    </Pressable>
  );
}

/** Swiped to either side, it slides off and onAway is called. Let go early, it slides back. */
export function Swipe({ onAway, style, children, testID, live }: { onAway: () => void; style?: StyleProp<ViewStyle>; children: ReactNode; testID?: string; /** Read out as it appears. */ live?: boolean }) {
  const x = useRef(new Animated.Value(0)).current, away = useRef(onAway);
  away.current = onAway;
  const pan = useMemo(() => {
    const back = () => { Animated.spring(x, { toValue: 0, useNativeDriver: true }).start(); };
    return PanResponder.create({
      // Before the buttons in it, but only once the finger is clearly going sideways: a tap is still theirs.
      onMoveShouldSetPanResponderCapture: (_e, g) => Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderMove: (_e, g) => x.setValue(g.dx),
      onPanResponderRelease: (_e, g) => {
        if (Math.abs(g.dx) < FAR && Math.abs(g.vx) < FAST) { back(); return; }
        // Back in place after, in case the caller keeps it: one that is gone isn't drawn again.
        Animated.timing(x, { toValue: g.dx < 0 ? -400 : 400, duration: 150, useNativeDriver: true }).start(() => { away.current(); setTimeout(() => x.setValue(0), 100); });
      },
      onPanResponderTerminate: back,
      onPanResponderTerminationRequest: () => false,
    });
  }, [x]);
  return <Animated.View {...pan.panHandlers} style={[style, { transform: [{ translateX: x }] }]} testID={testID} accessibilityLiveRegion={live ? 'polite' : 'none'}>{children}</Animated.View>;
}

const s = StyleSheet.create({ close: { width: SIZE + 4, height: SIZE + 4, alignItems: 'center', justifyContent: 'center' } });
