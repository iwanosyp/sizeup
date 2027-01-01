/**
 * DTP Unplanned Disruptions - Road (v3) to the app's closures snapshot (roadmap N5,
 * spike S9). Pure, so it runs under Node tests as well as on the Worker.
 * Field names are from DTP's v3 OpenAPI file; no live response has been seen yet
 * (needs a Data Exchange Platform key).
 */

export const FEED = "https://api.opendata.transport.vic.gov.au/api/opendata/roads/disruptions/unplanned/v3";
export const SOURCE = "Department of Transport and Planning, Unplanned Disruptions - Road (CC BY 4.0)";
/** DTP allows 20 calls a minute; a run takes at most this many pages. */
export const MAX_PAGES = 10;
export const PAGE_SIZE = 500;

type Geometry =
	| { type: "Point"; coordinates: number[] }
	| { type: "MultiPoint" | "LineString"; coordinates: number[][] }
	| { type: "MultiLineString" | "Polygon"; coordinates: number[][][] }
	| { type: "MultiPolygon"; coordinates: number[][][][] };
type Props = {
	id?: string; eventId?: string; impactId?: string; eventLocationStatus?: string; status?: string;
	closedRoadName?: string; declaredRoadName?: string; eventType?: string; eventSubType?: string;
	impact?: { direction?: string; impactType?: string }; description?: string; lastUpdated?: string;
	reference?: { localRoadName?: string; startIntersectionLocality?: string };
};
export type Feature = { type: "Feature"; geometry: Geometry | null; properties: Props };
export type Page = { meta?: { total_pages?: number; page?: number }; data?: { features?: Feature[] } };

export type Closure = {
	id: string; road: string | null; type: string | null; subtype: string | null; status: string | null;
	impact: string | null; direction?: string; description: string | null; updated: string | null; at: [number, number][];
};
export type Snapshot = { format: 1; fetched: number; source: string; items: Closure[] };

const r5 = (v: number) => Math.round(v * 1e5) / 1e5;
/** A length of road keeps at most this many points: enough to say how near it passes. */
const MAX_POINTS = 40;

function flatten(c: unknown, out: number[][]): void {
	if (!Array.isArray(c) || !c.length) return;
	if (typeof c[0] === "number") { out.push(c as number[]); return; }
	for (const x of c) flatten(x, out);
}

function points(g: Geometry | null): [number, number][] {
	if (!g) return [];
	const cs: number[][] = [];
	flatten(g.coordinates, cs);
	const step = Math.max(1, Math.ceil(cs.length / MAX_POINTS));
	const out = cs.filter((_, i) => i % step === 0 || i === cs.length - 1).filter((c) => Number.isFinite(c[0]) && Number.isFinite(c[1]));
	return out.map((c) => [r5(c[0]), r5(c[1])]);
}

const clean = (s: string | undefined | null) => (s && s.trim() ? s.trim().replace(/\s+/g, " ").slice(0, 400) : null);

export function toClosure(f: Feature): Closure | null {
	const p = f.properties ?? {};
	const id = p.id ?? (p.eventId ? `${p.eventId}:${p.impactId ?? ""}` : null);
	const at = points(f.geometry), direction = clean(p.impact?.direction);
	if (!id || !at.length) return null;
	return {
		id: String(id),
		road: clean(p.closedRoadName) ?? clean(p.declaredRoadName) ?? clean(p.reference?.localRoadName),
		type: clean(p.eventType), subtype: clean(p.eventSubType),
		status: clean(p.eventLocationStatus) ?? clean(p.status),
		impact: clean(p.impact?.impactType), ...(direction && { direction }), description: clean(p.description), updated: clean(p.lastUpdated),
		at,
	};
}

/** All pages to one snapshot, Inactive records left out, in a stable order. */
export function snapshot(pages: Page[], fetched: number): Snapshot {
	const seen = new Map<string, Closure>();
	for (const pg of pages) for (const f of pg.data?.features ?? []) {
		const c = toClosure(f);
		if (c && c.status !== "Inactive") seen.set(c.id, c);
	}
	return { format: 1, fetched, source: SOURCE, items: [...seen.values()].sort((a, b) => a.id.localeCompare(b.id)) };
}

/** The part of a snapshot that changes when the closures do (not the fetch time). */
export const contentOf = (s: Snapshot) => JSON.stringify(s.items);
