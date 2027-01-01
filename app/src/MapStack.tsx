// The map's layers and controls in one stack, bottom left, and the one location button, bottom right
// (D23, docs/quiet-map.md). The stack opens a column of round buttons, each named beside it,
// over a light shade; its own button becomes Close in the same spot. Switches change at once
// and leave it open, saying the new state; pages close it as they open.
import { type ReactNode, useEffect, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { font, themed } from './theme.ts';
import { useOpenKey } from './openKey.ts';
import { useLook } from './ui.tsx';

export const ROUND = 56;
/** The map's credit, just right of the stack button, level with its middle, rather than under it. */
export const BESIDE_STACK = { bottom: 12 + ROUND / 2 - 12, left: 12 + ROUND + 8, right: 12 + ROUND + 8 };

/** The same, with the whole width beside the stack, so the credit is one line: where the location button only comes once the map is moved, which folds the credit (D95, U15). */
export const BESIDE_STACK_WIDE = { ...BESIDE_STACK, right: 8 };

export type StackItem = {
  key: string;
  /** The name beside the button, and what a screen reader says. */
  label: string;
  icon: Icon;
  onPress: () => void;
  /** A switch: its state shows in the name ("Spoken turns: on") and the stack stays open. */
  on?: boolean;
};

/** The Warnings switch (D109), on every map with layers. It takes them off the map only: lists and messages stay. */
export const warningsItem = (on: boolean, set: (on: boolean) => void): StackItem => ({ key: 'warnings', label: 'Warnings', icon: 'warnings', on, onPress: () => set(!on) });
/** Said on a map with them off, so a clear map isn't taken for no warnings. */
export const WARNINGS_OFF = 'Warnings are switched off on the map';

export type Icon = 'stack' | 'close' | 'menu' | 'page' | 'map' | 'sound' | 'wind' | 'topo' | 'centre' | 'ahead' | 'overhead' | 'job' | 'hazards' | 'limits' | 'satellite' | 'warnings' | 'info';

/** The few icons the stack and the location button use, drawn in the ink colour. */
export function Glyph({ icon, color, size = 28, on = true }: { icon: Icon; color: string; size?: number; on?: boolean }) {
  const line = { fill: 'none', stroke: color, strokeWidth: 2.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 30 30">
      {icon === 'stack' && <Path d="M15 4 L26 10 L15 16 L4 10 Z M4 15 L15 21 L26 15 M4 20 L15 26 L26 20" {...line} />}
      {icon === 'close' && <Path d="M8 8 L22 22 M22 8 L8 22" {...line} />}
      {icon === 'menu' && <Path d="M6 9 H24 M6 15 H24 M6 21 H24" {...line} />}
      {icon === 'page' && <Path d="M8 4 H18 L23 9 V26 H8 Z M12 14 H19 M12 18 H19 M12 22 H17" {...line} />}
      {icon === 'map' && <Path d="M4 8 L11 5 L19 8 L26 5 V22 L19 25 L11 22 L4 25 Z M11 5 V22 M19 8 V25" {...line} />}
      {icon === 'sound' && <><Path d="M4 11 H9 L16 5 V25 L9 19 H4 Z" fill={color} /><Path d={on ? 'M20 11 Q23 15 20 19 M23.5 7.5 Q29 15 23.5 22.5' : 'M20 11 L27 19 M27 11 L20 19'} {...line} /></>}
      {icon === 'wind' && <Path d={on ? 'M4 11 H19 A4 4 0 1 0 15 7 M4 17 H23 A4 4 0 1 1 19 21 M4 23 H12' : 'M4 11 H19 A4 4 0 1 0 15 7 M4 17 H23 A4 4 0 1 1 19 21 M5 5 L25 25'} {...line} />}
      {icon === 'topo' && <Path d={'M15 5 C22 4 27 10 26 16 C25 23 19 26 12 25 C6 24 3 19 4 13 C5 8 9 6 15 5 Z M15 11 C19 11 21 13 20 16 C19 19 16 20 13 19 C10 18 9 16 10 14 C11 12 13 11 15 11 Z' + (on ? '' : ' M4 4 L26 26')} {...line} />}
      {icon === 'centre' && <><Circle cx={15} cy={15} r={7} {...line} /><Circle cx={15} cy={15} r={2.5} fill={color} /><Path d="M15 2 V7 M15 23 V28 M2 15 H7 M23 15 H28" {...line} /></>}
      {icon === 'ahead' && <Path d="M15 4 L24 25 L15 20 L6 25 Z" fill={color} />}
      {icon === 'overhead' && <><Path d="M15 3 L20 13 H10 Z" fill={color} /><Circle cx={15} cy={20} r={6} {...line} /></>}
      {icon === 'hazards' && <Path d={'M15 4 L27 25 H3 Z M15 12 V17 M15 21 V21.1' + (on ? '' : ' M4 4 L26 26')} {...line} />}
      {icon === 'limits' && <Path d={'M6 5 H24 M6 25 H24 M15 9.5 V20.5 M11.5 12.5 L15 9 L18.5 12.5 M11.5 17.5 L15 21 L18.5 17.5' + (on ? '' : ' M4 4 L26 26')} {...line} />}
      {icon === 'satellite' && <Path d={'M4 5 H26 V25 H4 Z M4 20 L11 13 L17 19 L20 16 L26 21 M19 10 A1.6 1.6 0 1 0 19.01 10' + (on ? '' : ' M2 2 L28 28')} {...line} />}
      {icon === 'warnings' && <Path d={'M15 4 C10 4 8 8 8 13 V18 L5 22 H25 L22 18 V13 C22 8 20 4 15 4 M12 26 H18' + (on ? '' : ' M3 3 L27 27')} {...line} />}
      {icon === 'info' && <Path d="M15 4 A11 11 0 1 0 15.01 4 M15 13.5 V21 M15 9 V9.2" {...line} />}
      {icon === 'job' && <Path d="M15 27 C15 27 6 17 6 11 A9 9 0 0 1 24 11 C24 17 15 27 15 27 Z M15 8 A3 3 0 1 0 15.01 8" {...line} />}
    </Svg>
  );
}

function Round({ icon, label, onPress, on, testID, role = 'button' }: { icon: Icon; label: string; onPress: () => void; on?: boolean; testID?: string; role?: 'button' | 'switch' }) {
  const { mode, c } = useLook();
  const s = sheet(mode);
  return (
    <Pressable style={s.round} onPress={onPress} testID={testID} accessibilityRole={role} accessibilityLabel={label} accessibilityState={role === 'switch' ? { checked: !!on } : undefined}>
      <Glyph icon={icon} color={c.ink} on={on} />
    </Pressable>
  );
}

/** The stack, bottom left. bottom: how far up from the foot of the map it sits. */
/** shown: false while another page is over it, which closes it. */
export function MapStack({ items: given, bottom = 12, shown = true }: { items: StackItem[]; bottom?: number; shown?: boolean }) {
  const { mode } = useLook();
  const s = sheet(mode);
  const [open, setOpen] = useState(false);
  // The key to the map's icons is the last line of every stack (D95, U17).
  const openKey = useOpenKey();
  const items: StackItem[] = openKey ? [...given, { key: 'key', label: 'What the icons mean', icon: 'info', onPress: openKey }] : given;
  // Too short for one column (a small phone, or a browser's bars): two, so the top ones can still be reached.
  const [room, setRoom] = useState(0);
  const two = room > 0 && bottom + (items.length + 1) * (ROUND + 10) > room;
  useEffect(() => { if (!shown) setOpen(false); }, [shown]);
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setOpen(false); return true; });
    return () => sub.remove();
  }, [open]);
  return (
    <>
      <View pointerEvents="none" style={s.measure} onLayout={(e) => setRoom(e.nativeEvent.layout.height)} />
      {open && <Pressable style={[s.shade, s.above]} onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel="Close the map layers" testID="stack-shade" />}
      <View pointerEvents="box-none" style={[s.stack, { bottom }, open && s.wide, open && s.above, two && open && s.two]}>
        {open && items.map((it) => {
          const name = it.on === undefined ? it.label : `${it.label}: ${it.on ? 'on' : 'off'}`;
          const press = () => { if (it.on === undefined) setOpen(false); it.onPress(); };
          return (
            <View key={it.key} style={[s.item, two && s.half]} pointerEvents="box-none">
              <Round icon={it.icon} label={it.label} on={it.on} role={it.on === undefined ? 'button' : 'switch'} testID={`stack-${it.key}`} onPress={press} />
              <Pressable style={[s.tag, two && s.narrow]} onPress={press} accessible={false}>
                <Text style={[s.tagText, two && s.smaller]} numberOfLines={two ? 3 : 2} maxFontSizeMultiplier={1.3}>{name}</Text>
              </Pressable>
            </View>
          );
        })}
        {open ? <Round icon="close" label="Close" onPress={() => setOpen(false)} testID="stack-close" />
          : <Round icon="stack" label="Map layers" onPress={() => setOpen(true)} testID="stack-open" />}
      </View>
    </>
  );
}

