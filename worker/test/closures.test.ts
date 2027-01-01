import { test } from "node:test";
import assert from "node:assert/strict";
import { contentOf, type Feature, snapshot, toClosure } from "../src/closures.ts";
import { beat, CFA_FEED, type Env, fetchPages, refresh, relayIncidents } from "../src/index.ts";

// Shaped as DTP's v3 OpenAPI file describes; the values are made up.
const feat = (id: string, over: Partial<Feature["properties"]> = {}, geometry: Feature["geometry"] = { type: "Point", coordinates: [144.512345678, -38.2] }): Feature => ({
	type: "Feature", geometry,
	properties: { id, eventLocationStatus: "Active", closedRoadName: "Example Rd", eventType: "Incident", eventSubType: "Crash",
		impact: { direction: "Both", impactType: "Road closed" }, description: "  Road closed\n between A St and B St ", lastUpdated: "2026-12-24T09:12:00+11:00", ...over },
});

test("a DTP record becomes a short closure", () => {
	const c = toClosure(feat("1"))!;
	assert.deepEqual(c, { id: "1", road: "Example Rd", type: "Incident", subtype: "Crash", status: "Active", impact: "Road closed", direction: "Both",
		description: "Road closed between A St and B St", updated: "2026-12-24T09:12:00+11:00", at: [[144.51235, -38.2]] });
	assert.equal(toClosure(feat("2", {}, null)), null);
	assert.ok(!("direction" in toClosure(feat("5", { impact: { impactType: "Road closed" } }))!)); // left out when DTP gives none
	assert.equal(toClosure({ ...feat("x"), properties: { ...feat("x").properties, id: undefined } })?.id, undefined);
	assert.equal(toClosure(feat("3", { closedRoadName: "", declaredRoadName: "Princes Hwy" }))!.road, "Princes Hwy");
});

test("long lengths of road are thinned, ends kept", () => {
	const line = Array.from({ length: 401 }, (_, i) => [144 + i / 1000, -38]);
	const c = toClosure(feat("4", {}, { type: "LineString", coordinates: line }))!;
	assert.ok(c.at.length <= 41);
	assert.deepEqual(c.at[0], [144, -38]);
	assert.deepEqual(c.at.at(-1), [144.4, -38]);
});

test("multi-part and area geometries are kept, not dropped (B29)", () => {
	const ml = toClosure(feat("m1", {}, { type: "MultiLineString", coordinates: [[[144.1, -38.1], [144.2, -38.1]], [[144.3, -38.2], [144.4, -38.2]]] }))!;
	assert.deepEqual(ml.at, [[144.1, -38.1], [144.2, -38.1], [144.3, -38.2], [144.4, -38.2]]);
	const poly = toClosure(feat("p1", {}, { type: "Polygon", coordinates: [[[144.1, -38.1], [144.2, -38.1], [144.2, -38.2], [144.1, -38.1]]] }))!;
	assert.equal(poly.at.length, 4);
});

test("pages to one snapshot: inactive left out, repeats once, stable order", () => {
	const s = snapshot([{ data: { features: [feat("b"), feat("a"), feat("z", { eventLocationStatus: "Inactive" })] } }, { data: { features: [feat("a")] } }], 5);
	assert.deepEqual(s.items.map((c) => c.id), ["a", "b"]);
	assert.equal(s.format, 1);
	assert.equal(contentOf(s), contentOf(snapshot([{ data: { features: [feat("a"), feat("b")] } }], 99)));
});

function fakeEnv() {
	const store = new Map<string, string>();
	const env = {
		DTP_KEY: "test-key", USER_AGENT: "t",
		LIVE: {
			async get(k: string) { const v = store.get(k); return v === undefined ? null : { json: async () => JSON.parse(v) }; },
			async put(k: string, v: string) { store.set(k, v); },
		},
	} as unknown as Env;
	return { env, store };
}

test("pages are fetched with the key in a header, until the last page", async () => {
	const calls: { url: string; key: string | null }[] = [];
	const f = (async (url: string, init: RequestInit) => {
		calls.push({ url, key: new Headers(init.headers).get("KeyId") });
		const page = Number(new URL(url).searchParams.get("page"));
		return Response.json({ meta: { total_pages: 3, page }, data: { features: [feat(`p${page}`)] } });
	}) as typeof fetch;
	const pages = await fetchPages(fakeEnv().env, f);
	assert.equal(pages.length, 3);
	assert.ok(calls.every((c) => c.key === "test-key" && !c.url.includes("test-key")));
});

test("closures.json is written when closures change, and kept fresh every 10 minutes", async () => {
	const { env, store } = fakeEnv();
	let feats = [feat("a")];
	const f = (async () => Response.json({ meta: { total_pages: 1 }, data: { features: feats } })) as typeof fetch;
	assert.equal((await refresh(env, 0, f)).written, true);
	assert.equal((await refresh(env, 120_000, f)).written, false);
	feats = [feat("a"), feat("b")];
	assert.equal((await refresh(env, 240_000, f)).written, true);
	assert.equal(JSON.parse(store.get("closures.json")!).items.length, 2);
	assert.equal((await refresh(env, 240_000 + 11 * 60_000, f)).written, true);
	await assert.rejects(refresh(env, 0, (async () => new Response("no", { status: 401 })) as typeof fetch), /HTTP 401/);
});

