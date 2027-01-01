// The area's address pack (Vicmap Address, roads, localities; spike S10) and
// finding a job's address in it. Road names and localities are held in memory;
// addresses and road lines are read only for the roads a query could mean.
import { type Addr, crossing, dist, estimateOn, Index, label, locate, numberOn, parse, readPage, roadKey, roadMiddle, roadsFor, takeRoad, words, type Level, type Match, type Pt, type Road } from './address.ts';
import { enough, type Entry, entry, fit, fitPlace, placeWords, readTyped, TYPO, WRONG_TYPE } from './typeahead.ts';

export type Query = <T>(sql: string, params: (string | number)[]) => Promise<T[]>;

/** A road line stored as int32 microdegree deltas, little-endian. */
export function decodeLine(b: Uint8Array): Pt[] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const out: Pt[] = [];
  let x = 0, y = 0;
  for (let i = 0; i + 8 <= b.byteLength; i += 8) {
    x += v.getInt32(i, true);
    y += v.getInt32(i + 4, true);
    out.push({ lon: x / 1e6, lat: y / 1e6 });
  }
  return out;
}

export const RANK: Record<Level, number> = { address: 5, 'nearby number': 4, 'cross street': 3, road: 2, place: 2, locality: 1, none: 0 };

/** One line in the list under the address field. */
export type Row = {
  key: string;
  /** Only `address` is exact. Everything else needs its point checked. */
  kind: 'address' | 'check' | 'corner' | 'road' | 'place' | 'named';
  /** Upper case, as in the data. */
  street: string;
  suburb: string;
  /** Why it needs checking: "estimated", "in 2 places". */
  note: string | null;
  cost: number;
  /** Metres from the member's area, for the order. */
  far: number;
  /** The point for exactly this row. Never looks the words up again. */
  match: () => Promise<Match>;
};

const GROUP: Record<Row['kind'], number> = { address: 0, check: 1, corner: 1, road: 2, place: 2, named: 1 };
export const byRow = (a: Row, b: Row) => GROUP[a.kind] - GROUP[b.kind] || a.cost - b.cost || a.far - b.far || Number(a.kind === 'place') - Number(b.kind === 'place') || a.street.localeCompare(b.street) || a.suburb.localeCompare(b.suburb);

/** Most rows made for one search, and the most of them that are estimates or corners. */
const ROWS = 40, GUESSES = 10, CORNER_PAIRS = 60;

type AddressRow = { road: number; n1: number; n2: number; sfx: string | null; unit: string | null; rural: number; lon: number; lat: number };
const toAddr = (a: AddressRow): Addr => ({ n1: a.n1, n2: a.n2 ?? 0, sfx: a.sfx ?? '', unit: a.unit ?? '', rural: !!a.rural, p: { lon: a.lon / 1e6, lat: a.lat / 1e6 }, id: '' });

export class AddressPack {
  idx = new Index();
  private ids = new Map<string, number>();
  private byId = new Map<number, Road>();
  private loaded = new Set<number>();
  /** Roads by the first two letters of each word in their name, so a search looks at few of them. */
  private starts = new Map<string, Set<Entry>>();
  private entries: Entry[] = [];
  private locEntries: { loc: string; c: Pt; words: string[] }[] = [];

  private all: Query;
  constructor(all: Query) { this.all = all; }

  async init() {
    const locs = await this.all<{ id: number; name: string; lon: number | null; lat: number | null }>('SELECT id, name, lon, lat FROM locality', []);
    const locName = new Map<number, string>();
    for (const l of locs) {
      locName.set(l.id, l.name);
      if (l.lon != null && l.lat != null) {
        const c = { lon: l.lon / 1e6, lat: l.lat / 1e6 };
        this.idx.addLocality(l.name, c, [0, 0, 0, 0]);
        this.locEntries.push({ loc: l.name, c, words: placeWords(l.name) });
      }
    }
    const roads = await this.all<{ id: number; name: string; type: string; sfx: string; locality: number }>('SELECT id, name, type, sfx, locality FROM road', []);
    for (const r of roads) {
      const road: Road = { name: r.name, type: r.type ?? '', sfx: r.sfx ?? '', loc: locName.get(r.locality) ?? '' };
      this.ids.set(roadKey(road), r.id);
      this.byId.set(r.id, road);
      this.idx.addRoad(road);
      if (road.type === 'RAMP') continue; // never an address, and named after two other roads
      const e = entry(road);
      this.entries.push(e);
      for (const w of e.name) {
        const k = w.slice(0, 2);
        (this.starts.get(k) ?? this.starts.set(k, new Set()).get(k)!).add(e);
      }
    }
    this.idx.done();
    return this;
  }

