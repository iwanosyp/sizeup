// Spike S10: turn typed or pasted Victorian address text into a point, offline,
// from Vicmap Address and Vicmap roads. Pure: the index is built by the caller.

export type Pt = { lon: number; lat: number };
export type Addr = { n1: number; n2: number; sfx: string; unit: string; rural: boolean; p: Pt; id: string };
export type Level = 'address' | 'nearby number' | 'cross street' | 'road' | 'locality' | 'none';
export type Match = {
  level: Level;
  point: Pt | null;
  label: string;
  /** How the point was found, for the card. */
  how: string;
  /** Other places that fit just as well (for "Did you mean"). */
  others: string[];
};

const TYPES: Record<string, string> = {
  RD: 'ROAD', ST: 'STREET', AV: 'AVENUE', AVE: 'AVENUE', CT: 'COURT', CRT: 'COURT', DR: 'DRIVE', DVE: 'DRIVE',
  HWY: 'HIGHWAY', LN: 'LANE', PDE: 'PARADE', CR: 'CRESCENT', CRES: 'CRESCENT', CRS: 'CRESCENT', PL: 'PLACE',
  TCE: 'TERRACE', GR: 'GROVE', GRV: 'GROVE', BVD: 'BOULEVARD', BLVD: 'BOULEVARD', CL: 'CLOSE', TRK: 'TRACK',
  ESP: 'ESPLANADE', CCT: 'CIRCUIT', SQ: 'SQUARE', WY: 'WAY', HTS: 'HEIGHTS', PKWY: 'PARKWAY', FWY: 'FREEWAY',
  RDG: 'RIDGE', RTT: 'RETREAT', VW: 'VIEW', WK: 'WALK', BND: 'BEND', PROM: 'PROMENADE', LOOP: 'LOOP',
};
const SUFFIX: Record<string, string> = { N: 'NORTH', S: 'SOUTH', E: 'EAST', W: 'WEST' };
const FULL = new Set(Object.values(TYPES).concat(['ROAD', 'STREET', 'WAY', 'RISE', 'GLEN', 'MEWS', 'CHASE', 'OUTLOOK', 'GARDENS', 'LINK', 'ROW', 'RUN', 'ALLEY', 'COVE', 'GATE', 'TRAIL', 'NOOK', 'ROUTE', 'BRACE', 'BOARDWALK', 'ENTRANCE', 'GREEN', 'HILL', 'KEY', 'PASS', 'QUAY', 'REACH', 'VISTA', 'WATERS', 'WYND', 'CRESCENT', 'TRACK']));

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
const roadKey = (r: Road) => `${r.name}|${r.type}|${r.sfx}|${r.loc}`;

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
      const byName = this.roadsByName.get(r.name) ?? [];
      byName.push(r);
      this.roadsByName.set(r.name, byName);
    }
    l.push(a);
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
      const r = { name, type, sfx, loc };
      const byName = this.roadsByName.get(name) ?? [];
      if (!byName.some((x) => roadKey(x) === roadKey(r))) byName.push(r);
      this.roadsByName.set(name, byName);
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

type Parsed = {
  unit: string; n1: number | null; n2: number | null; sfx: string;
  name: string; type: string; rsfx: string; loc: string; cross: string[];
};

