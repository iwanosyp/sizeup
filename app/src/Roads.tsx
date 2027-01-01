// Roads on the job card (roadmap N5): the job's own road, things worth knowing within
// 2 km (seasonal closures, fords, load and height limits, 4WD tracks), mapped gates and barriers, and current
// closures from DTP's feed, with their age.
import { ActivityIndicator, Linking, Pressable, Text, View } from 'react-native';
import { ago, away, closureTitle } from './roads.ts';
import { fromMelbourne, when } from './time.ts';
import type { RoadsState } from './roadsStore.ts';
import { thing } from './tablet.ts';
import { useLook, Warning } from './ui.tsx';

/** VicTraffic, DTP's public closures map (not checked from the build machine). */
export const VICTRAFFIC_URL = 'https://traffic.vicroads.vic.gov.au/';

/** DTP's Melbourne time, on this phone's clock (D31). Shown as sent if it can't be read. */
const updatedAt = (t: string, now: number) => { const at = fromMelbourne(t); return at === null ? t : when(at, now); };

export function Roads({ state, now = Date.now(), head = true }: { state: RoadsState; now?: number; head?: boolean }) {
  const { c, ui } = useLook();
  const { summary: r, source, problem, closures, fetched, closureNote, busy, refresh } = state;
  if (!r && !problem && !closureNote && !closures) return null;
  return (
    <View style={ui.section}>
      {head && <Text style={ui.h2} accessibilityRole="header">Roads</Text>}
      {problem && <Text style={ui.body} selectable>{problem}</Text>}
      {r && (
        <>
          {r.access
            ? <Text style={ui.name} selectable>{r.access.text}</Text>
            : <Text style={ui.body} selectable>No road within 150 m of the job in the data. Access may be by a private driveway or track.</Text>}
          {r.wayIn && (
            <View>
              <Text style={ui.body} selectable>{r.wayIn.text}</Text>
              <Text style={ui.small} selectable>From the mapped roads within 4 km (Vicmap Transport). Private roads and driveways may not be mapped, and a gate may be locked.</Text>
            </View>
          )}
          {r.notes.map((n) => (
            n.warn ? <Warning key={n.key} detail={<Text style={ui.small} selectable>{away(n.metres)}</Text>}>{n.text}</Warning> : (
              <View key={n.key}>
                <Text style={ui.body} selectable>{n.text}</Text>
                <Text style={ui.small} selectable>{away(n.metres)}</Text>
              </View>
            )
          ))}
          {!r.notes.length && <Text style={ui.small} selectable>{r.gates ? 'No seasonal closures, fords, load limits, or height limits under 4.6 m in the data within 2 km.' : 'No seasonal closures or fords in the data within 2 km.'}</Text>}
          <Text style={ui.small} selectable>{r.gates ?? `The map on this ${thing()} is an older one. It has no gates or barriers, and few height or load limits. Update it in Offline maps.`}</Text>
          {source && <Text style={ui.small} selectable>Road data: {source}. Vicmap Transport, © State of Victoria (CC BY 4.0).</Text>}
        </>
      )}

      <View style={ui.head}>
        <Text style={ui.name} selectable>Closures within 15 km</Text>
        {fetched && closures && <Text style={ui.small} selectable>Loaded {ago(now - fetched)}</Text>}
      </View>
      {busy && !closures && <ActivityIndicator color={c.ink} style={{ alignSelf: 'flex-start' }} />}
      {closureNote && <Text style={ui.body} selectable>{closureNote}</Text>}
      {closures && !closures.length && <Text style={ui.body} selectable>None reported to the Department of Transport and Planning (DTP).</Text>}
      {closures?.slice(0, 5).map((x) => (
        <Warning key={x.id} stop detail={<>
          {x.description && <Text style={ui.stopDetail} numberOfLines={3}>{x.description}</Text>}
          <Text style={ui.stopSmall}>{away(x.metres)}{x.updated ? ` · DTP updated ${updatedAt(x.updated, now)}` : ''}</Text>
        </>}>{closureTitle(x)}</Warning>
      ))}
      {closures && closures.length > 5 && <Text style={ui.small} selectable>{closures.length - 5} more further away.</Text>}
      <View style={ui.buttons}>
        {closures !== null || fetched || (closureNote && !closureNote.includes("can't load road closures")) ? (
          <Pressable style={ui.btn} onPress={refresh} accessibilityRole="button"><Text style={ui.btnText}>Check again</Text></Pressable>
        ) : null}
        <Pressable style={ui.btn} onPress={() => Linking.openURL(VICTRAFFIC_URL).catch(() => {})} accessibilityRole="link"><Text style={ui.btnText}>Open VicTraffic</Text></Pressable>
      </View>
      {closures && <Text style={ui.small} selectable>Closures: Department of Transport and Planning, Unplanned and Planned Disruptions - Road (CC BY 4.0). Council closures are here only if they were reported to DTP. Some are missing.</Text>}
    </View>
  );
}
