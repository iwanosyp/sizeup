// Address search across the packs on the phone. Pure, so tests can run it.
import { type Match, readPage, withoutMapRef } from './address.ts';
import { readTyped } from './typeahead.ts';
import { type AddressPack, byRow, RANK, type Row } from './addressPack.ts';

/** An open address pack; `source` says which pack and how old, for the card. */
export type Opened = { district: string | null; pack: AddressPack; source?: string };

export const allLocalities = (all: Opened[]) => [...new Set(all.flatMap((o) => o.pack.localities()))].sort();

/**
 * Look for the job in every pack; the best match wins. On a tie the pack that has
 * the member's area comes first, so "nearest your area" still holds across districts.
 */
export async function searchPacks(all: Opened[], typed: string, area: string | null, exact = false): Promise<Match> {
  const text = withoutMapRef(typed);
  const home = area ? all.find((o) => o.pack.centre(area)) : undefined;
  const near = home && area ? home.pack.centre(area) : undefined;
  const order = home ? [home, ...all.filter((o) => o !== home)] : all;
  let best: Match | null = null;
  for (const o of order) {
    const m = exact ? await o.pack.locate(text, near) : await o.pack.find(text, near);
    if (!best || RANK[m.level] > RANK[best.level]) best = o.source ? { ...m, source: o.source } : m;
    if (best.level === 'address') break;
  }
  return best ?? { level: 'none', point: null, label: '', how: '', others: [] }; // no maps on the phone (D119)
}


/** The most rows shown. Past this the crew adds the suburb. */
export const SHOWN = 20;

/**
 * The list for what is typed so far, from every pack. The same street in two suburbs is
 * always two rows; the same street and suburb in two packs (a district's edge) is one.
 */
/** here: where the phone is, if known (D29). It comes before the member's area for the order. */
export async function suggestPacks(all: Opened[], typed: string, area: string | null, here?: { lat: number; lon: number } | null): Promise<Row[]> {
  const text = withoutMapRef(typed);
  if (!text) return [];
  const near = here ?? (area ? all.map((o) => o.pack.centre(area)).find(Boolean) : undefined);
  const rows = (await Promise.all(all.map(async (o) => (await o.pack.suggest(text, near)).map((r) => ({
    ...r, match: async () => { const m = await r.match(); return o.source ? { ...m, source: o.source } : m; },
  }))))).flat().sort(byRow);
  const seen = new Set<string>();
  const out: Row[] = [];
  for (const r of rows) {
    const k = `${r.street.replace(/^[\d/A-Z-]*\d[A-Z]? /, '')}|${r.suburb}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(r);
  }
  // A corner that isn't there stays not found: half of it would be the wrong place. The slashes
  // in a page are its cross streets, not a typed corner.
  if (out.length || text.trim().split(/\s+/).length < 3 || (!readPage(text) && readTyped(text).sides.length > 1)) return out;
  // Nothing fits as an address: it may be page text put in the field. Read it the way a paste is
  // read, and never call the answer exact, because the words around it were guessed at.
  const m = await searchPacks(all, text, area);
  if (!m.point || m.level === 'none' || m.level === 'locality') return out;
  const at = m.label.lastIndexOf(', ');
  return [{ key: 'text', kind: 'check', street: at < 0 ? m.label : m.label.slice(0, at), suburb: at < 0 ? '' : m.label.slice(at + 2), note: 'from your text', cost: 0, far: 0, match: async () => ({ ...m, fromText: true }) }];
}
