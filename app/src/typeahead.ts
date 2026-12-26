// Matching a half-typed address against the road names in a pack, as the crew types
// (docs/directions-first.md, Address). Pure: AddressPack.suggest does the reading.
import { FULL, lev, norm, type Num, type Road, SUFFIX, takeNumber, TYPES, words } from './address.ts';

/** What has been typed: a number if there is one, then one road, or two for a corner. */
export type Typed = Num & { sides: string[][] };

const spaced = (s: string) => s.replace(/-/g, ' ');

/** Drops what comes after the suburb: VIC and a postcode, or part of one. */
function trim(w: string[]): string[] {
  while (w.length > 1 && /^(\d+|VIC|VICTORIA)$/.test(w[w.length - 1])) w = w.slice(0, -1);
  return w;
}

export function readTyped(text: string): Typed {
  const s = norm(text.replace(/\bcnr\b\.?|\bcorner of\b|\bcorner\b/gi, ' '));
  const { rest, ...num } = takeNumber(s + ' ');
  // "HIGH ST & SMITH ST", "HIGH / SMITH", "HIGH ST AND SMITH ST". With a number, the first road is the address.
  const sides = spaced(rest).split(/\/+|&|(?<=\S)\s+AND\s+/).map((x) => trim(words(x)));
  while (sides.length > 1 && !sides[0].length) sides.shift();
  return { ...num, sides: num.n1 !== null ? sides.slice(0, 1) : sides.slice(0, 2) };
}

/** Enough to look for: two letters of a road or suburb. */
export const enough = (side: string[] | undefined) => !!side?.some((w) => /[A-Z]{2}/.test(w)) && side.join('').length >= 2;

const ALIAS: Record<string, string> = { ST: 'SAINT', SAINT: 'ST', MT: 'MOUNT', MOUNT: 'MT' };

export type Entry = { road: Road; name: string[]; loc: string[] };
export const entry = (road: Road): Entry => ({ road, name: words(spaced(norm(road.name))), loc: words(spaced(norm(road.loc))) });
export const placeWords = (loc: string) => words(spaced(norm(loc)));

/** Lower is closer. A road that needs WRONG_TYPE or TYPO is only offered when nothing closer fits. */
export const WHOLE = 0, PART = 1, WRONG_TYPE = 2, TYPO = 3;

type Step = { at: number; cost: number };

/** Read these words off the typed ones from `at`. The last typed word may be only the start of one. */
function read(want: string[], t: string[], at: number, typo: boolean): Step | null {
  let cost = WHOLE;
  for (const w of want) {
    if (at >= t.length) return { at, cost: Math.max(cost, PART) };
    const x = t[at], last = at === t.length - 1;
    if (x === w || ALIAS[x] === w) { at++; continue; }
    if (last && (w.startsWith(x) || (ALIAS[w] ?? '').startsWith(x))) { at++; cost = Math.max(cost, PART); continue; }
    if (typo && x.length >= 4 && (lev(x, w, 1) <= 1 || (last && [0, 1, -1].some((d) => lev(x, w.slice(0, x.length + d), 1) <= 1)))) { at++; cost = TYPO; continue; }
    return null;
  }
  return { at, cost };
}

const isType = (x: string, type: string, last: boolean) => !!type && (x === type || TYPES[x] === type
  || (last && (type.startsWith(x) || Object.keys(TYPES).some((k) => TYPES[k] === type && k.startsWith(x)))));

/** How well the typed words fit this road, or null. Order: name, type, north or south, suburb; any of the last three may be left out. */
export function fit(t: string[], e: Entry, typo = false): number | null {
  let best: number | null = null;
  const take = (c: number) => { if (best === null || c < best) best = c; };
  const place = (at: number, cost: number) => {
    if (at === t.length) return take(cost);
    const p = read(e.loc, t, at, typo);
    if (p && p.at === t.length) take(Math.max(cost, p.cost === TYPO ? TYPO : WHOLE));
  };
  const side = (at: number, cost: number) => {
    place(at, cost);
    const x = t[at], s = e.road.sfx;
    if (x && s && (x === s || SUFFIX[x] === s || (at === t.length - 1 && s.startsWith(x)))) place(at + 1, cost);
  };
  for (let from = 0; from < e.name.length; from++) {
    const n = read(e.name.slice(from), t, 0, typo);
    if (!n) continue;
    // Starting part way through a name ("Portarlington" for Geelong-Portarlington) is a part match, but "The" is often left off.
    const cost = Math.max(n.cost, from === 0 || (from === 1 && e.name[0] === 'THE') ? WHOLE : PART);
    side(n.at, cost);
    if (n.at < t.length) {
      const x = t[n.at];
      if (isType(x, e.road.type, n.at === t.length - 1)) side(n.at + 1, cost);
      else if (TYPES[x] || FULL.has(x)) side(n.at + 1, Math.max(cost, WRONG_TYPE));
    }
  }
  return best;
}

/** The typed words are a suburb, or the start of one. */
export function fitPlace(t: string[], loc: string[], typo = false): number | null {
  const p = read(loc, t, 0, typo);
  return p && p.at === t.length ? p.cost : null;
}
