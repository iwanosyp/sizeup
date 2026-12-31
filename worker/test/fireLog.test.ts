import { test } from "node:test";
import assert from "node:assert/strict";
import { logFires, LOG_EVERY_MS, type Snapshot, snapshotOf } from "../src/fireLog.ts";

// A made-up feed in VicEmergency's shape.
const feed = (n: number) => ({
	features: [
		{ properties: { feedType: "incident", sourceOrg: "VIC/CFA", category1: "Fire", category2: "Grass", sourceId: 1001, status: "Going", resources: 2, created: "2026-12-29T03:24:00Z", webBody: "long text", contact: "not kept" }, geometry: { type: "Point", coordinates: [141.4, -38.1] } },
		{ properties: { feedType: "incident", sourceOrg: "VIC/DEECA", category1: "Fire", category2: "Bushfire", sourceId: 2001, sourceTitle: "Exampleton - Blue Gum Track", status: "Going", resources: 9, size: 12.5 }, geometry: { type: "Point", coordinates: [141.4002, -38.1001] } },
		{ properties: { feedType: "incident", sourceOrg: "VIC/SES", category1: "Tree Down", sourceId: 3001 }, geometry: { type: "Point", coordinates: [145, -37.8] } },
		...Array.from({ length: n }, (_, i) => ({ properties: { feedType: "burn-area", id: `a${i}`, sourceTitle: "Exampleton - Blue Gum Tk" }, geometry: { type: "Polygon", coordinates: [[[141.39, -38.11], [141.41, -38.11], [141.41, -38.09], [141.39, -38.11]]] } })),
	],
});

test("only CFA and DEECA fires and the burn areas' boxes are kept, never contact fields or long text", () => {
	const s = snapshotOf(feed(1), 5);
	assert.deepEqual(s.fires.map((f) => `${f.org} ${f.id}`), ["VIC/CFA 1001", "VIC/DEECA 2001"]);
	assert.deepEqual(s.areas, [{ id: "a0", name: "Exampleton - Blue Gum Tk", box: [141.39, -38.11, 141.41, -38.09] }]);
	assert.ok(!JSON.stringify(s).includes("not kept") && !JSON.stringify(s).includes("long text"));
});

test("a read every 15 minutes into the day's file, burn areas only when they change", async () => {
	const store = new Map<string, string>();
	const env = { USER_AGENT: "t", LIVE: { async get(k: string) { const v = store.get(k); return v === undefined ? null : { json: async () => JSON.parse(v) }; }, async put(k: string, v: string) { store.set(k, v); } } } as never;
	let areas = 1;
	const f = (async () => Response.json(feed(areas))) as typeof fetch;
	const t = Date.UTC(2026, 11, 30, 1);
	assert.deepEqual(await logFires(env, t, f), { logged: true, fires: 2 });
	assert.deepEqual(await logFires(env, t + 60_000, f), { logged: false });
	await logFires(env, t + LOG_EVERY_MS, f);
	areas = 2;
	await logFires(env, t + 2 * LOG_EVERY_MS, f);
	const day = JSON.parse(store.get("fire-log/2026-12-30.json")!) as Snapshot[];
	assert.deepEqual(day.map((s) => s.areas?.length ?? null), [1, null, 2]);
});
