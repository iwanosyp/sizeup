// The browser build has no Android side (modules/sizeup-crash): only the page's own errors (src/crashStore.ts).
import { browserOf } from '../src/crash.ts';
import type { Taken } from '../modules/sizeup-crash';

export const takeCrashes = (): Taken => ({ ...browserOf(navigator.userAgent), notes: [] });
