// The few moves the screens make (D23, docs/quiet-map.md, Transitions): the map and the Job page
// slide side by side, 0.25 s, or with the finger (PageStrip.tsx); the swap between the
// directions map and the job map fades, 0.2 s. With the phone's "Remove animations" on, all are
// instant. Nothing here moves the map or the dot: the map's camera does that.
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, type StyleProp, type ViewStyle } from 'react-native';

export const SLIDE_MS = 250, FADE_MS = 200;

/** Whether the phone asks for no animations. */
export function useReduceMotion(): boolean {
  const [still, setStill] = useState(false);
  useEffect(() => {
    let on = true;
    AccessibilityInfo.isReduceMotionEnabled?.().then((v) => { if (on) setStill(!!v); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v: boolean) => setStill(!!v));
    return () => { on = false; sub?.remove?.(); };
  }, []);
  return still;
}

type Props = { children: ReactNode; style?: StyleProp<ViewStyle>; run?: unknown } & Record<string, unknown>;

/** Fades its children in each time run changes; not when first drawn. */
export function FadeIn({ children, style, run, ...rest }: Props) {
  const still = useReduceMotion(), o = useRef(new Animated.Value(1)).current, first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    o.setValue(still ? 1 : 0);
    Animated.timing(o, { toValue: 1, duration: still ? 0 : FADE_MS, useNativeDriver: true }).start();
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Animated.View {...rest} style={[style, { opacity: o }]}>{children}</Animated.View>;
}
