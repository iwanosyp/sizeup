// Turn typed or pasted Victorian address text into a point, offline, from Vicmap
// Address and Vicmap roads (spike S10). Pure: the index is filled by the caller
// (addressPack.ts reads it from the area's SQLite pack).

export type Pt = { lon: number; lat: number };
export type Addr = { n1: number; n2: number; sfx: string; unit: string; rural: boolean; p: Pt; id: string };
/** place: a named place from Vicmap Features of Interest (D61), such as a fire station or school. */
export type Level = 'address' | 'nearby number' | 'cross street' | 'road' | 'locality' | 'place' | 'none';
export type Match = {
  level: Level;
  point: Pt | null;
  label: string;
  /** How the point was found, for the card. */
  how: string;
  /** Other places that fit just as well, as text to locate again ("Also fits"). */
  others: string[];
  /** Read out of other words, such as a whole page put in the address field. */
  fromText?: boolean;
  /** Which address data it came from, and its date. */
  source?: string;
};

export const TYPES: Record<string, string> = {
  RD: 'ROAD', ST: 'STREET', AV: 'AVENUE', AVE: 'AVENUE', CT: 'COURT', CRT: 'COURT', DR: 'DRIVE', DVE: 'DRIVE',
  HWY: 'HIGHWAY', LN: 'LANE', PDE: 'PARADE', CR: 'CRESCENT', CRES: 'CRESCENT', CRS: 'CRESCENT', PL: 'PLACE',
  TCE: 'TERRACE', GR: 'GROVE', GRV: 'GROVE', BVD: 'BOULEVARD', BLVD: 'BOULEVARD', CL: 'CLOSE', TRK: 'TRACK',
  ESP: 'ESPLANADE', CCT: 'CIRCUIT', SQ: 'SQUARE', WY: 'WAY', HTS: 'HEIGHTS', PKWY: 'PARKWAY', FWY: 'FREEWAY',
  RDG: 'RIDGE', RTT: 'RETREAT', VW: 'VIEW', WK: 'WALK', BND: 'BEND', PROM: 'PROMENADE', LOOP: 'LOOP', STRP: 'STRIP',
};
export const SUFFIX: Record<string, string> = { N: 'NORTH', S: 'SOUTH', E: 'EAST', W: 'WEST' };
export const FULL = new Set(Object.values(TYPES).concat(['ROAD', 'STREET', 'WAY', 'RISE', 'GLEN', 'MEWS', 'CHASE', 'OUTLOOK', 'GARDENS', 'LINK', 'ROW', 'RUN', 'ALLEY', 'COVE', 'GATE', 'TRAIL', 'NOOK', 'ROUTE', 'BRACE', 'BOARDWALK', 'ENTRANCE', 'GREEN', 'HILL', 'KEY', 'PASS', 'QUAY', 'REACH', 'VISTA', 'WATERS', 'WYND', 'CRESCENT', 'TRACK']));

