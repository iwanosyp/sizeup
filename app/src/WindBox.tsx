// The wind, on both maps: the speed big, where it comes from, and an arrow the way it blows.
// Tapping it turns the streaks on the map on and off (D21); the box itself always shows.
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Arrow } from './Conditions.tsx';
import { font, themed } from './theme.ts';
import { Toasts } from './Toast.tsx';
import { useLook } from './ui.tsx';
import { ago, clock } from './time.ts';
import { airSay, airWords, changeBetween, changeWindow, compass, type Forecast, gustWords, STALE_MS, windChange } from './weather.ts';
import { sunDown } from './sun.ts';

/** bearing: which way is up on the map it sits on, so the arrow is right when the map turns. */
/** full (D23): the box also says how old the forecast is and any wind change, since the map has no small print or chip for them. */
export function WindBox({ f, busy, now, bearing = 0, arrows = true, full = false, onPress }: { f: Forecast | null; busy: boolean; now: number; bearing?: number; arrows?: boolean; full?: boolean; onPress: () => void }) {
  const { mode, c, ui } = useLook();
  const s = sheet(mode);
  const age = f ? now - f.fetchedAt : 0, old = age > STALE_MS;
  const change = full && f ? windChange(f) : null;
  // On the maps with no Job page under them (D23): the temperature, humidity and last light too (plan item 1).
  const sun = full && f ? sunDown(f.area, now) : null;
  // No forecast: said once, then gone, so it never sits over the map. The Job page says it too.
  if (!f && !busy) return <Toasts texts={['No wind forecast']} />;
  return (
    <Pressable style={[s.box, old && s.old]} onPress={onPress} accessibilityRole="switch" accessibilityState={{ checked: arrows }}
      accessibilityLabel={!f ? 'Finding the wind forecast' : `Wind from ${compass(f.now.dir)}, ${f.now.speed} kilometres an hour${gustWords(f.now.gust)}${old ? `. Forecast ${Math.floor(age / 3600_000)} hours old` : full ? `. Forecast ${ago(f.fetchedAt, now)}` : ''}${change ? `. Change to ${compass(change.to)} ${change.speed}, between ${changeBetween(f!, change, clock, now)}` : ''}${full && f && airSay(f.now) ? `. ${airSay(f.now)}` : ''}${sun && now < sun.lastLight + 3600_000 ? `. Last light ${clock(sun.lastLight)}` : ''}. Wind arrows`}>
      <View style={s.wind}>
      {!f ? <ActivityIndicator color={c.ink} /> : (
        <>
          {f.now.speed >= 5 && <Arrow from={(((f.now.dir - bearing) % 360) + 360) % 360} size={36} />}
          <View>
            {f.now.speed < 5 ? <Text style={ui.name}>Light wind</Text> : (
              <>
                <Text style={s.speed} maxFontSizeMultiplier={1.2}>{f.now.speed}</Text>
                <Text style={s.unit} maxFontSizeMultiplier={1.2}>km/h {compass(f.now.dir)}</Text>
              </>
            )}
            {f.now.gust !== null && <Text style={s.unit} maxFontSizeMultiplier={1.2}>gusts {f.now.gust}</Text>}
            {old && <Text style={s.unit} maxFontSizeMultiplier={1.2}>{Math.floor(age / 3600_000)} h old</Text>}
            {!arrows && f.now.speed >= 5 && <Text style={s.unit} maxFontSizeMultiplier={1.2}>Arrows off</Text>}
          </View>
        </>
      )}
      </View>
      {full && f && !!airWords(f.now) && <Text style={s.unit} maxFontSizeMultiplier={1.2}>{airWords(f.now)}</Text>}
      {sun && now < sun.lastLight + 3600_000 && <Text style={s.unit} maxFontSizeMultiplier={1.2}>Last light {clock(sun.lastLight)}</Text>}
      {full && f && !old && <Text style={s.age} maxFontSizeMultiplier={1.2}>{ago(f.fetchedAt, now)}</Text>}
      {change && <View style={s.change}><Text style={s.changeText} maxFontSizeMultiplier={1.2}>{compass(change.to)} {change.speed}, {clock(changeWindow(f!, change, now)[0])} to {clock(change.t)}</Text></View>}
    </Pressable>
  );
}

const sheet = themed((c) => StyleSheet.create({
  box: { backgroundColor: c.page, borderWidth: 1, borderColor: c.rule, borderRadius: 4, paddingHorizontal: 12, paddingVertical: 8, minHeight: 48, alignSelf: 'flex-start', gap: 6 },
  wind: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  age: { color: c.quiet, fontFamily: font.regular, fontSize: 15, lineHeight: 19 },
  change: { backgroundColor: c.magenta, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 4 },
  changeText: { color: c.white, fontFamily: font.bold, fontSize: 17, lineHeight: 21 },
  old: { borderWidth: 2, borderColor: c.magenta },
  speed: { color: c.ink, fontFamily: font.bold, fontSize: 34, lineHeight: 38 },
  unit: { color: c.ink, fontFamily: font.regular, fontSize: 17, lineHeight: 21 },
}));
