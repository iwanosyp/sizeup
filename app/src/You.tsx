// The marker for the truck (docs/directions-first.md, You on the map): an arrow or a dot, as
// the member chose in Settings. Small on the job maps (D22, docs/map-icons.md), so on scene it
// doesn't sit on the pin and the hydrants; full size on the directions map, where it is followed.
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import type { Marker } from './settings.ts';
import { useLook } from './ui.tsx';

export const markerName: Record<Marker, string> = { arrow: 'Arrow', dot: 'Dot' };

/** turn: degrees clockwise from the top of the screen, or null when the direction isn't known yet: then it is a dot. */
/** Across: the arrow and the dot, full size and small. */
export const ARROW = 52, DOT = 30, ARROW_SMALL = 26, DOT_SMALL = 16;

export function You({ marker, turn, small = false }: { marker: Marker; turn: number | null; small?: boolean }) {
  const { c } = useLook();
  const a = small ? ARROW_SMALL : ARROW, d = small ? DOT_SMALL : DOT;
  if (marker === 'dot' || turn === null) {
    return <View testID="you-dot" accessible accessibilityLabel="You" style={{ width: d, height: d, borderRadius: d / 2, borderWidth: small ? 2 : 4, borderColor: c.white, backgroundColor: c.azure }} />;
  }
  return (
    <View testID="you-arrow" accessible accessibilityLabel="You" style={{ width: a, height: a, transform: [{ rotate: `${Math.round(turn)}deg` }] }}>
      <Svg width={a} height={a} viewBox="0 0 52 52">
        <Circle cx={26} cy={26} r={25} fill={c.white} stroke={c.black} strokeWidth={52 / a} />
        <Path d="M26 7 L41 42 L26 34 L11 42 Z" fill={c.azure} />
      </Svg>
    </View>
  );
}
