// How Sizeup was opened: a geo: link (SAS, a web page) or text shared from another app.
import { requireNativeModule } from 'expo-modules-core';

export type Launch = { action: string | null; data: string | null; text: string | null };

type Native = {
  /** The intent that opened the app, once: later calls return null. */
  takeLaunch(): Launch | null;
  addListener(name: 'newIntent', fn: (l: Launch) => void): { remove(): void };
};

const native = requireNativeModule<Native>('SizeupIntent');

export const takeLaunch = () => native.takeLaunch();
export const onNewIntent = (fn: (l: Launch) => void) => native.addListener('newIntent', fn);

/** The part of a launch worth reading: the link, else the shared text. */
export const launchText = (l: Launch | null) => (l ? [l.data, l.text].filter(Boolean).join('\n') : '');
