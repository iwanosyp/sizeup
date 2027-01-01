/**
 * Sizeup Worker (roadmap N5, decision D7). Every two minutes: fetch DTP's road
 * disruptions with the one key, and write closures.json next to the district packs
 * in R2. Phones read that file; the key never leaves Cloudflare.
 *
 * After each good run it calls a Better Stack heartbeat (B12), so a quiet Worker
 * raises an alert. The heartbeat is told only that the run worked.
 *
 * It also passes on CFA's public incidents feed (CC BY 4.0, D34) as incidents.json, for the
 * browser version, which CFA's site doesn't let a web page read (S28). Unchanged, with the
 * time it was read added as sizeupFetched.
 *
 * DTP's planned works (D81) are read every 10 minutes into planned.json, and those in force
 * are added to closures.json. A fault in them leaves the last good list and the closures go on.
 */
import { contentOf, FEED, MAX_PAGES, PAGE_SIZE, type Page, snapshot, SOURCE } from "./closures.ts";
import { logFires } from "./fireLog.ts";
import { closedNow, type Planned, PLANNED_FEED, PLANNED_MAX_PAGES, type PlannedPage, plannedOf } from "./planned.ts";
import { sendPushAlerts } from "./push.ts";

export interface Env {
	LIVE: R2Bucket;
	/** Missing until the DTP key is set: then the Worker does nothing, rather than call DTP without one. */
	DTP_KEY?: string;
	USER_AGENT: string;
	/** Better Stack heartbeat (B12), a secret: `wrangler secret put HEARTBEAT_URL`. Missing in tests. */
	HEARTBEAT_URL?: string;
	/** Better Stack heartbeat for the CFA relay, a secret: `wrangler secret put RELAY_HEARTBEAT_URL`. Missing in tests. */
	RELAY_HEARTBEAT_URL?: string;
	/** Optional FCM credentials for response-area incident push alerts (B40). */
	FCM_PROJECT_ID?: string;
	FCM_ACCESS_TOKEN?: string;
}

/** Tell the heartbeat this run worked. A failed call doesn't fail the run. */
export async function beat(url: string | undefined, fetchFn: typeof fetch = fetch) {
	if (!url) return;
	await fetchFn(url.trim(), { method: "HEAD" }).catch(() => {});
}

export async function fetchPages(env: Env, fetchFn: typeof fetch = fetch): Promise<Page[]> {
	const pages: Page[] = [];
	for (let page = 1; page <= MAX_PAGES; page++) {
		const res = await fetchFn(`${FEED}?page=${page}&limit=${PAGE_SIZE}`, {
			headers: { KeyId: (env.DTP_KEY ?? "").trim(), Accept: "application/json", "User-Agent": env.USER_AGENT },
		});
		// DTP's own reason, cut short: its error bodies say why a key was refused, and hold no key.
		if (!res.ok) throw new Error(`DTP feed HTTP ${res.status} on page ${page}: ${(await res.text()).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300)}`);
		const pg = (await res.json()) as Page;
		pages.push(pg);
		if (!pg.meta?.total_pages || page >= pg.meta.total_pages) break;
	}
	return pages;
}

/** DTP's planned works, page after page by token. */
export async function fetchPlanned(env: Env, fetchFn: typeof fetch = fetch): Promise<PlannedPage[]> {
	const pages: PlannedPage[] = [];
	let token: string | undefined;
	for (let i = 0; i < PLANNED_MAX_PAGES; i++) {
		const res = await fetchFn(PLANNED_FEED, {
			headers: { KeyID: (env.DTP_KEY ?? "").trim(), Accept: "application/json", "User-Agent": env.USER_AGENT, ...(token ? { NextPageToken: token } : {}) },
		});
		if (!res.ok) throw new Error(`DTP planned feed HTTP ${res.status} on page ${i + 1}: ${(await res.text()).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300)}`);
		const pg = (await res.json()) as PlannedPage;
		pages.push(pg);
		token = pg.nextPageDetails?.hasMoreRecords ? pg.nextPageDetails.nextPageToken : undefined;
		if (!token) break;
	}
	return pages;
}

export const PLANNED_EVERY_MS = 10 * 60_000;
type PlannedFile = { fetched: number; items: Planned[]; problem?: string; problemAt?: number };

