// A tap anywhere on the screen (D115): the wind's card, opened by hand, goes with the next one. The
// whole app tells this of each touch as it begins, before whatever is under the finger has it.
import { useEffect, useRef } from 'react';

const waiting = new Set<() => void>();
let spent = 0;

/** For the app's outermost view, as its onStartShouldSetResponderCapture: it hears the touch and never takes it. */
export const touched = () => {
  if (!waiting.size) return false;
  // Marked now, not once the card has gone: a browser can give the map its click before the timer below.
  spent = Date.now();
  // After the views under the finger have had their say, so a card can tell a touch on itself.
  setTimeout(() => { for (const f of [...waiting]) f(); }, 0);
  return false;
};
/** This tap put something away: the map under it must not also take it as a spot. */
export const justClosed = () => Date.now() - spent < 700;

export function useAnyTap(on: boolean, tap: () => void) {
  const f = useRef(tap);
  f.current = tap;
  useEffect(() => { if (!on) return; const g = () => f.current(); waiting.add(g); return () => { waiting.delete(g); }; }, [on]);
}
