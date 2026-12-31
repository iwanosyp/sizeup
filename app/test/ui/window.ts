// Every screen test runs in a phone's window unless it asks for another: jest's own is as wide as a tablet (N27).
import { Dimensions } from 'react-native';

export const PHONE = [412, 860] as const;
export function setWindow([width, height]: readonly [number, number]) {
  const d = { width, height, scale: 2, fontScale: 1 };
  Dimensions.set({ window: d, screen: d });
}
setWindow(PHONE);
beforeEach(() => setWindow(PHONE)); // after the last test's screen has gone