function words(s: string) { return s.split(' ').filter(Boolean); }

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
function takeRoad(w: string[]): { name: string; type: string; rsfx: string } {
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

export function parse(idx: Index, text: string): Parsed {
  let s = norm(text.replace(/\bcnr\b|\bcorner of\b|\bcorner\b/gi, ' / '));
  // SAS style cross streets: "12 SMITH ST GEELONG /JONES ST //BROWN ST"
  const parts = s.split(/\s*\/\/?\s*(?=[A-Z])/);
  s = parts[0];
  const crossRaw = parts.slice(1).map((p) => p.replace(/\s*&\s*/g, ' ').trim()).filter(Boolean);
  s = s.replace(/\b(LOT|RMB|RSD|CMB)\s+\d+\w*\b/g, ' ').replace(/\s+/g, ' ').trim();
  let unit = '';
  const u = s.match(/^(?:(?:UNIT|U|FLAT|APT|SHOP)\s*)?(\d+\w?)\s*\/\s*(?=\d)/);
  if (u) { unit = u[1]; s = s.slice(u[0].length); }
  s = s.replace(/^(?:UNIT|U|FLAT|APT)\s*\d+\w?\s+/, '');
  let n1: number | null = null, n2: number | null = null, sfx = '';
  const m = s.match(/^(\d+)([A-Z]?)(?:\s*-\s*(\d+)[A-Z]?)?\s+/);
  if (m) { n1 = +m[1]; sfx = m[2]; n2 = m[3] ? +m[3] : null; s = s.slice(m[0].length); }
  const { loc, rest } = takeLocality(idx, words(s));
  // "SMITH ST & JONES RD DRYSDALE": a cross street joined with &
  const amp = rest.join(' ').split(/\s*&\s*/);
  const road = takeRoad(words(amp[0]));
  return { unit, n1, n2, sfx, ...road, loc, cross: [...amp.slice(1), ...crossRaw] };
}

function roadsFor(idx: Index, name: string, type: string, rsfx: string, loc: string): { roads: Road[]; how: string[] } {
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

function dist(a: Pt, b: Pt) {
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

function roadMiddle(idx: Index, r: Road): Pt | null {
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

/** Where two roads meet (or come closest), within ~150 m. */
function crossing(idx: Index, a: Road, b: Road): Pt | null {
  const la = linesFor(idx, a), lb = linesFor(idx, b);
  let best: { pt: Pt; d: number } | null = null;
  for (const l1 of la) for (const p of l1) for (const l2 of lb) {
    const n = nearestOnLine(l2, p);
    if (!best || n.d < best.d) best = n;
  }
  return best && best.d < 150 ? best.pt : null;
}

const label = (r: Road, n?: string) => `${n ? n + ' ' : ''}${r.name} ${r.type}${r.sfx ? ' ' + r.sfx : ''}, ${r.loc}`.replace(/  +/g, ' ');

/** The number's point from the nearest numbers either side on the same road. */
function between(list: Addr[], n: number): { p: Pt; lo: Addr; hi: Addr | null } | null {
  let lo: Addr | null = null, hi: Addr | null = null;
  for (const a of list) {
    if (a.n1 <= n && (!lo || a.n1 > lo.n1)) lo = a;
    if (a.n1 >= n && (!hi || a.n1 < hi.n1)) hi = a;
  }
  if (lo && hi && hi.n1 !== lo.n1) {
    const t = (n - lo.n1) / (hi.n1 - lo.n1);
    return { p: { lon: lo.p.lon + (hi.p.lon - lo.p.lon) * t, lat: lo.p.lat + (hi.p.lat - lo.p.lat) * t }, lo, hi };
  }
  const one = lo ?? hi;
  return one ? { p: one.p, lo: one, hi: null } : null;
}

export function locate(idx: Index, text: string): Match {
  const q = parse(idx, text);
  const none: Match = { level: 'none', point: null, label: '', how: 'No road or locality recognised.', others: [] };
  if (!q.name && !q.loc) return none;
  const { roads, how } = q.name ? roadsFor(idx, q.name, q.type, q.rsfx, q.loc) : { roads: [], how: [] };
  if (!roads.length) {
    if (q.loc) {
      const l = idx.locs.get(q.loc)!;
      return { level: 'locality', point: l.c, label: q.loc, how: q.name ? `No ${q.name} ${q.type} found in ${q.loc}: centre of the locality.` : 'Centre of the locality.', others: [] };
    }
    return none;
  }
  const locs = [...new Set(roads.map((r) => r.loc))];
  const others = locs.length > 1 ? roads.slice(1).map((r) => label(r)) : [];
  if (locs.length > 1) how.push(`${locs.length} places have this road; picked ${roads[0].loc}`);
  const tell = (s: string) => [s, ...how].join('. ') + '.';

  // 1. The exact address, or 2. a nearby number on the same road.
  if (q.n1 !== null) {
    for (const r of roads) {
      const list = idx.addrs.get(roadKey(r)) ?? [];
      const exact = list.filter((a) => a.n1 === q.n1 && a.sfx === q.sfx);
      const same = exact.length ? exact : list.filter((a) => (a.n1 === q.n1 || (a.n2 && a.n1 <= q.n1! && q.n1! <= a.n2)) && (!q.sfx || a.sfx === q.sfx));
      // With a unit, that unit; without one, the address with no unit (the street address), else any.
      const hit = (q.unit ? same.find((a) => a.unit === q.unit) : same.find((a) => !a.unit)) ?? same[0]
        ?? list.find((a) => a.n1 === q.n1);
      if (hit) {
        const num = `${q.unit ? q.unit + '/' : ''}${q.n1}${q.sfx}`;
        return { level: 'address', point: hit.p, label: label(r, num), how: tell(hit.rural ? 'Address point, at the property entrance' : 'Address point'), others };
      }
    }
    for (const r of roads) {
      const list = idx.addrs.get(roadKey(r)) ?? [];
      const b = between(list, q.n1);
      if (!b) continue;
      const rural = b.lo.rural || !!b.hi?.rural;
      const gap = b.hi ? `between ${b.lo.n1} and ${b.hi.n1}` : `nearest is ${b.lo.n1}`;
      // Rural numbers are distances (number x 10 m), so a far-off neighbour is still a fair guess.
      const off = b.hi ? 0 : Math.abs(q.n1 - b.lo.n1) * (rural ? 10 : 7);
      if (off > 2000) break;
      return { level: 'nearby number', point: b.p, label: label(r, String(q.n1)), how: tell(`No point for number ${q.n1}: estimated ${gap}${rural ? ' (rural numbers, about 10 m per number)' : ''}`), others };
    }
  }
  // 3. Cross street.
  for (const c of q.cross) {
    const cr = takeRoad(words(c));
    const cands = roadsFor(idx, cr.name, cr.type, cr.rsfx, roads[0].loc).roads;
    for (const r of roads) for (const x of cands) {
      const p = crossing(idx, r, x);
      if (p) return { level: 'cross street', point: p, label: `${label(r)} at ${x.name} ${x.type}`, how: tell('Where the cross street meets the road'), others };
    }
  }
  // 4. The road.
  const p = roadMiddle(idx, roads[0]);
  if (p) return { level: 'road', point: p, label: label(roads[0]), how: tell(q.n1 !== null ? `Number ${q.n1} not found on this road: middle of the road` : 'No number: middle of the road in the locality'), others };
  return none;
}