  /** Read addresses and lines for these roads, if not read already. */
  private async load(roads: Road[]) {
    const want = [...new Set(roads.map((r) => this.ids.get(roadKey(r))).filter((id): id is number => id !== undefined && !this.loaded.has(id)))];
    if (!want.length) return;
    for (let i = 0; i < want.length; i += 500) {
      const ids = want.slice(i, i + 500);
      const marks = ids.map(() => '?').join(',');
      const addrs = await this.all<AddressRow>(`SELECT road, n1, n2, sfx, unit, rural, lon, lat FROM address WHERE road IN (${marks})`, ids);
      for (const a of addrs) this.idx.addAddress(this.byId.get(a.road)!, toAddr(a));
      const lines = await this.all<{ road: number; line: Uint8Array }>(`SELECT road, line FROM road_line WHERE road IN (${marks})`, ids);
      for (const l of lines) {
        const r = this.byId.get(l.road)!;
        this.idx.addLine(r.name, r.type, r.sfx, [r.loc], decodeLine(l.line));
      }
      ids.forEach((id) => this.loaded.add(id));
    }
    this.idx.done();
  }

  /** The roads a piece of text could mean, cross streets included. */
  private candidates(text: string): Road[] {
    const q = parse(this.idx, text);
    if (!q.name) return [];
    let main = roadsFor(this.idx, q.name, q.type, q.rsfx, q.loc).roads;
    const nw = words(q.name);
    for (let k = 1; !main.length && k < nw.length; k++) main = roadsFor(this.idx, nw.slice(k).join(' '), q.type, q.rsfx, q.loc, false).roads;
    // Cross streets in any locality, and with a cross street the first road anywhere too
    // (the locality may be the cross street's): crossings are only taken within ~150 m.
    const cross = q.cross.flatMap((c) => {
      const cr = takeRoad(words(c));
      return roadsFor(this.idx, cr.name, cr.type, cr.rsfx, '').roads;
    });
    const anyMain = q.cross.length ? roadsFor(this.idx, q.name, q.type, q.rsfx, '').roads : [];
    return [...main, ...cross, ...anyMain];
  }

  async locate(text: string, near?: Pt): Promise<Match> {
    await this.load(this.candidates(text));
    return locate(this.idx, text, near);
  }

  /** Roads that fit the typed words, closest fit first, then nearest. Loose fits only when there is nothing closer. */
  private fits(t: string[], near?: Pt): { e: Entry; cost: number; far: number }[] {
    const far = (loc: string) => { const c = this.idx.locs.get(loc)?.c; return near && c ? dist(c, near) : near ? Infinity : 0; };
    const look = (from: Iterable<Entry>, typo: boolean) => {
      const out: { e: Entry; cost: number; far: number }[] = [];
      for (const e of from) { const cost = fit(t, e, typo); if (cost !== null) out.push({ e, cost, far: far(e.road.loc) }); }
      return out;
    };
    const first = t[0];
    const keys = first === 'ST' ? ['ST', 'SA'] : first === 'MT' ? ['MT', 'MO'] : [first.slice(0, 2)];
    let hits = look(new Set(keys.flatMap((k) => [...(this.starts.get(k) ?? [])])), false);
    if (!hits.length) hits = look(this.entries, true);
    const close = hits.filter((h) => h.cost < WRONG_TYPE);
    if (close.length) hits = close;
    return hits.sort((a, b) => a.cost - b.cost || a.far - b.far || a.e.road.name.localeCompare(b.e.road.name) || a.e.road.loc.localeCompare(b.e.road.loc));
  }

