// Conditions on the job card (roadmap N2): wind now and over the next hours, a wind
// change, temperature and humidity. A forecast for the area, never an observation.
import { sunDown } from './sun.ts';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Point } from './location.ts';
import { ago, clock } from './time.ts';
import { font, themed } from './theme.ts';
import { useLook, Warning } from './ui.tsx';
import { airWords, gustWords, changeBetween, changeRange, compass, nextHours, rangeWords, STALE_MS, topGust, WIND_RANGE, windChange } from './weather.ts';
import { type ForecastState, useForecast } from './weatherStore.ts';

export const FDR_URL = 'https://www.cfa.vic.gov.au/warnings-restrictions/total-fire-bans-and-ratings';

/** An arrow showing where the wind blows to (wind "from N" points down). */
export function Arrow({ from, size = 22 }: { from: number; size?: number }) {
  const { mode, c } = useLook();
  const s = styles(mode);
  const line = Math.max(3, Math.round(size / 9));
  return (
    <View style={[s.arrow, { width: size, height: size, transform: [{ rotate: `${Math.round(from)}deg` }] }]} accessible={false}>
      <View style={{ width: line, height: size - line, backgroundColor: c.ink }} />
      <View style={{ position: 'absolute', bottom: size * 0.12, width: size * 0.5, height: size * 0.5, borderRightWidth: line, borderBottomWidth: line, borderColor: c.ink, transform: [{ rotate: '45deg' }] }} />
    </View>
  );
}

/** state: the forecast already held by the screen, so it is not asked for twice. */
export function Conditions({ point, now, head = true, state }: { point: Point | null; now: number; head?: boolean; state?: ForecastState }) {
  const { mode, c, ui } = useLook();
  const s = styles(mode);
  const own = useForecast(state ? null : point);
  const { forecast: f, busy, problem, refresh } = state ?? own;
  if (!point) return null;
  const stale = f ? now - f.fetchedAt > STALE_MS : false;
  const change = f ? windChange(f) : null;
  const top = f ? topGust(f) : null;

  return (
    <View style={ui.section}>
      <View style={ui.head}>
        {head && <Text style={ui.h2}>Conditions</Text>}
        {f && <Text style={ui.small} selectable>Forecast · {clock(f.fetchedAt)} · {ago(f.fetchedAt, now)}</Text>}
      </View>

      {!f && busy && <ActivityIndicator color={c.ink} style={{ alignSelf: 'flex-start' }} />}
      {!f && !busy && problem && <Text style={ui.body} selectable>{problem} Wind and weather show here once the phone has signal.</Text>}

      {f && (
        <>
        {stale && <Warning>Old forecast, from {ago(f.fetchedAt, now)}. Get a new one before you rely on it.</Warning>}
        <View style={[s.gap, stale && { opacity: 0.55 }]}>
          <View style={s.nowRow} accessible accessibilityLabel={`Wind from ${compass(f.now.dir)}, ${f.now.speed} kilometres an hour${gustWords(f.now.gust)}`}>
            <Arrow from={f.now.dir} size={36} />
            <View style={{ flexShrink: 1 }}>
              <Text style={ui.reading}>From {compass(f.now.dir)} {f.now.speed} km/h</Text>
              {f.now.gust !== null && <Text style={ui.body} selectable>Gusts {f.now.gust} km/h</Text>}
            </View>
          </View>
          {!!airWords(f.now) && <Text style={ui.body} selectable>{[f.now.temp === null ? null : `${f.now.temp}°C`, f.now.rh === null ? null : `humidity ${f.now.rh}%`].filter(Boolean).join(' · ')}</Text>}
          {(() => { const sun = sunDown(point, now); return sun && <Text style={ui.body} selectable>Sunset {clock(sun.sunset)} · last light about {clock(sun.lastLight)}</Text>; })()}
          {change
            ? <Warning stop>Wind change between {changeBetween(f, change, clock, now)}: from {compass(change.from)} to {compass(change.to)}, {change.speed} km/h{gustWords(change.gust)}</Warning>
            : <Text style={ui.body} selectable>No wind change in the next 12 hours of the forecast.</Text>}
          {(() => { const r = WIND_RANGE ? changeRange(f) : null; return r && <Text style={ui.body} selectable testID="wind-range">{rangeWords(r, clock)} Open-Meteo, loaded {clock(f.fetchedAt)}.</Text>; })()}
          {top && top.gust > (f.now.gust ?? f.now.speed) + 9 && <Text style={ui.body} selectable>Strongest gusts {top.gust} km/h about {clock(top.t)}.</Text>}

          <View style={s.hours}>
            {nextHours(f).map((h) => (
              <View key={h.t} style={s.hour} accessible accessibilityLabel={`${clock(h.t)}: from ${compass(h.dir)} ${h.speed}${gustWords(h.gust)}`}>
                <Text style={ui.small} selectable>{clock(h.t)}</Text>
                <Arrow from={h.dir} />
                <Text style={s.hourText}>{compass(h.dir)}</Text>
                <Text style={s.hourText}>{h.speed}</Text>
                {h.gust !== null && <Text style={ui.small} selectable>g {h.gust}</Text>}
              </View>
            ))}
          </View>
          <Text style={ui.small} selectable>Forecast for the area (about 10 km), in km/h. Wind on the fireground can be very different: check it yourself.</Text>
        </View>
        </>
      )}

      <View style={ui.buttons}>
        {(f || problem) && (
          <Pressable style={ui.btn} onPress={refresh} disabled={busy} accessibilityRole="button">
            <Text style={ui.btnText}>{busy ? 'Loading the forecast...' : 'Get a new forecast'}</Text>
          </Pressable>
        )}
        <Pressable style={ui.link} onPress={() => Linking.openURL('https://open-meteo.com/').catch(() => {})} accessibilityRole="link">
          <Text style={ui.linkText}>Weather data by Open-Meteo.com</Text>
        </Pressable>
      </View>
      {f && problem && <Text style={ui.small} selectable>{problem} Showing the last forecast.</Text>}

      <Pressable style={ui.link} onPress={() => Linking.openURL(FDR_URL).catch(() => {})} accessibilityRole="link">
        <Text style={ui.linkText}>Fire Danger Rating and Total Fire Ban: check on the CFA website</Text>
      </Pressable>
    </View>
  );
}

const styles = themed((c) => StyleSheet.create({
  gap: { gap: 12 },
  nowRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  arrow: { alignItems: 'center' },
  hours: { flexDirection: 'row', justifyContent: 'space-between' },
  hour: { alignItems: 'center', flex: 1, gap: 4 },
  hourText: { color: c.ink, fontFamily: font.bold, fontSize: 17 },
}));
