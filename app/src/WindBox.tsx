// The wind, on both maps: the speed big, where it comes from, and an arrow the way it blows.
// Tapping it turns the streaks on the map on and off (D21); the box itself always shows.
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Arrow } from './Conditions.tsx';
import { font, themed } from './theme.ts';
import { useLook } from './ui.tsx';
import { ago, clock } from './time.ts';
import { compass, type Forecast, STALE_MS, windChange } from './weather.ts';

/** bearing: which way is up on the map it sits on, so the arrow is right when the map turns. */
/** full (D23): the box also says how old the forecast is and any wind change, since the map has no small print or chip for them. */
export function WindBox({ f, busy, now, bearing = 0, arrows = true, full = false, onPress }: { f: Forecast | null; busy: boolean; now: number; bearing?: number; arrows?: boolean; full?: boolean; onPress: () => void }) {
  const { mode, c, ui } = useLook();
  const s = sheet(mode);
  const age = f ? now - f.fetchedAt : 0, old = age > STALE_MS;
  const change = full && f ? windChange(f) : null;
  return (
    <Pressable style={[s.box, old && s.old]} onPress={onPress} accessibilityRole="switch" accessibilityState={{ checked: arrows }}
      accessibilityLabel={!f ? 'No wind forecast. Wind arrows' : `Wind from ${compass(f.now.dir)}, ${f.now.speed} kilometres an hour, gusts ${f.now.gust}${old ? `. Forecast ${Math.floor(age / 3600_000)} hours old` : full ? `. Forecast ${ago(f.fetchedAt, now)}` : ''}${change ? `. Change to ${compass(change.to)} ${change.speed} at ${clock(change.t)}` : ''}. Wind arrows`}>
      <View style={s.wind}>
      {!f ? (busy ? <ActivityIndicator color={c.ink} /> : <Text style={ui.name}>No wind forecast</Text>) : (
        <>
          {f.now.speed >= 5 && <Arrow from={(((f.now.dir - bearing) % 360) + 360) % 360} size={36} />}
          <View>
            {f.now.speed < 5 ? <Text style={ui.name}>Light wind</Text> : (
              <>
                <Text style={s.speed} maxFontSizeMultiplier={1.2}>{f.now.speed}</Text>
                <Text style={s.unit} maxFontSizeMultiplier={1.2}>km/h {compass(f.now.dir)}</Text>
              </>
            )}
            <Text style={s.unit} maxFontSizeMultiplier={1.2}>gusts {f.now.gust}</Text>
            {old && <Text style={s.unit} maxFontSizeMultiplier={1.2}>{Math.floor(age / 3600_000)} h old</Text>}
            {!arrows && f.now.speed >= 5 && <Text style={s.unit} maxFontSizeMultiplier={1.2}>Arrows off</Text>}
          </View>
        </>
      )}
      </View>
      {full && f && !old && <Text style={s.age} maxFontSizeMultiplier={1.2}>{ago(f.fetchedAt, now)}</Text>}
      {change && <View style={s.change}><Text style={s.changeText} maxFontSizeMultiplier={1.2}>{compass(change.to)} {change.speed} at {clock(change.t)}</Text></View>}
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