  /** The list under the address field for what is typed so far. */
  async suggest(text: string, near?: Pt): Promise<Row[]> {
    const q = readTyped(text);
    if (!enough(q.sides[0])) return [];
    if (q.sides.length > 1) return enough(q.sides[1]) ? this.corners(q.sides[0], q.sides[1], near) : [];
    const hits = this.fits(q.sides[0], near);
    const num = q.n1 === null ? '' : `${q.unit ? q.unit + '/' : ''}${q.n1}${q.sfx}`;
    const row = (r: Road, kind: Row['kind'], cost: number, far: number, note: string | null, match: () => Promise<Match>): Row =>
      ({ key: `${kind}|${roadKey(r)}|${num}`, kind, street: label(r, kind === 'road' ? '' : num).replace(/, [^,]*$/, ''), suburb: r.loc, note, cost, far, match });
    const rows: Row[] = [];
    const left = new Set(hits);

    if (q.n1 !== null) {
      const ids = new Map(hits.slice(0, 400).map((h) => [this.ids.get(roadKey(h.e.road))!, h]));
      const found = new Map<number, Addr[]>();
      for (const a of await this.all<AddressRow>(
        `SELECT road, n1, n2, sfx, unit, rural, lon, lat FROM address WHERE road IN (${[...ids.keys()].map(() => '?').join(',')}) AND n1 <= ? AND (n1 = ? OR n2 >= ?)`,
        [...ids.keys(), q.n1, q.n1, q.n1])) (found.get(a.road) ?? found.set(a.road, []).get(a.road)!).push(toAddr(a));
      for (const [id, list] of found) {
        const h = ids.get(id)!, hit = numberOn(list, q);
        if (!hit) continue;
        const m: Match = { level: hit.sure ? 'address' : 'nearby number', point: hit.p, label: label(h.e.road, num), how: hit.how + '.', others: [] };
        rows.push(row(h.e.road, hit.sure ? 'address' : 'check', h.cost, near ? dist(hit.p, near) : 0, hit.sure ? null : 'more than one place', async () => m));
        left.delete(h);
      }
      const guess = [...left].slice(0, GUESSES);
      await this.load(guess.map((h) => h.e.road));
      for (const h of guess) {
        const r = h.e.road, e = estimateOn(this.idx, r, q);
        if (!e || e === 'too far') continue;
        const m: Match = { level: 'nearby number', point: e.p, label: label(r, num), how: e.how + '.', others: [] };
        rows.push(row(r, 'check', h.cost, h.far, 'estimated', async () => m));
        left.delete(h);
      }
    }
    // The road alone: no number typed, or a number that doesn't fit it.
    for (const h of [...left].slice(0, ROWS)) {
      const r = h.e.road;
      rows.push(row(r, 'road', h.cost, h.far, q.n1 === null ? null : `no number ${num}`, async () => {
        await this.load([r]);
        const p = roadMiddle(this.idx, r);
        return { level: p ? 'road' : 'none', point: p, label: label(r), how: q.n1 === null ? 'No number: middle of the road in the suburb.' : `Number ${num} not found on this road: middle of the road.`, others: [] };
      }));
    }
    if (q.n1 === null) for (const { loc, c, words: lw } of this.locEntries) {
      const cost = fitPlace(q.sides[0], lw);
      if (cost !== null) rows.push({ key: `place|${loc}`, kind: 'place', street: loc, suburb: '', note: null, cost, far: near ? dist(c, near) : 0,
        match: async () => ({ level: 'locality', point: c, label: loc, how: 'Centre of the suburb.', others: [] }) });
    }
    // A misspelt or wrong-type road only counts when nothing fits as typed.
    const close = rows.some((r) => r.cost < WRONG_TYPE) ? rows.filter((r) => r.cost < WRONG_TYPE) : rows.some((r) => r.cost < TYPO) ? rows.filter((r) => r.cost < TYPO) : rows;
    return close.sort(byRow).slice(0, ROWS);
  }

