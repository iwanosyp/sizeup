// Asked before a big download off Wi-Fi. A browser often doesn't say which it is on (D111): then Sizeup
// says so and gives the size, and never says the phone is off Wi-Fi when it doesn't know.
import { Pressable, Text, View } from 'react-native';
import { useLook, Warning } from './ui.tsx';

/** Known to be off Wi-Fi, or not known. */
export type Unsure = 'other' | 'unknown';

/** What to press for each. */
export const askWords = (net: Unsure) => (net === 'other' ? { yes: 'Use mobile data', no: 'Wait for Wi-Fi' } : { yes: 'Download now', no: 'Not now' });
export const askLine = (net: Unsure, size: string) => (net === 'other' ? `This phone is not on Wi-Fi. Download ${size} on mobile data?` : `This browser can't tell if you're on Wi-Fi. Download ${size} now?`);

export function DataAsk({ net, size, onYes, onNo }: { net: Unsure; size: string; onYes: () => void; onNo: () => void }) {
  const { ui } = useLook();
  const { yes, no } = askWords(net);
  return (
    <View style={{ gap: 12 }}>
      <Warning>{askLine(net, size)}</Warning>
      <View style={ui.buttons}>
        <Pressable style={ui.btn} onPress={onNo} accessibilityRole="button"><Text style={ui.btnText}>{no}</Text></Pressable>
        <Pressable style={[ui.btn, ui.main]} onPress={onYes} accessibilityRole="button"><Text style={[ui.btnText, ui.mainText]}>{yes}</Text></Pressable>
      </View>
    </View>
  );
}