test("with planned works on, closures on now go into closures.json, with both sources named (D81)", async () => {
	const { env, store } = fakeEnv();
	const planned = { features: [{ geometry: { type: "LineString", coordinates: [[144, -38], [144.01, -38]] }, properties: {
		id: "w1", status: "Pending", closedRoadName: "EXAMPLE FWY", impact: { impactType: "Closures" }, description: "Works.",
		duration: { start: "2026-12-01T00:00:00Z", end: "2027-01-01T00:00:00Z", recurrences: [] } } }] };
	const f = (async (url: string) => Response.json(url.includes("/planned/") ? planned : { meta: { total_pages: 1 }, data: { features: [feat("a")] } })) as typeof fetch;
	await refresh(env, Date.parse("2026-12-29T00:00:00Z"), f, true);
	const snap = JSON.parse(store.get("closures.json")!);
	assert.deepEqual(snap.items.map((c: { id: string }) => c.id), ["a", "planned:w1"]);
	assert.match(snap.source, /Unplanned and Planned/);
	assert.equal(snap.items[1].planned, true);
});

test("planned works are off: neither DTP's planned feed nor planned.json is read, and old ones go (D106)", async () => {
	const { env, store } = fakeEnv(), asked: string[] = [], live = env.LIVE, get = live.get.bind(live);
	live.get = (async (k: string) => { asked.push(k); return get(k); }) as typeof live.get;
	store.set("planned.json", "not to be read");
	store.set("closures.json", JSON.stringify({ format: 1, fetched: 0, source: "both", items: [{ id: "a" }, { id: "planned:w1", planned: true }] }));
	const f = (async (url: string) => { asked.push(url); return Response.json({ meta: { total_pages: 1 }, data: { features: [feat("a")] } }); }) as typeof fetch;
	assert.equal((await refresh(env, 60_000, f)).written, true);
	assert.deepEqual(asked.filter((x) => x.includes("planned") && !x.includes("unplanned")), []);
	const snap = JSON.parse(store.get("closures.json")!);
	assert.deepEqual(snap.items.map((c: { id: string }) => c.id), ["a"]);
	assert.doesNotMatch(snap.source, /and Planned/);
});

test("with no DTP key yet, it calls nothing and writes nothing", async () => {
	let calls = 0;
	const env = { LIVE: { get: async () => { calls++; return null; }, put: async () => { calls++; } }, USER_AGENT: "t" } as unknown as Env;
	const r = await refresh(env, 0, (async () => { calls++; return new Response("{}"); }) as typeof fetch);
	assert.equal(r.written, false);
	assert.equal(calls, 0);
});

test("B12: the heartbeat gets one HEAD, nothing else, and a failed call doesn't fail the run", async () => {
	const calls: [string, RequestInit | undefined][] = [];
	await beat(" https://hb.example/abc \n", (async (u: string, i?: RequestInit) => { calls.push([u, i]); return new Response(null); }) as typeof fetch);
	assert.deepEqual(calls, [["https://hb.example/abc", { method: "HEAD" }]]);
	await beat("https://hb.example/abc", (async () => { throw new Error("offline"); }) as typeof fetch);
	await beat(undefined, (async () => { throw new Error("not called"); }) as typeof fetch);
});

test("CFA's feed is passed on unchanged, with the time it was read; a bad answer writes nothing", async () => {
	const puts: [string, string][] = [];
	const env = { LIVE: { put: async (k: string, v: string) => { puts.push([k, v]); } }, USER_AGENT: "t" } as unknown as Env;
	const feed = { results: [{ incidentNo: 1, latitude: -38.2, longitude: 144.5 }], lastUpdated: "x" };
	const asked: string[] = [];
	const ok = (async (u: string) => { asked.push(u); return new Response(JSON.stringify(feed)); }) as unknown as typeof fetch;
	assert.deepEqual(await relayIncidents(env, 1000, ok), { incidents: 1 });
	assert.deepEqual(asked, [CFA_FEED]);
	assert.equal(puts[0][0], "incidents.json");
	assert.deepEqual(JSON.parse(puts[0][1]), { ...feed, sizeupFetched: 1000 });
	const bad = (async () => new Response("<html>busy</html>", { status: 503 })) as unknown as typeof fetch;
	await assert.rejects(relayIncidents(env, 2000, bad));
	const odd = (async () => new Response(JSON.stringify({ nothing: true }))) as unknown as typeof fetch;
	await assert.rejects(relayIncidents(env, 3000, odd));
	assert.equal(puts.length, 1);
});