export function norm(s: string): string {
  return s.toUpperCase().replace(/[’']/g, '').replace(/[^A-Z0-9/&\-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Edit distance, counting a swap of two letters as one edit (Damerau). Stops early past max. */
export function lev(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let best = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      best = Math.min(best, d[i][j]);
    }
    if (best > max) return max + 1;
  }
  return d[a.length][b.length];
}

export type Road = { name: string; type: string; sfx: string; loc: string };
export const roadKey = (r: Road) => `${r.name}|${r.type}|${r.sfx}|${r.loc}`;

/** Everything the matcher needs, built once from the pack. */
export class Index {
  addrs = new Map<string, Addr[]>(); // roadKey -> addresses, sorted by number
  lines = new Map<string, Pt[][]>(); // name|type|sfx -> road lines (all localities)
  lineLocs = new Map<string, Map<string, Pt[][]>>(); // name|type|sfx -> locality -> lines
  locs = new Map<string, { c: Pt; bbox: [number, number, number, number] }>();
  roadsByName = new Map<string, Road[]>(); // name -> roads (with locality)
  locNames: string[] = [];

  addAddress(r: Road, a: Addr) {
    const k = roadKey(r);
    let l = this.addrs.get(k);
    if (!l) {
      this.addrs.set(k, (l = []));
      this.addRoad(r);
    }
    l.push(a);
  }

  addRoad(r: Road) {
    const byName = this.roadsByName.get(r.name) ?? [];
    if (!byName.some((x) => roadKey(x) === roadKey(r))) byName.push(r);
    this.roadsByName.set(r.name, byName);
  }

  addLine(name: string, type: string, sfx: string, locs: string[], line: Pt[]) {
    const k = `${name}|${type}|${sfx}`;
    const all = this.lines.get(k) ?? [];
    all.push(line);
    this.lines.set(k, all);
    const m = this.lineLocs.get(k) ?? new Map<string, Pt[][]>();
    for (const loc of new Set(locs.filter(Boolean))) {
      const l = m.get(loc) ?? [];
      l.push(line);
      m.set(loc, l);
      this.addRoad({ name, type, sfx, loc });
    }
    this.lineLocs.set(k, m);
  }

  /** Normalised name ("NEWTOWN GEELONG") -> Vicmap name ("NEWTOWN (GEELONG)"). */
  locKey = new Map<string, string>();
  addLocality(name: string, c: Pt, bbox: [number, number, number, number]) {
    this.locs.set(name, { c, bbox });
    this.locKey.set(norm(name), name);
  }

  done() {
    for (const l of this.addrs.values()) l.sort((a, b) => a.n1 - b.n1 || a.sfx.localeCompare(b.sfx));
    this.locNames = [...this.locKey.keys()].sort((a, b) => b.length - a.length);
  }
}

/**
 * The address part of a page in SAS's layout (spike S19), or null when the text isn't one:
 * "ALERT <area> <event code> <what was reported> <address> /<cross> //<cross> M <map page> (<grid>) <units>".
 * Nothing marks where the address starts, so the words before it stay on. The area's digits and
 * the units go, because they read as street numbers and hide the suburb.
 */
export function readPage(text: string): { text: string; assemble: boolean } | null {
  const flat = text.replace(/\s+/g, ' ').trim();
  const alert = /(?:^| )ALERT (.*)$/i.exec(flat);
  const MAP = / (?:M|SVC) \d{1,4} [A-Z]{1,2}\d{1,2}\b.*$/i;
  if (!alert) return null;
  let s = alert[1];
  // The end may be trimmed part way through the map page.
  s = MAP.test(s) ? s.replace(MAP, '') : s.replace(/ (?:M|SVC)(?: \d{0,4}(?: [A-Z]{0,2}\d{0,2})?)?(?:\.{2,}|…)?$/i, '');
  // A strike team's page gives where to meet, after a list of trucks.
  const meet = /\bASSEMBLE AT (.*)$/i.exec(s);
  if (meet) return { text: meet[1], assemble: true };
  s = s.replace(/^(?:[A-Z]{0,5}\d{1,5} )?(?:[A-Z&]{2,5}C\d )?(?:\* ?)?/i, '');
  return { text: s, assemble: false };
}

/**
 * A map book's page and square, "VICROADS 455 D3", "SVC 6432 B7" or "M 228 C5": Sizeup can't read one, and its
 * letters must not be taken for a road ("D Road"). A page has its own cut in readPage.
 */
const MAP_REF = /\b(?:VIC\s?ROADS|MELWAYS?|MEL|SVC|MAP|M)\b\.?(?:\s+(?:MAP|REF|PAGE|P)\b\.?)*\s*\d{1,4}[\s,]+[A-Z]{1,2}\d{1,2}\b/gi;
export const withoutMapRef = (text: string) => (readPage(text) ? text : text.replace(MAP_REF, ' ').replace(/[ \t]{2,}/g, ' ').trim());

/** "CNR A RD/B RD SUBURB" -> "A RD & B RD SUBURB", and "A RD CNR B RD SUBURB" the same. */
function corner(text: string): string {
  const m = /^(.*?)\b(?:cnr\b\.?|corner of\b|corner\b)\s*(.*)$/is.exec(text);
  if (!m) return text;
  const two = m[2].replace(/([^\s\/])\/(?=[^\s\/])|\s+and\s+/i, '$1 & ');
  if (two.includes('&')) return two;
  // "A RD CNR B RD SUBURB": the suburb is for both roads.
  return m[1].trim() && !m[2].includes('/') ? `${m[1]} & ${m[2]}` : text;
}

export type Parsed = {
  unit: string; n1: number | null; n2: number | null; sfx: string;
  name: string; type: string; rsfx: string; loc: string; cross: string[];
};

export function words(s: string) { return s.split(' ').filter(Boolean); }

/** Find a locality at the end of the text (allowing one typo and a trailing postcode). */
function takeLocality(idx: Index, w: string[]): { loc: string; rest: string[]; exact: boolean } {
  while (w.length && /^\d{4}$/.test(w[w.length - 1])) w = w.slice(0, -1);
  if (w.length && /^VIC(TORIA)?$/.test(w[w.length - 1])) w = w.slice(0, -1);
  for (let n = Math.min(4, w.length - 1); n >= 1; n--) {
    const tail = w.slice(-n).join(' ');
    const hit = idx.locKey.get(tail);
    if (hit) return { loc: hit, rest: w.slice(0, -n), exact: true };
  }
  for (let n = Math.min(4, w.length - 1); n >= 1; n--) {
    const tail = w.slice(-n).join(' ');
    if (tail.length < 5) continue;
    const hit = idx.locNames.find((l) => Math.abs(l.length - tail.length) <= 1 && lev(l, tail, 1) <= 1);
    if (hit) return { loc: idx.locKey.get(hit)!, rest: w.slice(0, -n), exact: false };
  }
  return { loc: '', rest: w, exact: false };
}

/** Road name and type from words like ["PORTARLINGTON", "RD"]. */
export function takeRoad(w: string[]): { name: string; type: string; rsfx: string } {
  let rsfx = '';
  if (w.length > 1 && (SUFFIX[w[w.length - 1]] || Object.values(SUFFIX).includes(w[w.length - 1]))) {
    rsfx = SUFFIX[w[w.length - 1]] ?? w[w.length - 1];
    w = w.slice(0, -1);
  }
  const last = w[w.length - 1] ?? '';
  const type = TYPES[last] ?? (FULL.has(last) ? last : '');
  const name = (type && w.length > 1 ? w.slice(0, -1) : w).join(' ').replace(/^ST /, 'SAINT ');
  return { name, type, rsfx };
}

export type Num = { unit: string; n1: number | null; n2: number | null; sfx: string };

/** The unit and street number at the front of normalised text, and what is left. */
export function takeNumber(text: string): Num & { rest: string } {
  let s = text.replace(/\b(LOT|RMB|RSD|CMB)\s+\d+\w*\b/g, ' ').replace(/\s+/g, ' ').trim();
  let unit = '';
  const u = s.match(/^(?:(?:UNIT|U|FLAT|APT|SHOP)\s*)?(\d+\w?)\s*\/\s*(?=\d)/)
    ?? s.match(/^(?:UNIT|U|FLAT|APT|SHOP)\s*(\d+\w?)\s+(?=\d)/);
  if (u) { unit = u[1]; s = s.slice(u[0].length); }
  s = s.replace(/^(?:UNIT|U|FLAT|APT)\s*\d+\w?\s+/, '');
  let n1: number | null = null, n2: number | null = null, sfx = '';
  const m = s.match(/^(\d+)([A-Z]?)(?:\s*-\s*(\d+)[A-Z]?)?\s+/);
  if (m) { n1 = +m[1]; sfx = m[2]; n2 = m[3] ? +m[3] : null; s = s.slice(m[0].length); }
  return { unit, n1, n2, sfx, rest: s };
}

export function parse(idx: Index, text: string): Parsed {
  let s = norm(corner(text).replace(/\bcnr\b|\bcorner of\b|\bcorner\b/gi, ' / '));
  // SAS style cross streets: "12 SMITH ST GEELONG /JONES ST //BROWN ST"
  const parts = s.split(/\s*\/\/?\s*(?=[A-Z])/);
  s = parts[0];
  const crossRaw = parts.slice(1).map((p) => p.replace(/\s*&\s*/g, ' ').trim()).filter(Boolean);
  const { unit, n1, n2, sfx, rest: after } = takeNumber(s);
  s = after;
  const { loc, rest } = takeLocality(idx, words(s));
  // "SMITH ST & JONES RD DRYSDALE": a cross street joined with &
  const amp = rest.join(' ').split(/\s*&\s*/);
  const road = takeRoad(words(amp[0]));
  return { unit, n1, n2, sfx, ...road, loc, cross: [...amp.slice(1), ...crossRaw] };
}

export function roadsFor(idx: Index, name: string, type: string, rsfx: string, loc: string, fuzzy = true): { roads: Road[]; how: string[] } {
  const how: string[] = [];
  const tries: [string, (r: Road) => boolean][] = [];
  const same = (r: Road) => !loc || r.loc === loc;
  tries.push(['', (r) => r.name === name && (!type || r.type === type) && (!rsfx || r.sfx === rsfx) && same(r)]);
  tries.push(['road type differs', (r) => r.name === name && same(r)]);
  // "THE LOOP", "THE ESPLANADE": Vicmap keeps the whole thing as the name, with no type.
  const whole = type ? `${name} ${type}` : name;
  tries.push(['', (r) => r.name === whole && !r.type && same(r)]);
  // A road type not in the list ("SUNSET STRIP", "JELLY JUNCTION"): the last word may be the type.
  const lastSp = whole.lastIndexOf(' ');
  const [head, tail] = lastSp > 0 ? [whole.slice(0, lastSp), whole.slice(lastSp + 1)] : ['', ''];
  if (head) tries.push(['', (r) => r.name === head && r.type === tail && same(r)]);
  for (const [why, ok] of tries) {
    const hit = [...new Set([name, whole, head].filter(Boolean))].flatMap((n) => idx.roadsByName.get(n) ?? []).filter(ok);
    if (hit.length) { if (why) how.push(why); return { roads: hit, how }; }
  }
  if (!fuzzy) return { roads: [], how };
  // Spelling: any road name one or two letters off (two only for long names), in the locality if given.
  const max = name.length >= 8 ? 2 : 1;
  let best: Road[] = [], bestD = max + 1;
  for (const [n, rs] of idx.roadsByName) {
    if (Math.abs(n.length - name.length) > max) continue;
    const d = lev(n, name, max);
    if (d > bestD || d > max) continue;
    const ok = rs.filter((r) => same(r) && (!type || r.type === type));
    const ok2 = ok.length ? ok : rs.filter(same);
    if (!ok2.length) continue;
    if (d < bestD) { best = []; bestD = d; }
    best.push(...ok2);
  }
  if (best.length) how.push(`road name spelt "${name}"`);
  return { roads: best, how };
}

export function dist(a: Pt, b: Pt) {
  const k = Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180);
  return Math.hypot((a.lon - b.lon) * k, a.lat - b.lat) * 111320;
}