  /** Where two typed roads meet. */
  private async corners(a: string[], b: string[], near?: Pt): Promise<Row[]> {
    const as = this.fits(a, near), bs = this.fits(b, near);
    const pairs: { x: Road; y: Road; cost: number; far: number }[] = [];
    for (const x of as) for (const y of bs) {
      if (x.e.road.name === y.e.road.name && x.e.road.type === y.e.road.type) continue;
      const p = this.idx.locs.get(x.e.road.loc)?.c, q = this.idx.locs.get(y.e.road.loc)?.c;
      const apart = p && q ? dist(p, q) : Infinity;
      if (x.e.road.loc !== y.e.road.loc && apart > 10000) continue;
      pairs.push({ x: x.e.road, y: y.e.road, cost: Math.max(x.cost, y.cost), far: Math.min(x.far, y.far) + apart / 1000 });
    }
    pairs.sort((p, q) => p.cost - q.cost || p.far - q.far);
    const use = pairs.slice(0, CORNER_PAIRS);
    await this.load(use.flatMap((p) => [p.x, p.y]));
    const rows: (Row & { p: Pt })[] = [];
    const name = (r: Road) => label(r).replace(/, [^,]*$/, '');
    for (const { x, y, cost } of use) {
      const p = crossing(this.idx, x, y);
      // A road along a suburb's edge is in the data for both suburbs: one corner, one row.
      if (!p || rows.some((r) => r.street === `${name(x)} and ${name(y)}` && dist(r.p, p) < 60)) continue;
      const m: Match = { level: 'cross street', point: p, label: `${name(x)} and ${name(y)}, ${x.loc}`, how: 'Where the two roads meet.', others: [] };
      rows.push({ key: `corner|${roadKey(x)}|${roadKey(y)}`, kind: 'corner', street: `${name(x)} and ${name(y)}`, suburb: x.loc, note: null, cost, far: near ? dist(p, near) : 0, p, match: async () => m });
      if (rows.length >= GUESSES) break;
    }
    return rows.sort(byRow);
  }

  /** Locality names in the pack, for the "Your area" setting. */
  localities(): string[] {
    return [...this.idx.locs.keys()].sort();
  }

  /** The locality whose centre is nearest, within `within` metres, for "Near X" (N17 grid references). */
  nearestLocality(p: Pt, within = 20000): { name: string; m: number } | null {
    let best: { name: string; m: number } | null = null;
    for (const [name, l] of this.idx.locs) {
      const m = dist(l.c, p);
      if (m <= within && (!best || m < best.m)) best = { name, m };
    }
    return best;
  }

  centre(locality: string): Pt | undefined {
    return this.idx.locs.get(locality)?.c;
  }

  /** The best match anywhere in a job's text: each line, and the text from each number on. */
  async find(text: string, near?: Pt): Promise<Match> {
    const page = readPage(text);
    const flat = page?.text ?? text.replace(/\s+/g, ' ').trim();
    const tries = new Set<string>();
    // A page's lines are only where it was wrapped, so half of one could be another place.
    if (!page) for (const line of text.split(/\r?\n/)) if (line.trim()) tries.add(line.trim());
    const toks = flat.split(' ');
    toks.forEach((t, i) => { if (/^\d+[A-Za-z]?(-\d+)?$/.test(t) && tries.size < 20) tries.add(toks.slice(i).join(' ')); });
    tries.add(flat);
    let best: Match | null = null;
    for (const t of tries) {
      if (t.length > 300) continue;
      const m = await this.locate(t, near);
      if (!best || RANK[m.level] > RANK[best.level]) best = m;
      if (m.level === 'address') break;
    }
    if (best && page?.assemble && best.point) return { ...best, how: `The pager message says to assemble here. It is not where the fire is. ${best.how}` };
    return best ?? { level: 'none', point: null, label: '', how: 'No road or suburb recognised.', others: [] };
  }
}
