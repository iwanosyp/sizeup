import { test } from "node:test";
import assert from "node:assert/strict";
import { type Env, hourly, KEEP_MS, type Kept, MOST_NEW, take } from "../reports/index.ts";

const NOW = Date.UTC(2027, 0, 5, 3, 20);
function setup() {
	const files = new Map<string, { body: string; etag: string; at: number }>(), calls: { url: string; body?: string }[] = [];
	let n = 0, up = true, now = NOW;
	const REPORTS = {
		async get(key: string) { const f = files.get(key); return f ? { etag: f.etag, json: async () => JSON.parse(f.body) } : null; },
		async put(key: string, body: string, o?: { onlyIf?: { etagMatches?: string; etagDoesNotMatch?: string } }) {
			const f = files.get(key);
			if (o?.onlyIf?.etagDoesNotMatch && f) return null;
			if (o?.onlyIf?.etagMatches && f?.etag !== o.onlyIf.etagMatches) return null;
			const etag = `e${++n}`; files.set(key, { body, etag, at: now }); return { etag };
		},
		async list({ prefix = "", limit = 1000 }: { prefix?: string; limit?: number }) { return { objects: [...files].filter(([k]) => k.startsWith(prefix)).slice(0, limit).map(([key, f]) => ({ key, uploaded: new Date(f.at) })), truncated: false }; },
		async delete(keys: string[]) { keys.forEach((k) => files.delete(k)); },
	};
	const env = { REPORTS, CRASH_HEARTBEAT_URL: "https://beat.test/x\n" } as unknown as Env;
	const net = (async (url: string, o?: RequestInit) => { calls.push({ url, body: o?.body as string | undefined }); if (!up) throw new Error("down"); return new Response(); }) as typeof fetch;
	return { files, calls, env, net, kinds: () => [...files].filter(([k]) => k.startsWith("kinds/")).map(([, f]) => JSON.parse(f.body) as Kept),
		send: (r: unknown) => take(new Request("https://report.sizeup.au/", { method: "POST", body: typeof r === "string" ? r : JSON.stringify(r), headers: { "CF-Connecting-IP": "203.0.113.9" } }), env, now, net),
		alerts: () => calls.filter((c) => c.url.endsWith("/fail")), setUp: (x: boolean) => { up = x; }, setNow: (t: number) => { now = t; } };
}
const crash = { app: "0.4.0", build: "android", device: "Pixel 8", os: "16", at: "2027-01-05T03", kind: "android", name: "java.lang.ClassCastException",
	frames: ["org.maplibre.reactnative.components.layer.style.MLRNStyleFactory.setIconPadding MLRNStyleFactory.kt:1610"] };

test("the first of a kind alerts at once, and the same again is only counted", async () => {
	const t = setup();
	assert.equal((await t.send(crash)).status, 204);
	assert.equal(t.alerts().length, 1);
	assert.equal(t.alerts()[0]!.url, "https://beat.test/x/fail");
	assert.match(t.alerts()[0]!.body!, /Sizeup 0\.4\.0 \(android\) closed by itself: java\.lang\.ClassCastException\nOn Pixel 8 \(16\)[\s\S]*setIconPadding/);
	await t.send({ ...crash, device: "SM-S911B", os: "15", at: "2027-01-05T04" });
	assert.equal(t.alerts().length, 1);
	assert.deepEqual(t.kinds().map((k) => [k.count, k.on, k.first, k.last, k.told]), [[2, ["Pixel 8 (16)", "SM-S911B (15)"], "2027-01-05T03", "2027-01-05T04", true]]);
	await t.send({ ...crash, app: "0.4.1" });
	assert.equal(t.alerts().length, 2); // a new version has it: told again
});

test("a field that isn't allowed is never kept or passed on, nor is the sender's address", async () => {
	const t = setup();
	await t.send({ ...crash, message: "12 Made Up Street", job: "x", frames: [...crash.frames, "12 Made Up Street", "-37.56,144.12"], name: "at 12 Made Up Street" });
	const all = JSON.stringify([...t.files, ...t.calls]);
	for (const bad of ["Made Up", "144.12", "203.0.113.9", "message"]) assert.ok(!all.includes(bad), bad);
	assert.equal(t.kinds()[0]!.name, "Error");
});

test("what isn't a report is refused, and nothing is kept", async () => {
	const t = setup();
	for (const bad of ["", "{", "null", "[]", { ...crash, app: "x" }, { ...crash, at: "now" }, { ...crash, kind: "other" }, "x".repeat(9000)]) assert.equal((await t.send(bad)).status, 400);
	assert.equal((await take(new Request("https://report.sizeup.au/"), t.env, NOW, t.net)).status, 405);
	assert.equal(t.files.size, 0); assert.equal(t.calls.length, 0);
});

test("a flood of made-up crashes stops at the day's limit, and the last alert says so", async () => {
	const t = setup();
	for (let i = 0; i < MOST_NEW + 10; i++) await t.send({ ...crash, name: `Made${i}` });
	assert.equal(t.kinds().length, MOST_NEW); assert.equal(t.alerts().length, MOST_NEW);
	assert.match(t.alerts().at(-1)!.body!, /20th new kind today/);
	t.setNow(NOW + 24 * 3600_000);
	await t.send(crash);
	assert.equal(t.alerts().length, MOST_NEW + 1);
});

test("each hour: an alert that didn't get through is sent again, old reports go, and it beats", async () => {
	const t = setup();
	t.setUp(false); await t.send(crash); t.setUp(true); t.calls.length = 0;
	assert.equal(t.kinds()[0]!.told, false);
	await hourly(t.env, NOW + 3600_000, t.net);
	assert.equal(t.alerts().length, 1); assert.equal(t.kinds()[0]!.told, true);
	assert.equal(t.calls.at(-1)!.url, "https://beat.test/x/fail"); // no beat after it, which would close it
	t.calls.length = 0;
	// An hour later the crash is still recent, so no HEAD beat is sent to close the incident (B29).
	await hourly(t.env, NOW + 2 * 3600_000, t.net);
	assert.deepEqual(t.calls, []);
	// Once the 2-day window passes, the new/ marker is deleted and the liveness beat resumes.
	await hourly(t.env, NOW + 2 * 24 * 3600_000 + 1, t.net);
	assert.deepEqual(t.calls, [{ url: "https://beat.test/x", body: undefined }]);
	await hourly(t.env, NOW + KEEP_MS + 1, t.net);
	assert.equal(t.files.size, 0);
});