function nearestOnLine(line: Pt[], p: Pt): { pt: Pt; d: number } {
  let best = { pt: line[0], d: Infinity };
  const k = Math.cos(p.lat * Math.PI / 180);
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1];
    const dx = (b.lon - a.lon) * k, dy = b.lat - a.lat;
    const t = Math.max(0, Math.min(1, (((p.lon - a.lon) * k) * dx + (p.lat - a.lat) * dy) / (dx * dx + dy * dy || 1)));
    const q = { lon: a.lon + (b.lon - a.lon) * t, lat: a.lat + (b.lat - a.lat) * t };
    const d = dist(p, q);
    if (d < best.d) best = { pt: q, d };
  }
  return best;
}

function linesFor(idx: Index, r: Road): Pt[][] {
  return idx.lineLocs.get(`${r.name}|${r.type}|${r.sfx}`)?.get(r.loc) ?? [];
}

export function roadMiddle(idx: Index, r: Road): Pt | null {
  const lines = linesFor(idx, r);
  const pts = lines.flat();
  if (pts.length) {
    const c = { lon: pts.reduce((s, p) => s + p.lon, 0) / pts.length, lat: pts.reduce((s, p) => s + p.lat, 0) / pts.length };
    let best: { pt: Pt; d: number } | null = null;
    for (const l of lines) { const n = nearestOnLine(l, c); if (!best || n.d < best.d) best = n; }
    return best!.pt;
  }
  const as = idx.addrs.get(roadKey(r));
  return as?.length ? as[Math.floor(as.length / 2)].p : null;
}

