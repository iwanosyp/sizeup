// What a map layer's paint and layout must be for Android. The map library there reads each value as
// one fixed kind, and any other stops the app the moment the map opens: 'icon-padding': 1 did, on
// the 0.2.0 test build (31 Dec 2026). The browser takes either, so only this shows it before a phone
// does. The kinds are read from the library's own Android code, so they change when it does.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const FILE = join(__dirname, '../../node_modules/@maplibre/maplibre-react-native/android/src/main/java/org/maplibre/reactnative/components/layer/style/MLRNStyleFactory.kt');
const kinds: Record<string, string> = {};
for (const [, name, body] of readFileSync(FILE, 'utf8').matchAll(/fun set(\w+)\(\s*\w+: \w+,\s*styleValue: MLRNStyleValue,?\s*\) \{([\s\S]*?)\n    \}/g)) {
  const get = /styleValue\.(get\w+)\(VALUE_KEY\)/.exec(body);
  if (get) kinds[name[0].toLowerCase() + name.slice(1)] = get[1];
}
/** How many values the library's code was read for: near none means its code has moved, and nothing is being checked. */
export const known = Object.keys(kinds).length;

const all = (v: unknown, t: string) => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === t);
const fits: Record<string, (v: unknown) => boolean> = {
  getFloat: (v) => typeof v === 'number', getBoolean: (v) => typeof v === 'boolean', getString: (v) => typeof v === 'string',
  getInt: (v) => typeof v === 'string', // a colour, made a number on the way
  getColorArray: (v) => typeof v === 'string' || all(v, 'string'), getFloatArray: (v) => all(v, 'number'), getStringArray: (v) => all(v, 'string'),
};

/** Every value in a layer that would stop the app on Android, in words. */
export function wrongOnAndroid(p: { id?: string; paint?: object; layout?: object }): string[] {
  return Object.entries({ ...p.layout, ...p.paint }).flatMap(([key, v]) => {
    const kind = kinds[key.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())];
    if (v !== null && v !== undefined && Array.isArray(v) && typeof v[0] === 'string') return []; // an expression
    return v === null || v === undefined || (kind && !fits[kind](v)) ? [`${p.id}: ${key} is ${JSON.stringify(v)}, but Android reads it with ${kind ?? 'a value'}`] : [];
  });
}
/** For the stand-in map's Layer in the screen tests: fails the test as the phone would fail. */
export function asAndroid<T extends { id?: string; paint?: object; layout?: object }>(p: T): T {
  const wrong = wrongOnAndroid(p);
  if (wrong.length) throw new Error(wrong.join('\n'));
  return p;
}
