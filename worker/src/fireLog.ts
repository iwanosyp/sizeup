// A log of the fires in VicEmergency's feed, CFA's and DEECA's, every 15 minutes, to check the app's
// one fire, one row rule over several days before it goes on the card (`docs/data-points-plan.md` (not in the public copy) step 2).
// Only what the public feed already shows: points, ids, times, status, resources and size, and each
// burn area's id, name and box. Nothing from a phone. One file a day, fire-log/YYYY-MM-DD.json (UTC day).
export const OSOM_FEED = "https://emergency.vic.gov.au/public/osom-geojson.json";
export const LOG_EVERY_MS = 15 * 60_000;

export type LoggedFire = { org: string; id: string; kind: string; status: string; resources: number | null; size: string | null; lat: number; lon: number; created: string | null; updated: string | null; title: string | null };
export type LoggedArea = { id: string; name: string; box: [number, number, number, number] };
export type Snapshot = { t: number; fires: LoggedFire[]; areas?: LoggedArea[] };
type Env = { LIVE: R2Bucket; USER_AGENT: string };

type Feature = { properties?: Record<string, unknown>; geometry?: { type?: string; coordinates?: unknown } };

function boxOf(g: Feature["geometry"]): [number, number, number, number] | null {
	let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
	const walk = (v: unknown): void => {
		if (Array.isArray(v) && typeof v[0] === "number" && typeof v[1] === "number") {
			x0 = Math.min(x0, v[0]); x1 = Math.max(x1, v[0]); y0 = Math.min(y0, v[1]); y1 = Math.max(y1, v[1]);
		} else if (Array.isArray(v)) v.forEach(walk);
	};
	walk(g?.coordinates);
	return Number.isFinite(x0) ? [x0, y0, x1, y1].map((n) => Math.round(n * 1e5) / 1e5) as [number, number, number, number] : null;
}

/** The fires and burn areas in one read of the feed. Contact fields and the long text are never kept. */
export function snapshotOf(json: unknown, t: number): Snapshot {
	const fs = (json as { features?: Feature[] } | null)?.features;
	if (!Array.isArray(fs)) throw new Error("VicEmergency feed: no features");
	const fires: LoggedFire[] = [], areas: LoggedArea[] = [];
	const s = (v: unknown) => (v === null || v === undefined || v === "" ? null : String(v));
	for (const f of fs) {
		const p = f.properties ?? {};
		if (p.feedType === "burn-area") {
			const box = boxOf(f.geometry);
			if (box) areas.push({ id: String(p.id ?? ""), name: String(p.sourceTitle ?? p.name ?? ""), box });
			continue;
		}
		if (p.feedType !== "incident" || p.category1 !== "Fire" || (p.sourceOrg !== "VIC/CFA" && p.sourceOrg !== "VIC/DEECA")) continue;
		const c = f.geometry?.type === "Point" ? (f.geometry.coordinates as number[]) : null;
		if (!c || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) continue;
		const n = Number(p.resources);
		fires.push({ org: String(p.sourceOrg), id: String(p.sourceId ?? p.id ?? ""), kind: String(p.category2 ?? ""), status: String(p.status ?? ""),
			resources: Number.isFinite(n) ? n : null, size: s(p.size), lat: c[1], lon: c[0], created: s(p.created), updated: s(p.updated), title: s(p.sourceTitle) });
	}
	return { t, fires, areas };
}

/** Add a read to today's file when the last is 15 minutes old. The burn areas go in only when their ids change. */
export async function logFires(env: Env, now = Date.now(), fetchFn: typeof fetch = fetch): Promise<{ logged: boolean; fires?: number }> {
	const key = `fire-log/${new Date(now).toISOString().slice(0, 10)}.json`;
	const head = await env.LIVE.head?.(key);
	const lastT = Number(head?.customMetadata?.lastT);
	if (Number.isFinite(lastT) && now - lastT < LOG_EVERY_MS) return { logged: false };
	const old = await env.LIVE.get(key);
	const day = old ? ((await old.json()) as Snapshot[]) : [];
	if (day.length && now - day[day.length - 1].t < LOG_EVERY_MS) return { logged: false };
	const res = await fetchFn(OSOM_FEED, { headers: { Accept: "application/json", "User-Agent": env.USER_AGENT } });
	if (!res.ok) throw new Error(`VicEmergency feed HTTP ${res.status}`);
	const snap = snapshotOf(await res.json(), now);
	const lastAreas = [...day].reverse().find((x) => x.areas)?.areas;
	const ids = (a: LoggedArea[] | undefined) => (a ?? []).map((x) => x.id).sort().join();
	if (lastAreas && ids(lastAreas) === ids(snap.areas)) delete snap.areas;
	day.push(snap);
	await env.LIVE.put(key, JSON.stringify(day), {
		httpMetadata: { contentType: "application/json", cacheControl: "public, max-age=300" },
		customMetadata: { lastT: String(now) },
	});
	return { logged: true, fires: snap.fires.length };
}
