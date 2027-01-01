// The fire danger rating and Total Fire Ban for where the map is measured from: one line under the
// deployment map's and the Map's heading (`docs/situational-awareness-plan.md` (not in the public copy), item 3). The rating's
// colour is drawn for Sizeup and never stands alone: the rating is written in it, in CFA's words.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { dangerLine, ratingColour, ratingRank } from './fireDanger.ts';
import type { Point } from './location.ts';
import { font } from './theme.ts';
import { useLook } from './ui.tsx';
import type { WarningFeed } from './warnings.ts';

function useDanger(feed: WarningFeed | null, from: Point | null, now: number) {
  const key = from ? `${from.lat.toFixed(3)},${from.lon.toFixed(3)}` : '';
  const min = Math.floor(now / 60_000);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => dangerLine(feed, from, now), [feed, key, min]);
}

export function FireDangerLine({ feed, from, now }: { feed: WarningFeed | null; from: Point | null; now: number }) {
  const { ui } = useLook();
  const l = useDanger(feed, from, now);
  if (!l) return null;
  const col = ratingColour(l.rating);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 4 }} testID="fire-danger" accessible accessibilityLabel={`${l.big}. ${l.small}`}>
      <View style={{ backgroundColor: col.fill, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 }}>
        <Text style={[ui.small, { color: col.text, fontFamily: font.bold }]}>{l.rating ?? 'Not given'}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={ui.small}>{l.tfb ? 'Fire danger today, Total Fire Ban' : 'Fire danger today'}</Text>
        <Text style={ui.small}>{l.small}</Text>
      </View>
    </View>
  );
}

/** How long the full line shows by itself when the rating goes up or a ban is declared (D75). */
export const RISE_MS = 8000;

/** The rating as a chip for a screen's header, and the full line under it while open (D75):
 *  a tap opens or folds it; a higher rating or a new ban, seen while the screen is open, opens it
 *  for a few seconds. */
export function useDangerChip(feed: WarningFeed | null, from: Point | null, now: number) {
  const { ui } = useLook();
  const l = useDanger(feed, from, now);
  const [open, setOpen] = useState(false);
  const [risen, setRisen] = useState(false);
  const last = useRef<{ rank: number; tfb: boolean } | null>(null);
  const rank = l ? ratingRank(l.rating) : -1, tfb = !!l?.tfb;
  useEffect(() => {
    const was = last.current;
    if (l) last.current = { rank, tfb };
    if (!l || !was || !(rank > was.rank || (tfb && !was.tfb))) return;
    setRisen(true);
    const t = setTimeout(() => setRisen(false), RISE_MS);
    return () => clearTimeout(t);
  }, [rank, tfb, !!l]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!l) return { chip: null, line: null };
  const col = ratingColour(l.rating);
  const shown = open || risen;
  const chip = (
    <Pressable onPress={() => { setOpen(!shown); setRisen(false); }} accessibilityRole="button" accessibilityState={{ expanded: shown }} testID="fire-danger-chip"
      accessibilityLabel={`${l.big}. ${shown ? 'Fold' : 'Open'}`} hitSlop={4}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: col.fill, borderRadius: 4, paddingHorizontal: 8, minHeight: 40 }}>
      <Text style={[ui.small, { color: col.text, fontFamily: font.bold }]} maxFontSizeMultiplier={1.2}>{l.rating ?? 'Not given'}</Text>
      {l.tfb && <Text style={[ui.small, { color: col.text, fontFamily: font.bold, borderLeftWidth: 1, borderLeftColor: col.text, paddingLeft: 6 }]} maxFontSizeMultiplier={1.2}>TFB</Text>}
    </Pressable>
  );
  const line = shown ? (
    <View testID="fire-danger" accessible accessibilityLabel={`${l.big}. ${l.small}`} style={{ paddingTop: 4 }}>
      <Text style={[ui.small, { fontFamily: font.bold }]}>{l.big}</Text>
      <Text style={ui.small}>{l.small}</Text>
    </View>
  ) : null;
  return { chip, line };
}
