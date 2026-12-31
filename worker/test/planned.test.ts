import { test } from "node:test";
import assert from "node:assert/strict";
import { clock, closedNow, hoursOf, impactOf, onUntil, type PlannedFeature, plannedOf, span, timeOf, toPlanned, worksOf } from "../src/planned.ts";
import { type Env, fetchPlanned, plannedNow } from "../src/index.ts";

// Shaped as DTP's planned v1 feed was on 29 Dec 2026; the values are made up.
const nightly = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((startDay) => ({ startDay, daysDuration: 1, startTime: "8:00 PM", duration: "PT-15H0M", allDay: false }));
const desc = "Road Maintenance Works activities occurring between 01/12/2026 and 10/01/2027 during the following times: Weekdays 8:00 PM to 5:00 AM. Impact to traffic will be entry ramp closed. Altered speed limit during operation will be 40.";
const feat = (id: string, geometry: PlannedFeature["geometry"], over: Record<string, unknown> = {}): PlannedFeature => ({
	type: "Feature", geometry,
	properties: {
		id, status: "Pending", closedRoadName: "EXAMPLE FREEWAY", eventType: "Roadworks", eventSubtype: "Planned roadworks",
		impact: { direction: "Both", impactType: "Closures" }, description: desc,
		duration: { start: "2026-11-30T13:00:00Z", end: "2027-01-09T13:00:00Z", recurrences: nightly },
		lastUpdated: "2026-12-20T10:00:00", ...over,
	},
});
const line = { type: "LineString", coordinates: [[144.1, -38.1], [144.123456789, -38.2]] };
const mel = (s: string) => Date.parse(s);

test("DTP's times and spans", () => {
	assert.equal(clock("8:00 PM"), 1200);
	assert.equal(clock("12:30 AM"), 30);
	assert.equal(clock("21:00"), 1260);
	assert.equal(clock("07:00:00"), 420);
	assert.equal(span("PT10H0M"), 600);
	assert.equal(span("PT7H"), 420);
	assert.equal(span("PT-15H0M"), 540);
	assert.equal(span("PT6H30M"), 390);
	assert.equal(span("PT24H"), 1440);
	assert.equal(span("soon"), null);
	// No offset: Melbourne time, summer then winter.
	assert.equal(timeOf("2026-12-29T20:00:00"), mel("2026-12-29T20:00:00+11:00"));
	assert.equal(timeOf("2026-07-01T08:00:00"), mel("2026-07-01T08:00:00+10:00"));
	assert.equal(timeOf("2026-12-29T09:00:00Z"), mel("2026-12-29T09:00:00Z"));
});

test("a planned record becomes closures, one per length of road", () => {
	const [c] = toPlanned(feat("7", { type: "GeometryCollection", geometries: [line] }));
	assert.equal(c.id, "planned:7");
	assert.equal(c.impact, "Entry ramp closed");
	assert.equal(c.works, "Road Maintenance Works");
	assert.deepEqual(c.at, [[144.1, -38.1], [144.12346, -38.2]]);
	const two = toPlanned(feat("8", { type: "GeometryCollection", geometries: [line, { type: "Point", coordinates: [144, -38] }] }));
	assert.deepEqual(two.map((x) => x.id), ["planned:8#0", "planned:8#1"]);
	assert.equal(toPlanned(feat("9", { type: "MultiLineString", coordinates: [line.coordinates, line.coordinates] })).length, 2);
	assert.deepEqual(toPlanned(feat("10", null)), []);
	assert.deepEqual(toPlanned({ geometry: line }), []);
	assert.equal(impactOf("Works.", "Closures"), "Closures");
	assert.equal(worksOf("Clyde Road Upgrade - Berwick"), "Clyde Road Upgrade - Berwick");
	assert.equal(hoursOf(nightly), "20:00 to 05:00");
	assert.equal(hoursOf([{ startDay: "Sunday", daysDuration: 1, startTime: "12:00 AM", duration: "PT0H0M", allDay: true }]), null);
});

