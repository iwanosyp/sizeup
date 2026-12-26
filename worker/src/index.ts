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
 */
import { contentOf, FEED, MAX_PAGES, PAGE_SIZE, type Page, snapshot } from "./closures.ts";

export interface Env {
	LIVE: R2Bucket;
	/** Missing until the DTP key is set: then the Worker does nothing, rather than call DTP without one. */
	DTP_KEY?: string;
	USER_AGENT: string;
	/** Better Stack heartbeat (B12), a secret: `wrangler secret put HEARTBEAT_URL`. Missing in tests. */
	HEARTBEAT_URL?: string;
	/** Better Stack heartbeat for the CFA relay, a secret: `wrangler secret put RELAY_HEARTBEAT_URL`. Missing in tests. */
	RELAY_HEARTBEAT_URL?: string;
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

/** Write closures.json when the closures change, or every 10 minutes so phones see it is fresh. */
export async function refresh(env: Env, now = Date.now(), fetchFn: typeof fetch = fetch) {
	if (!env.DTP_KEY) return { written: false, items: 0, skipped: "no DTP key yet" };
	const snap = snapshot(await fetchPages(env, fetchFn), now);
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
	return { incidents: json.results.length };
}

export default {
	async scheduled(_e: ScheduledController, env: Env, ctx: ExecutionContext) {
		ctx.waitUntil(refresh(env).then((r) => ("skipped" in r ? undefined : beat(env.HEARTBEAT_URL))));
		// On its own: a CFA fault doesn't stop the closures, or the other way round.
		ctx.waitUntil(relayIncidents(env).then(() => beat(env.RELAY_HEARTBEAT_URL), (e) => console.log(String(e))));
	},
	async fetch() {
		return new Response("Not found", { status: 404 });
	},
} satisfies ExportedHandler<Env>;
