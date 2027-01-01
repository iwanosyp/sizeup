// B10: Fill and Last spot screens for a strike team deployment (docs/strike-team.md).
// Fill: crew's own fill points first, then hydrants, then unverified tanks and dams, never mixed (D8).
// Last spot: "Where you were, HH:MM" with nearby fire marks and Directions back.
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Mark } from './deployment.ts';
import { fillPoints, lastSpot } from './fill.ts';
import type { Point } from './location.ts';
import { clock } from './time.ts';
import { PageTop, Tick, useLook, Warning } from './ui.tsx';
import { dist } from './water.ts';
import { Water } from './Water.tsx';
import { useWater } from './waterStore.ts';
import { compass } from './weather.ts';

export function FillScreen({ marks, from, now, onDirections, onBack }: {
  marks: readonly Mark[];
  from: Point | null;
  now: number;
  onDirections: (p: Point, name: string) => void;
  onBack: () => void;
}) {
  const { ui } = useLook();
  const [showMapped, setShowMapped] = useState(false);
  const mine = fillPoints(marks, from, now);
  const water = useWater(from);

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={ui.page} testID="fill-screen">
      <PageTop title="Fill" onBack={onBack} />
      <Text style={ui.small}>Your fill points first, then hydrants, then unverified tanks and dams. Never mixed.</Text>

      <View style={ui.section}>
        <Text style={ui.h2} accessibilityRole="header">Your fill points</Text>
        {!mine.length && <Text style={ui.body}>None marked yet. Tap Mark on the map to add a fill point.</Text>}
        {mine.map(({ mark, metres: m, bearing: b, age }) => (
          <View key={mark.id} style={s.item}>
            <Text style={ui.name}>Fill point, {clock(mark.at)}</Text>
            <Text style={ui.small}>
              {[m !== null && b !== null ? `${dist(m)} ${compass(b)} in a straight line` : null, age].filter(Boolean).join(', ')}
            </Text>
            {!!mark.note && <Text style={ui.body}>{mark.note}</Text>}
            <Pressable style={[ui.btn, ui.main, s.go]} onPress={() => onDirections(mark.point, `Fill point, ${clock(mark.at)}`)} accessibilityRole="button">
              <Text style={[ui.btnText, ui.mainText]}>Directions</Text>
            </Pressable>
          </View>
        ))}
      </View>

      {from ? (
        <View style={ui.section}>
          <Water state={water} showMapped={showMapped} onDirections={onDirections} />
          <Pressable style={[ui.btn, showMapped && ui.on]} onPress={() => setShowMapped(!showMapped)} accessibilityRole="switch" accessibilityState={{ checked: showMapped }} accessibilityLabel="Unverified water: mapped tanks and dams">
            {showMapped && <Tick />}
            <Text style={[ui.btnText, showMapped && ui.onText]}>{showMapped ? 'Unverified water shown' : 'Show unverified water'}</Text>
          </Pressable>
        </View>
      ) : (
        <View style={ui.section}>
          <Text style={ui.body}>No position yet, so nearest hydrants can't be listed.</Text>
        </View>
      )}
    </ScrollView>
  );
}

export function LastSpotScreen({ marks, from, now, onDirections, onBack }: {
  marks: readonly Mark[];
  from: Point | null;
  now: number;
  onDirections: (p: Point, name: string) => void;
  onBack: () => void;
}) {
  const { ui } = useLook();
  const info = lastSpot(marks, from, now);

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={ui.page} testID="last-spot-screen">
      <PageTop title="Last spot" onBack={onBack} />
      {!info ? (
        <Text style={ui.body}>No Working mark yet. Tap Mark on the map and choose Working before you leave to fill.</Text>
      ) : (
        <>
          <Text style={ui.reading} selectable>{info.title}</Text>
          {info.away && <Text style={ui.body} selectable>{info.away}.</Text>}
          {!!info.mark.note && <Text style={ui.body} selectable>{info.mark.note}</Text>}
          <Warning>The fire may have moved since {clock(info.mark.at)}. Directions follow mapped roads only and stop where the road ends.</Warning>
          {info.fires.length > 0 && (
            <View style={ui.section}>
              <Text style={ui.h2} accessibilityRole="header">Fire marks near that spot</Text>
              {info.fires.map((f) => <Warning key={f.mark.id} stop>{f.text}</Warning>)}
            </View>
          )}
          <Pressable style={ui.go} onPress={() => onDirections(info.mark.point, info.title)} accessibilityRole="button">
            <Text style={ui.goText}>Directions</Text>
          </Pressable>
        </>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  item: { gap: 4, paddingVertical: 6 },
  go: { alignSelf: 'flex-start', marginTop: 4 },
});