export type Locate = 'centre' | 'ahead' | 'overhead' | 'job';
const SAYS: Record<Locate, string> = {
  centre: 'Re-centre', ahead: 'Ahead: tilted, turning with you', overhead: 'Overhead: flat, north up', job: 'Back to the job',
};

/** The location button, bottom right: its icon says what a tap does next. */
export function LocationButton({ next, onPress, bottom = 12 }: { next: Locate; onPress: () => void; bottom?: number }) {
  const { mode } = useLook();
  const s = sheet(mode);
  return <View style={[s.locate, { bottom }]}><Round icon={next} label={SAYS[next]} onPress={onPress} testID={`locate-${next}`} /></View>;
}

/** A round button with the stack's look, for a page with no map (the menu, the address screen). */
export function RoundButton({ icon, label, onPress, style, testID }: { icon: Icon; label: string; onPress: () => void; style?: object; testID?: string }) {
  return <View style={style}><Round icon={icon} label={label} onPress={onPress} testID={testID} /></View>;
}

const sheet = themed((c) => StyleSheet.create({
  round: { width: ROUND, height: ROUND, borderRadius: ROUND / 2, backgroundColor: c.page, borderWidth: 1.5, borderColor: c.rule, alignItems: 'center', justifyContent: 'center' },
  shade: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(7,7,7,0.5)' },
  stack: { position: 'absolute', left: 12, gap: 10, alignItems: 'flex-start' },
  wide: { right: 12 },
  /** Open, over anything along the map's foot, such as the Download for a missing district (D119). */
  above: { zIndex: 4 },
  measure: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 0 },
  two: { right: 12, flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, rowGap: 6 },
  half: { width: '48%', gap: 6 },
  smaller: { fontSize: 16, lineHeight: 20 },
  narrow: { flexShrink: 1, paddingHorizontal: 6, paddingVertical: 4 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tag: { flexShrink: 1, backgroundColor: c.page, borderRadius: 4, paddingHorizontal: 10, paddingVertical: 6 },
  tagText: { color: c.ink, fontFamily: font.bold, fontSize: 18, lineHeight: 22 },
  locate: { position: 'absolute', right: 12 },
}));
