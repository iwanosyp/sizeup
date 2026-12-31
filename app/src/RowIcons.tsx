// The icons in the Job page's rows and in the menus (D95, U6 and U7), drawn for Sizeup on a 24 by
// 24 grid (G3). Each stands beside its words, never in place of them: no member has been asked to
// name them yet, so nothing is told by an icon alone.
import { View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { FIRE, GLYPHS } from './iconPaths.ts';
import { MARK_PATH } from './marks.ts';
import { useLook } from './ui.tsx';

/** Outlines, in the text's colour. */
const LINE = {
  gauge: 'M3 17a9 9 0 0 1 18 0zM12 17l4.5-5',
  road: 'M8 3L3.5 21M16 3l4.5 18M12 4v3M12 10.5v3M12 17v3',
  pin: 'M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11zM12 7.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8z',
  down: 'M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4zM9 14.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4z',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 10.5v6M12 7.3v.2',
  talk: 'M4 5h16v11h-9l-4.5 4v-4H4z',
  tick: 'M5 12.5l4.5 4.5L19 7.5',
  past: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5.5l3.5 2',
  warning: 'M12 3.5L21.5 20h-19zM12 10v4.5M12 17v.2',
  nosignal: 'M5 20v-4M10 20v-8M15 20V8M20 20V4M3 3l18 18',
} as const;

export type RowIconName = keyof typeof LINE | 'water' | 'flame' | 'closed';

export function RowIcon({ name, size = 32 }: { name: RowIconName; size?: number }) {
  const { mode, c } = useLook();
  return (
    <View testID={`icon-${name}`} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} viewBox="0 0 24 24">
        {name === 'water' ? <Path d={MARK_PATH.fill} fill={c.turquoise} stroke={mode === 'day' ? c.ink : 'none'} strokeWidth={1.2} />
          : name === 'flame' ? <Path d={(GLYPHS.fire[0] as { path: string }).path} fill={FIRE} stroke={mode === 'day' ? c.ink : 'none'} strokeWidth={1.2} />
          : name === 'closed' ? <G><Path d="M4.5 1.5h15a3 3 0 0 1 3 3v15a3 3 0 0 1-3 3h-15a3 3 0 0 1-3-3v-15a3 3 0 0 1 3-3z" fill={c.magenta} /><Path d="M5 9.5h14v5H5z" fill={c.white} /></G>
          : <Path d={LINE[name]} fill="none" stroke={c.ink} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />}
      </Svg>
    </View>
  );
}