/** The planned works, read again when 10 minutes old. On a fault the last list stays, with the fault noted in it. */
export async function plannedNow(env: Env, now: number, fetchFn: typeof fetch = fetch): Promise<Planned[]> {
	const old = await env.LIVE.get("planned.json");
	const prev = old ? ((await old.json()) as PlannedFile) : null;
	if (prev && now - Math.max(prev.fetched, prev.problemAt ?? 0) < PLANNED_EVERY_MS) return prev.items;
	let file: PlannedFile;
	try {
		file = { fetched: now, items: plannedOf(await fetchPlanned(env, fetchFn)) };
	} catch (e) {
		console.log(String(e));
		file = { fetched: prev?.fetched ?? 0, items: prev?.items ?? [], problem: String(e).slice(0, 300), problemAt: now };
	}
	await env.LIVE.put("planned.json", JSON.stringify(file), { httpMetadata: { contentType: "application/json", cacheControl: "public, max-age=60" } });
	return file.items;
}

/**
 * Planned works in closures.json (D81). Off since 31 Dec 2026 (D106): reading DTP's list of about
 * 10,000 records took more CPU than the Worker is allowed, and stopped the live closures with it.
 * Off, neither DTP's planned feed nor planned.json is read at all.
 */
export const PLANNED_ON = false;
export const BOTH_SOURCE = "Department of Transport and Planning, Unplanned and Planned Disruptions - Road (CC BY 4.0)";

/** Write closures.json when the closures change, or every 10 minutes so phones see it is fresh. */
export async function refresh(env: Env, now = Date.now(), fetchFn: typeof fetch = fetch, plannedOn: boolean = PLANNED_ON) {
	if (!env.DTP_KEY) return { written: false, items: 0, skipped: "no DTP key yet" };
	const un = snapshot(await fetchPages(env, fetchFn), now);
	const planned = plannedOn ? closedNow(await plannedNow(env, now, fetchFn), now) : [];
	const snap = planned.length
		? { ...un, source: BOTH_SOURCE, items: [...un.items, ...planned].sort((a, b) => a.id.localeCompare(b.id)) }
		: { ...un, source: SOURCE };
	const old = await env.LIVE.get("closures.json");
	const prev = old ? ((await old.json()) as typeof snap) : null;
	if (prev && contentOf(prev) === contentOf(snap) && now - prev.fetched < 10 * 60_000) return { written: false, items: snap.items.length };
	await env.LIVE.put("closures.json", JSON.stringify(snap), {
		httpMetadata: { contentType: "application/json", cacheControl: "public, max-age=60" },
	});
	return { written: true, items: snap.items.length };
}

export const CFA_FEED = "https://data.emergency.vic.gov.au/Show?pageId=getIncidentJSON";

/** Write CFA's feed to incidents.json, if it answers with a list. A bad answer leaves the last one, which the app ages out. */
export async function relayIncidents(env: Env, now = Date.now(), fetchFn: typeof fetch = fetch) {
	const res = await fetchFn(CFA_FEED, { headers: { Accept: "application/json", "User-Agent": env.USER_AGENT } });
	if (!res.ok) throw new Error(`CFA feed HTTP ${res.status}`);
	const json = (await res.json()) as { results?: unknown };
	if (!json || !Array.isArray(json.results)) throw new Error("CFA feed: no results list");
	await env.LIVE.put("incidents.json", JSON.stringify({ ...json, sizeupFetched: now }), {
		httpMetadata: { contentType: "application/json", cacheControl: "public, max-age=60" },
	});
	await sendPushAlerts(env, json.results, now, fetchFn).catch((e) => console.log(String(e)));
	return { incidents: json.results.length };
}

export default {
	async scheduled(_e: ScheduledController, env: Env, ctx: ExecutionContext) {
		ctx.waitUntil(refresh(env).then((r) => ("skipped" in r ? undefined : beat(env.HEARTBEAT_URL))));
		// On its own: a CFA fault doesn't stop the closures, or the other way round.
		ctx.waitUntil(relayIncidents(env).then(() => beat(env.RELAY_HEARTBEAT_URL), (e) => console.log(String(e))));
		// The fire log for checking one fire, one row (plan step 2): on its own, and a fault here touches nothing else.
		ctx.waitUntil(logFires(env).catch((e) => console.log(String(e))));
	},
	async fetch() {
		return new Response("Not found", { status: 404 });
	},
} satisfies ExportedHandler<Env>;
