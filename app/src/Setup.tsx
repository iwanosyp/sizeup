// Setup, once, after the first-launch notice (F4, F22): the truck, then the station, which
// also sets the area, then the maps around it. Every step can be left for later and changed in
// Settings. A job that comes in first opens straight away, before setup.
import { useEffect, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ChoosePlace, type Chosen } from './ChoosePlace.tsx';
import { inTab, OfflineMaps } from './OfflineMaps.tsx';
import type { Point } from './location.ts';
import { KINDS, type Truck, TRUCKS, typical } from './truck.ts';
import { themed } from './theme.ts';
import { Tick, useLook } from './ui.tsx';

type Props = {
  truck: Truck | null; onTruck: (t: Truck | null) => void;
  onStation: (s: Chosen) => void;
  /** The district of the station, once it is set, for the maps step. */ district: string | null;
  area: string | null; near: Point | null; now: number;
  onDone: () => void;
};

export function Setup({ truck, onTruck, onStation, district, area, near, now, onDone }: Props) {
  // In a browser tab the maps can be cleared, and an app on the Home Screen keeps its own: so that is said before anything is downloaded.
  const [step, setStep] = useState<0 | 1 | 2 | 3>(inTab() ? 0 : 1);
  useEffect(() => {
    if (step < 2) return;
    const h = BackHandler.addEventListener('hardwareBackPress', () => { setStep(step === 3 ? 2 : 1); return true; });
    return () => h.remove();
  }, [step]);
  if (step === 0) return <Install onNext={() => setStep(1)} />;
  if (step === 2) {
    return <ChoosePlace kind="station" area={area} near={near} step="Setup, step 2 of 3"
      onCancel={() => setStep(1)} onLater={() => setStep(3)} onPick={(s) => { onStation(s); setStep(3); }} />;
  }
  if (step === 3) return <OfflineMaps suggest={district} now={now} onBack={onDone} step={{ name: 'Setup, step 3 of 3', onBack: () => setStep(2) }} />;
  return <TruckStep truck={truck} onTruck={onTruck} onNext={() => setStep(2)} />;
}

/** The browser version, opened in a tab (S28): how to keep it, once, before the steps. */
function Install({ onNext }: { onNext: () => void }) {
  const { mode, ui } = useLook();
  const s = sheet(mode);
  return (
    <ScrollView contentContainerStyle={[ui.page, s.page]}>
      <Text style={ui.h1} accessibilityRole="header">Add Sizeup to your Home Screen</Text>
      <Text style={ui.body} selectable>In a browser tab, the offline maps can be cleared after about a week unused.</Text>
      <Text style={ui.body} selectable>In Safari: Share, then Add to Home Screen. In Chrome: the menu, then Add to Home screen. Then open Sizeup from there.</Text>
      <Pressable style={ui.btn} onPress={onNext} accessibilityRole="button" testID="setup-tab"><Text style={ui.btnText}>Carry on in this tab</Text></Pressable>
    </ScrollView>
  );
}

function TruckStep({ truck, onTruck, onNext }: { truck: Truck | null; onTruck: (t: Truck | null) => void; onNext: () => void }) {
  const { mode, ui } = useLook();
  const s = sheet(mode);
  const pick = (k: Truck['kind']) => {
    const on = truck?.kind === k;
    return (
      <Pressable key={k} style={[ui.btn, s.choice, on && ui.on]} onPress={() => onTruck(on ? null : typical(k))}
        accessibilityRole="radio" accessibilityLabel={TRUCKS[k].name} accessibilityState={{ checked: on }}>
        {on && <Tick />}
        <Text style={[ui.btnText, on && ui.onText]}>{TRUCKS[k].name}</Text>
      </Pressable>
    );
  };
  return (
    <ScrollView contentContainerStyle={[ui.page, s.page]}>
      <Text style={ui.small}>Setup, step 1 of 3</Text>
      <Text style={ui.h1} accessibilityRole="header">Your truck</Text>
      <Text style={ui.body} selectable>So directions avoid bridges too low or too weak for it.</Text>
      <View accessibilityRole="radiogroup" style={{ gap: 14 }}>{KINDS.map(pick)}</View>
      <Text style={ui.small} selectable>Uses typical sizes. Check them against the compliance plate in Settings.</Text>
      <Pressable style={ui.go} onPress={onNext} accessibilityRole="button"><Text style={ui.goText}>Next</Text></Pressable>
      <Text style={ui.small}>You can leave this for later.</Text>
    </ScrollView>
  );
}

const sheet = themed(() => StyleSheet.create({
  page: { gap: 14, paddingTop: 24 },
  choice: { justifyContent: 'flex-start' },
}));
