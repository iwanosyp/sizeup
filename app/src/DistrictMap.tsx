// The map of CFA districts on Offline maps (F5): tap a district to choose it. Drawn from the
// simplified outlines the app carries, so it works with nothing downloaded and no signal.
import { useMemo, useState } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';
import Svg, { G, Path, Text as SvgText } from 'react-native-svg';
import { labelSpot } from './labelSpot.ts';
import { type District, outlineRings, short } from './packs.ts';
import { font } from './theme.ts';
import { thing } from './tablet.ts';
import { useLook } from './ui.tsx';

type Props = {
  districts: District[];
  /** On the phone already. */
  have: Set<string>;
  chosen: Set<string>;
  /** Being downloaded now (F31). */ busy?: string | null;
  onTap: (id: string) => void;
};

export function DistrictMap({ districts, have, chosen, busy = null, onTap }: Props) {
  const { c } = useLook();
  const [room, setW] = useState(0);
  const { height: winH } = useWindowDimensions();
  const shape = useMemo(() => {
    const b = districts.reduce((a, d) => [Math.min(a[0], d.bounds[0]), Math.min(a[1], d.bounds[1]), Math.max(a[2], d.bounds[2]), Math.max(a[3], d.bounds[3])], [180, 90, -180, -90]);
    const k = Math.cos((((b[1] + b[3]) / 2) * Math.PI) / 180);
    const W = (b[2] - b[0]) * k, H = b[3] - b[1];
    const xy = ([x, y]: number[]) => [((x - b[0]) * k) / W, (b[3] - y) / W];
    return {
      ratio: H / W,
      list: districts.map((d) => {
        const rs = outlineRings(d.outline).map((r) => r.map(xy));
        // On the narrowest phone's map (about 300 points), a full-size number and a little round it.
        const spot = labelSpot(rs, short(d.id).length > 1 ? 1.5 : 0.8, 11 / 300);
        return { id: d.id, rs, spot };
      }),
    };
  }, [districts]);
  // Never taller than most of the window, so a sideways tablet shows the whole state (N27).
  const w = Math.min(room, (winH * 0.6) / shape.ratio), h = w * shape.ratio;
  return (
    <View style={{ width: '100%', height: h || 220, alignItems: 'center' }} onLayout={(e) => setW(e.nativeEvent.layout.width)}
      importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {w > 0 && (
        <Svg width={w} height={h}>
          {/* The fill says what is on the phone, whatever is chosen; a chosen district gets a thick
              blue edge, drawn last so its neighbours don't cover it (F32). */}
          {[...shape.list].sort((a, b) => Number(chosen.has(a.id)) - Number(chosen.has(b.id))).map(({ id, rs }) => {
            const on = chosen.has(id), got = have.has(id), now = busy === id;
            const d = rs.map((r) => `M${r.map(([x, y]) => `${(x * w).toFixed(1)},${(y * w).toFixed(1)}`).join('L')}Z`).join('');
            return (
              <G key={id} onPress={() => onTap(id)}>
                <Path d={d} fill={got ? c.ink : now ? c.azure : c.rule} stroke={on ? c.azure : c.page} strokeWidth={on ? 4 : 1.5} strokeLinejoin="round" />
              </G>
            );
          })}
          {/* Every number after every shape, so no neighbour is drawn over one. A small district's is a little smaller. */}
          {shape.list.map(({ id, spot }) => {
            const size = Math.max(10, Math.min(14, spot.room * w * 1.7));
            return <SvgText key={id} onPress={() => onTap(id)} x={spot.at[0] * w} y={spot.at[1] * w + size * 0.36} textAnchor="middle" fontSize={size} fontFamily={font.bold} fill={have.has(id) ? c.page : busy === id ? c.white : c.ink}>{short(id)}</SvgText>;
          })}
        </Svg>
      )}
    </View>
  );
}

/** The key under the map, with the same colours (F32). */
export function DistrictKey({ busy = false }: { busy?: boolean }) {
  const { c, ui } = useLook();
  const swatch = (fill: string, stroke: string, sw: number, text: string) => (
    <View key={text} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ width: 22, height: 16, backgroundColor: fill, borderColor: stroke, borderWidth: sw, borderRadius: 2 }} />
      <Text style={ui.small}>{text}</Text>
    </View>
  );
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, rowGap: 6 }} testID="district-key">
      {swatch(c.ink, c.ink, 0, `On this ${thing()}`)}
      {swatch(c.rule, c.rule, 0, 'Not downloaded')}
      {busy && swatch(c.azure, c.azure, 0, 'Downloading')}
      {swatch('transparent', c.azure, 3, 'Chosen')}
    </View>
  );
}
