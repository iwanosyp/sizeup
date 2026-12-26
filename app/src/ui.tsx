// The style guide's shared pieces (docs/style-guide.html): text styles, sections,
// buttons and warning boxes, so every screen looks the same.
import { createContext, type ReactNode, useContext } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { font, type Mode, palettes, themed } from './theme.ts';

const Look = createContext<Mode>('night');
/** Sets night or day for everything inside it. */
export const LookProvider = Look.Provider;

/** The colours and shared styles for the mode on screen now. */
export function useLook() {
  const mode = useContext(Look);
  return { mode, c: palettes[mode], ui: sheet(mode) };
}

/** A warning in a box. An outline means check it; `stop` (solid) means it changes what you do. */
export function Warning({ stop, children, detail }: { stop?: boolean; children: ReactNode; detail?: ReactNode }) {
  const { ui } = useLook();
  return (
    <View style={[ui.warning, stop && ui.stop]}>
      <Text style={stop ? ui.stopText : ui.warningText}>{children}</Text>
      {detail}
    </View>
  );
}

/** The tick on something switched on or chosen, drawn because the fonts have none. */
export function Tick() {
  const { ui } = useLook();
  return <View style={ui.tick} />;
}

const sheet = themed((c) => StyleSheet.create({
  page: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 32, gap: 16 },
  // Full width, split from what is above by one line. Expects a 16 page edge.
  section: { borderTopWidth: 1, borderTopColor: c.rule, marginHorizontal: -16, paddingHorizontal: 16, paddingTop: 16, gap: 12 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', columnGap: 12, flexWrap: 'wrap' },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },

  h1: { color: c.ink, fontFamily: font.heading, fontSize: 28, lineHeight: 34 },
  h2: { color: c.ink, fontFamily: font.heading, fontSize: 20, lineHeight: 26 },
  reading: { color: c.ink, fontFamily: font.bold, fontSize: 32, lineHeight: 38 },
  address: { color: c.ink, fontFamily: font.regular, fontSize: 20, lineHeight: 27 },
  name: { color: c.ink, fontFamily: font.bold, fontSize: 17, lineHeight: 23 },
  body: { color: c.ink, fontFamily: font.regular, fontSize: 17, lineHeight: 24 },
  detail: { color: c.quiet, fontFamily: font.regular, fontSize: 17, lineHeight: 23 },
  small: { color: c.quiet, fontFamily: font.regular, fontSize: 14, lineHeight: 20, flexShrink: 1 },

  warning: { borderWidth: 2, borderColor: c.magenta, borderRadius: 4, paddingHorizontal: 12, paddingVertical: 8, gap: 4 },
  warningText: { color: c.ink, fontFamily: font.bold, fontSize: 17, lineHeight: 23 },
  stop: { backgroundColor: c.magenta },
  stopText: { color: c.white, fontFamily: font.bold, fontSize: 19, lineHeight: 25 },
  stopDetail: { color: c.white, fontFamily: font.regular, fontSize: 17, lineHeight: 23 },
  stopSmall: { color: c.white, fontFamily: font.regular, fontSize: 14, lineHeight: 20 },

  go: { minHeight: 72, borderRadius: 8, backgroundColor: c.azure, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  goText: { color: c.white, fontFamily: font.bold, fontSize: 24, textAlign: 'center' },
  btn: { minHeight: 52, borderRadius: 8, borderWidth: 1, borderColor: c.ink, paddingHorizontal: 16, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: c.ink, fontFamily: font.bold, fontSize: 17, textAlign: 'center', flexShrink: 1 },
  main: { backgroundColor: c.azure, borderColor: c.azure },
  mainText: { color: c.white },
  on: { backgroundColor: c.ink },
  onText: { color: c.page },
  tick: { width: 8, height: 15, marginTop: -4, marginHorizontal: 3, borderRightWidth: 3, borderBottomWidth: 3, borderColor: c.page, transform: [{ rotate: '45deg' }] },
  link: { minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { color: c.ink, fontFamily: font.regular, fontSize: 17, textDecorationLine: 'underline' },
  input: { minHeight: 52, borderRadius: 8, borderWidth: 1, borderColor: c.quiet, color: c.ink, fontFamily: font.regular, fontSize: 17, paddingHorizontal: 12, paddingVertical: 12 },
  clip: { color: c.ink, fontFamily: 'monospace', fontSize: 15, lineHeight: 21, borderWidth: 1, borderColor: c.rule, borderRadius: 8, padding: 12 },
}));