/** Could these lines come within about 200 m of each other? A quick look before the slow one. */
function nearby(a: Pt[][], b: Pt[][]): boolean {
  const box = (ls: Pt[][]) => {
    const r = [Infinity, Infinity, -Infinity, -Infinity];
    for (const l of ls) for (const p of l) { r[0] = Math.min(r[0], p.lon); r[1] = Math.min(r[1], p.lat); r[2] = Math.max(r[2], p.lon); r[3] = Math.max(r[3], p.lat); }
    return r;
  };
  const x = box(a), y = box(b), m = 0.0025;
  return x[0] - m <= y[2] && y[0] - m <= x[2] && x[1] - m <= y[3] && y[1] - m <= x[3];
}

/** Where two roads meet (or come closest), within ~150 m. */
export function crossing(idx: Index, a: Road, b: Road): Pt | null {
  const la = linesFor(idx, a), lb = linesFor(idx, b);
  if (!nearby(la, lb)) return null;
  // Where two segments actually cross.
  for (const l1 of la) for (const l2 of lb) for (let i = 0; i + 1 < l1.length; i++) for (let j = 0; j + 1 < l2.length; j++) {
    const p = l1[i], r = { lon: l1[i + 1].lon - p.lon, lat: l1[i + 1].lat - p.lat };
    const q = l2[j], s2 = { lon: l2[j + 1].lon - q.lon, lat: l2[j + 1].lat - q.lat };
    const den = r.lon * s2.lat - r.lat * s2.lon;
    if (!den) continue;
    const t = ((q.lon - p.lon) * s2.lat - (q.lat - p.lat) * s2.lon) / den;
    const u = ((q.lon - p.lon) * r.lat - (q.lat - p.lat) * r.lon) / den;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return { lon: p.lon + r.lon * t, lat: p.lat + r.lat * t };
  }
  // Else where they come closest (a T junction that stops just short), within ~150 m.
  let best: { pt: Pt; d: number } | null = null;
  for (const [x, y] of [[la, lb], [lb, la]]) for (const l1 of x) for (const p of l1) for (const l2 of y) {
    const n = nearestOnLine(l2, p);
    if (!best || n.d < best.d) best = n;
  }
  return best && best.d < 150 ? best.pt : null;
}