test("on only in its hours, and until the stint ends", () => {
	const [c] = toPlanned(feat("7", line));
	assert.equal(onUntil(c, mel("2026-12-29T14:00:00+11:00")), null);
	assert.equal(onUntil(c, mel("2026-12-29T23:00:00+11:00")), mel("2026-12-30T05:00:00+11:00"));
	// Sunday night runs into Monday morning.
	assert.equal(onUntil(c, mel("2027-01-04T03:00:00+11:00")), mel("2027-01-04T05:00:00+11:00"));
	assert.equal(onUntil(c, mel("2026-11-29T23:00:00+11:00")), null);
	assert.equal(onUntil(c, mel("2027-01-20T23:00:00+11:00")), null);
	assert.equal(onUntil({ ...c, status: "Completed" }, mel("2026-12-29T23:00:00+11:00")), null);
	// No hours: on from start to end.
	assert.equal(onUntil({ ...c, rec: [] }, mel("2026-12-29T14:00:00+11:00")), mel("2027-01-09T13:00:00Z"));
});

test("to the phones: closures on now, lanes left out, repeats once", () => {
	const items = plannedOf([{ features: [
		feat("a", line), feat("b", line), feat("c", line, { impact: { impactType: "Lanes blocked" } }), feat("e", line, { description: "Works. Impact to traffic will be lanes closed both directions." }),
		feat("d", { type: "LineString", coordinates: [[145, -37], [145.1, -37]] }, { duration: { start: "2026-12-01T00:00:00", end: "2027-01-01T00:00:00", recurrences: [] } }),
	] }]);
	const night = closedNow(items, mel("2026-12-29T23:00:00+11:00"));
	assert.deepEqual(night.map((x) => x.id), ["planned:a", "planned:d"]);
	assert.deepEqual(night[0], {
		id: "planned:a", road: "EXAMPLE FREEWAY", type: "Roadworks", subtype: "Planned roadworks", status: "Pending", impact: "Entry ramp closed",
		description: "Road Maintenance Works", updated: "2026-12-20T10:00:00", at: [[144.1, -38.1], [144.12346, -38.2]],
		planned: true, until: mel("2026-12-30T05:00:00+11:00"), hours: "20:00 to 05:00",
	});
	assert.deepEqual(closedNow(items, mel("2026-12-29T14:00:00+11:00")).map((x) => x.id), ["planned:d"]);
	const [b] = closedNow(plannedOf([{ features: [feat("f", line, { description: "Bridge Works activities occurring between 01/12/2026 and 10/01/2027. Impact to traffic will be road closed." })] }]), mel("2026-12-29T23:00:00+11:00"));
	assert.equal(b.bridge, true);
	assert.equal(b.impact, "Road closed");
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

test("pages are followed by token, with the key in a header", async () => {
	const seen: (string | null)[] = [];
	const f = (async (_url: string, init: RequestInit) => {
		const h = new Headers(init.headers), t = h.get("NextPageToken");
		assert.equal(h.get("KeyID"), "test-key");
		seen.push(t);
		return Response.json({ features: [feat(t ?? "first", line)], nextPageDetails: t === "p2" ? { hasMoreRecords: false } : { hasMoreRecords: true, nextPageToken: t ? "p2" : "p1" } });
	}) as typeof fetch;
	assert.equal((await fetchPlanned(fakeEnv().env, f)).length, 3);
	assert.deepEqual(seen, [null, "p1", "p2"]);
});

test("read every 10 minutes; a fault keeps the last list", async () => {
	const { env, store } = fakeEnv();
	let calls = 0, fail = false;
	const f = (async () => { calls++; return fail ? new Response("busy", { status: 503 }) : Response.json({ features: [feat("a", line)] }); }) as typeof fetch;
	assert.equal((await plannedNow(env, 0, f)).length, 1);
	assert.equal((await plannedNow(env, 5 * 60_000, f)).length, 1);
	assert.equal(calls, 1);
	fail = true;
	assert.equal((await plannedNow(env, 11 * 60_000, f)).length, 1);
	const file = JSON.parse(store.get("planned.json")!);
	assert.match(file.problem, /HTTP 503/);
	assert.equal(file.fetched, 0);
	assert.equal((await plannedNow(env, 12 * 60_000, f)).length, 1);
	assert.equal(calls, 2);
});
