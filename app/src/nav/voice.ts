// Speaks the turns with the phone's own voice. Android can have voices that send the words
// away to be spoken, so one that works on the phone is picked by name when there is one.
import * as Speech from 'expo-speech';
import { pickVoice, type Voice } from './pickVoice.ts';

let voice: Voice | null = null;
/** Looks for the voice once, ahead of the first turn. */
export async function readyVoice(): Promise<void> {
  if (!voice) try { voice = pickVoice(await Speech.getAvailableVoicesAsync()); } catch { /* the phone's own choice */ }
}

export const hush = () => { Speech.stop(); };
/** after: wait for what is being said, for anything that isn't a turn. */
export function speak(text: string, after = false) {
  if (!after) hush();
  Speech.speak(text, { language: voice?.language ?? 'en-AU', ...(voice && { voice: voice.identifier }) });
}