export const label = (r: Road, n?: string) => `${n ? n + ' ' : ''}${r.name} ${r.type}${r.sfx ? ' ' + r.sfx : ''}, ${r.loc}`.replace(/  +/g, ' ').replace(' ,', ',');

/** How missing numbers are estimated (switches kept for the S10 evaluation). */
export const EST = { along: 'rural' as 'none' | 'rural' | 'all', parity: true, offset: true };

/** The nearest numbers either side of n on the same road, same side of the road (odd or even) first. */
function between(list: Addr[], n: number): { p: Pt; lo: Addr; hi: Addr | null; t: number } | null {
  const near = (xs: Addr[]) => {
    let lo: Addr | null = null, hi: Addr | null = null;
    for (const a of xs) {
      if (a.n1 <= n && (!lo || a.n1 > lo.n1)) lo = a;
      if (a.n1 >= n && (!hi || a.n1 < hi.n1)) hi = a;
    }
    return { lo, hi };
  };
  let { lo, hi } = near(list);
  if (EST.parity) {
    const same = near(list.filter((a) => a.n1 % 2 === n % 2));
    if (same.lo && same.hi) ({ lo, hi } = same);
  }
  if (lo && hi && hi.n1 !== lo.n1) {
    const t = (n - lo.n1) / (hi.n1 - lo.n1);
    return { p: { lon: lo.p.lon + (hi.p.lon - lo.p.lon) * t, lat: lo.p.lat + (hi.p.lat - lo.p.lat) * t }, lo, hi, t };
  }
  const one = lo ?? hi;
  return one ? { p: one.p, lo: one, hi: null, t: 0 } : null;
}

// ---- Along the road: the road's own lines as a small graph.
type Graph = { pts: Pt[]; adj: Map<number, [number, number][]> };

function project(a: Pt, b: Pt, p: Pt): { q: Pt; d: number } {
  const k = Math.cos(p.lat * Math.PI / 180);
  const dx = (b.lon - a.lon) * k, dy = b.lat - a.lat;
  const t = Math.max(0, Math.min(1, (((p.lon - a.lon) * k) * dx + (p.lat - a.lat) * dy) / (dx * dx + dy * dy || 1)));
  const q = { lon: a.lon + (b.lon - a.lon) * t, lat: a.lat + (b.lat - a.lat) * t };
  return { q, d: dist(p, q) };
}

function graph(lines: Pt[][]): Graph {
  const g: Graph = { pts: [], adj: new Map() };
  const ids = new Map<string, number>();
  const id = (p: Pt) => {
    const k = `${Math.round(p.lon * 1e6)},${Math.round(p.lat * 1e6)}`;
    let i = ids.get(k);
    if (i === undefined) { i = g.pts.length; g.pts.push(p); ids.set(k, i); g.adj.set(i, []); }
    return i;
  };
  for (const l of lines) for (let i = 0; i + 1 < l.length; i++) link(g, id(l[i]), id(l[i + 1]));
  return g;
}

function link(g: Graph, a: number, b: number) {
  if (a === b) return;
  const d = dist(g.pts[a], g.pts[b]);
  g.adj.get(a)!.push([b, d]);
  g.adj.get(b)!.push([a, d]);
}

/** Add p to the graph where it meets the road (within 250 m). */
function attach(g: Graph, p: Pt): number | null {
  let best: { a: number; b: number; q: Pt; d: number } | null = null;
  for (const [a, es] of g.adj) for (const [b] of es) {
    if (a > b) continue;
    const r = project(g.pts[a], g.pts[b], p);
    if (!best || r.d < best.d) best = { a, b, q: r.q, d: r.d };
  }
  if (!best || best.d > 250) return null;
  const i = g.pts.length;
  g.pts.push(best.q);
  g.adj.set(i, []);
  // Split the segment: a-b becomes a-i-b.
  g.adj.set(best.a, g.adj.get(best.a)!.filter(([v]) => v !== best!.b));
  g.adj.set(best.b, g.adj.get(best.b)!.filter(([v]) => v !== best!.a));
  link(g, i, best.a);
  link(g, i, best.b);
  return i;
}

