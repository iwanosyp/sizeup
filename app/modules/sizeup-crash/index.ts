// What Android or iOS saw go wrong the last time Sizeup closed by itself (B17). Never the error's own words.
import { requireNativeModule } from 'expo-modules-core';

export type NativeNote = { at: number; kind: string; name: string; frames: string[] };
export type Taken = { device: string; os: string; notes: NativeNote[] };

/** Everything noted since the last call, once: it is deleted as it is handed over. */
export const takeCrashes = (): Taken => requireNativeModule<{ take(): Taken }>('SizeupCrash').take();