function shortest(g: Graph, s: number, e: number): number[] | null {
  const d = new Map<number, number>([[s, 0]]), prev = new Map<number, number>(), done = new Set<number>();
  for (;;) {
    let u = -1, du = Infinity;
    for (const [k, v] of d) if (!done.has(k) && v < du) { u = k; du = v; }
    if (u < 0) return null;
    if (u === e) break;
    done.add(u);
    for (const [v, w] of g.adj.get(u)!) if (du + w < (d.get(v) ?? Infinity)) { d.set(v, du + w); prev.set(v, u); }
  }
  const path = [e];
  while (path[path.length - 1] !== s) path.push(prev.get(path[path.length - 1])!);
  return path.reverse();
}

const lenOf = (g: Graph, path: number[]) => path.slice(1).reduce((t, v, i) => t + dist(g.pts[path[i]], g.pts[v]), 0);

function walk(g: Graph, path: number[], metres: number): Pt {
  for (let i = 0; i + 1 < path.length; i++) {
    const a = g.pts[path[i]], b = g.pts[path[i + 1]], l = dist(a, b);
    if (metres <= l) { const t = l ? metres / l : 0; return { lon: a.lon + (b.lon - a.lon) * t, lat: a.lat + (b.lat - a.lat) * t }; }
    metres -= l;
  }
  return g.pts[path[path.length - 1]];
}

/** The offset from the road to an address point, as lon/lat differences. */
function offsetOf(g: Graph, node: number, p: Pt): Pt {
  const q = g.pts[node];
  return { lon: p.lon - q.lon, lat: p.lat - q.lat };
}

/** Fraction t of the way from a to b, measured along the road. */
function alongBetween(lines: Pt[][], a: Pt, b: Pt, t: number): Pt | null {
  const g = graph(lines);
  const s = attach(g, a), e = attach(g, b);
  if (s === null || e === null) return null;
  const path = shortest(g, s, e);
  if (!path) return null;
  const L = lenOf(g, path);
  if (L > 4 * dist(a, b) + 500) return null; // a long way round: probably the wrong branch
  const p = walk(g, path, t * L);
  if (!EST.offset) return p;
  const oa = offsetOf(g, s, a), ob = offsetOf(g, e, b);
  return { lon: p.lon + oa.lon + (ob.lon - oa.lon) * t, lat: p.lat + oa.lat + (ob.lat - oa.lat) * t };
}

/** Carry on past `from`, away from `prev`, for this many metres along the road. */
function alongBeyond(lines: Pt[][], from: Pt, prev: Pt, metres: number): Pt | null {
  const g = graph(lines);
  const s = attach(g, prev), e = attach(g, from);
  if (s === null || e === null) return null;
  const back = shortest(g, s, e);
  if (!back || back.length < 2) return null;
  let came = back[back.length - 2], at = e, left = metres;
  const seen = new Set<number>([at]);
  while (left > 0) {
    const h = g.pts[at], c = g.pts[came];
    const head = Math.atan2(h.lat - c.lat, h.lon - c.lon);
    let next = -1, w = 0, turn = Infinity;
    for (const [v, d] of g.adj.get(at)!) {
      if (v === came || seen.has(v)) continue;
      const n = g.pts[v], a = Math.abs(((Math.atan2(n.lat - h.lat, n.lon - h.lon) - head + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
      if (a < turn) { turn = a; next = v; w = d; }
    }
    if (next < 0) return null; // the road ends first: the number does not fit this road
    if (left <= w) {
      const n = g.pts[next], t = w ? left / w : 0;
      const p = { lon: h.lon + (n.lon - h.lon) * t, lat: h.lat + (n.lat - h.lat) * t };
      if (!EST.offset) return p;
      const o = offsetOf(g, e, from);
      return { lon: p.lon + o.lon, lat: p.lat + o.lat };
    }
    left -= w; came = at; at = next; seen.add(at);
  }
  return g.pts[at];
}

/** Several roads of the same name: nearest `near` (the member's area) first. */
function byNearness(idx: Index, roads: Road[], near?: Pt): Road[] {
  if (!near) return roads;
  const d = (r: Road) => { const c = idx.locs.get(r.loc)?.c; return c ? dist(c, near) : Infinity; };
  return [...roads].sort((a, b) => d(a) - d(b));
}

/** The same number further apart than this is two places, so the point has to be checked. */
const SAME_PLACE_M = 150;

/**
 * The address point for a number, from the addresses on one road (or null). `sure` is false
 * when the data has that number in places well apart: Vicmap does, up to 2.5 km on long roads.
 */
export function numberOn(list: Addr[], q: Num): { p: Pt; how: string; sure: boolean } | null {
  if (q.n1 === null) return null;
  const n = q.n1;
  let same = list.filter((a) => a.n1 === n && a.sfx === q.sfx);
  // Inside a range such as 10-14, on the same side of the road: 12 is there, 11 is across the street.
  if (!same.length && !q.sfx) same = list.filter((a) => a.n2 && a.n1 <= n && n <= a.n2 && ((n - a.n1) % 2 === 0 || (a.n2 - a.n1) % 2 !== 0));
  if (!same.length) return null;
  // With a unit, that unit; without one, the address with no unit (the street address), else any.
  const unit = q.unit ? same.filter((a) => a.unit === q.unit) : [];
  const street = same.filter((a) => !a.unit);
  const use = unit.length ? unit : street.length ? street : same;
  const spread = (l: Addr[]) => l.reduce((m, a) => Math.max(m, dist(a.p, use[0].p)), 0);
  const far = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);
  const apart = spread(use), site = spread(same);
  if (apart > SAME_PLACE_M) return { p: use[0].p, sure: false, how: `Number ${n}${q.sfx} is in the data in places ${far(apart)} apart. This is one of them` };
  const big = !unit.length && site > SAME_PLACE_M;
  const notes = [
    use[0].rural ? 'Address point, at the property entrance' : 'Address point',
    q.unit && !unit.length ? `Unit ${q.unit} is not in the data` : '',
    big ? `A big site: units are up to ${far(site)} from this point` : '',
  ];
  return { p: use[0].p, sure: !(big && q.unit), how: notes.filter(Boolean).join('. ') };
}

/** A guess at a number that has no point of its own, from its neighbours on the road. */
export function estimateOn(idx: Index, r: Road, q: Num): { p: Pt; how: string } | 'too far' | null {
  if (q.n1 === null) return null;
  const list = idx.addrs.get(roadKey(r)) ?? [];
  // 12A with only 12 in the data, or the other way round.
  const next = list.find((a) => a.n1 === q.n1);
  if (next) return { p: next.p, how: `No point for number ${q.n1}${q.sfx}: shown at ${next.n1}${next.sfx}` };
  const b = between(list, q.n1);
  if (!b) return null;
  const rural = b.lo.rural || !!b.hi?.rural;
  let along = false;
  const lines = linesFor(idx, r);
  if (lines.length && (EST.along === 'all' || (EST.along === 'rural' && rural))) {
    let p: Pt | null = null;
    if (b.hi) p = alongBetween(lines, b.lo.p, b.hi.p, b.t);
    else if (rural) {
      // One side only: rural numbers are distances, so walk on from the nearest number.
      const away = list.filter((a) => (q.n1! > b.lo.n1 ? a.n1 < b.lo.n1 : a.n1 > b.lo.n1));
      const prev = away.sort((x, y) => Math.abs(y.n1 - b.lo.n1) - Math.abs(x.n1 - b.lo.n1)).pop();
      if (prev) p = alongBeyond(lines, b.lo.p, prev.p, Math.abs(q.n1 - b.lo.n1) * 10);
    }
    if (p) { b.p = p; along = true; }
  }
  const gap = b.hi ? `between ${b.lo.n1} and ${b.hi.n1}` : `nearest is ${b.lo.n1}`;
  // Rural numbers are distances (number x 10 m), so a far-off neighbour is still a fair guess.
  const off = b.hi ? 0 : Math.abs(q.n1 - b.lo.n1) * (rural ? 10 : 7);
  if (off > 2000) return 'too far';
  return { p: b.p, how: `No point for number ${q.n1}: estimated ${gap}${along ? ', along the road' : ''}${rural ? ' (rural numbers, about 10 m per number)' : ''}` };
}

export function locate(idx: Index, text: string, near?: Pt): Match {
  const q = parse(idx, text);
  const none: Match = { level: 'none', point: null, label: '', how: 'No road or suburb recognised.', others: [] };
  if (!q.name && !q.loc) return none;
  let { roads, how } = q.name ? roadsFor(idx, q.name, q.type, q.rsfx, q.loc) : { roads: [] as Road[], how: [] as string[] };
  // Other words in front of the road ("STRUCTURE FIRE JETTY RD"): drop them, exact names only.
  const nw = words(q.name);
  for (let k = 1; !roads.length && k < nw.length; k++) {
    const r = roadsFor(idx, nw.slice(k).join(' '), q.type, q.rsfx, q.loc, false);
    // A number in front of those words is not the street number ("8 CARS JETTY RD").
    if (r.roads.length) { ({ roads, how } = r); q.n1 = null; }
  }
  // "BELLARINE HWY & JETTY RD DRYSDALE": the locality may be only the cross street's. With a
  // cross street, the first road may be anywhere; the crossing decides (below).
  const outside = !roads.length && q.cross.length > 0 && !!q.name && !!q.loc;
  if (!roads.length && q.cross.length && q.name) ({ roads, how } = roadsFor(idx, q.name, q.type, q.rsfx, ''));
  if (!roads.length) {
    if (q.loc) {
      const l = idx.locs.get(q.loc)!;
      return { level: 'locality', point: l.c, label: q.loc, how: q.name ? `No ${q.name} ${q.type} found in ${q.loc}: centre of the suburb.` : 'Centre of the suburb.', others: [] };
    }
    return none;
  }
  roads = byNearness(idx, roads, near);
  const locs = [...new Set(roads.map((r) => r.loc))];
  const n = q.n1 !== null ? `${q.unit ? q.unit + '/' : ''}${q.n1}${q.sfx}` : '';
  // The other places, and the words saying which was picked, from the road that matched (R4):
  // the number may be on the second or third place's road, not the nearest's.
  const othersBut = (pick: Road) => (locs.length > 1 ? roads.filter((r) => r.loc !== pick.loc).filter((r, i, all) => all.findIndex((o) => o.loc === r.loc) === i).map((r) => label(r, n)) : []);
  const picked = (pick: Road) => (locs.length > 1 ? [`${locs.length} places have this road; picked ${pick.loc}${pick === roads[0] && near ? ', the nearest your area' : pick === roads[0] ? '' : ', where the number is'}`] : []);
  const tellFor = (pick: Road) => (s: string) => [s, ...how, ...picked(pick)].join('. ') + '.';
  const others = othersBut(roads[0]);
  const tell = tellFor(roads[0]);

  // 1. The exact address, or 2. a nearby number on the same road.
  if (q.n1 !== null) {
    for (const r of roads) {
      const hit = numberOn(idx.addrs.get(roadKey(r)) ?? [], q);
      if (hit) return { level: hit.sure ? 'address' : 'nearby number', point: hit.p, label: label(r, n), how: tellFor(r)(hit.how), others: othersBut(r) };
    }
    // An estimate on any of the places' roads: one too far from its numbers doesn't stop the rest.
    for (const r of roads) {
      const e = estimateOn(idx, r, q);
      if (e && e !== 'too far') return { level: 'nearby number', point: e.p, label: label(r, n), how: tellFor(r)(e.how), others: othersBut(r) };
    }
  }
  // 3. Cross street: where the two roads meet. Roads in the locality first, then any with the
  // same names; of several crossings, the one nearest the locality's centre.
  if (q.cross.length) {
    const centre = q.loc ? idx.locs.get(q.loc)?.c : undefined;
    const mains = [roads, roads.length ? roadsFor(idx, roads[0].name, roads[0].type, roads[0].sfx, '', false).roads : []];
    for (const c of q.cross) {
      const cr = takeRoad(words(c));
      const xs = roadsFor(idx, cr.name, cr.type, cr.rsfx, '').roads;
      for (const ms of mains) {
        let best: { p: Pt; r: Road; x: Road; d: number } | null = null;
        for (const r of ms) for (const x of xs) {
          if (r.name === x.name && r.type === x.type) continue;
          const p = crossing(idx, r, x);
          if (!p) continue;
          const d = centre ? dist(p, centre) : 0;
          if (!best || d < best.d) best = { p, r, x, d };
        }
        if (best) {
          const where = best.r.loc !== q.loc && best.x.loc !== q.loc && q.loc ? ` (in ${best.r.loc}, not ${q.loc})` : '';
          return { level: 'cross street', point: best.p, label: `${label(best.r).replace(/, [^,]*$/, '')} and ${best.x.name} ${best.x.type}, ${best.r.loc}`, how: tell(`Where the cross street meets the road${where}`), others: [] };
        }
      }
    }
  }
  if (outside) {
    const l = idx.locs.get(q.loc);
    if (l) return { level: 'locality', point: l.c, label: q.loc, how: `${q.name} ${q.type} isn't in ${q.loc} and doesn't meet the cross street: centre of the suburb.`.replace(/  +/g, ' '), others: [] };
  }
  // 4. The road.
  const p = roadMiddle(idx, roads[0]);
  if (p) return { level: 'road', point: p, label: label(roads[0]), how: tell(q.n1 !== null ? `Number ${q.n1} not found on this road: middle of the road` : 'No number: middle of the road in the suburb'), others };
  return none;
}
