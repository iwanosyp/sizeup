import assert from "node:assert/strict";
import test from "node:test";
import { buildPushMessage, fcmBody, newAlerts, parseCfaResults, sendPushAlerts, topicFor } from "../src/push.ts";

test("B40: topicFor maps Victorian coordinates to a coarse ~20 km grid topic", () => {
	assert.equal(topicFor(-38.17, 144.57), "area_m191_723");
	// Nearby point within the same coarse cell gets the exact same topic.
	assert.equal(topicFor(-38.19, 144.59), "area_m191_723");
});

test("B40: parseCfaResults skips Safe/Closed incidents and newAlerts deduplicates", () => {
	const now = Date.UTC(2027, 0, 1, 6, 0, 0);
	const parsed = parseCfaResults([
		{ incidentNo: "101", incidentType: "Grass fire", incidentLocation: "Drysdale", incidentStatus: "Going", latitude: -38.17, longitude: 144.57, lastUpdatedDt: new Date(now - 60_000).toISOString() },
		{ incidentNo: "102", incidentType: "Alarm", incidentLocation: "Geelong", incidentStatus: "Safe", latitude: -38.15, longitude: 144.36, lastUpdatedDt: new Date(now - 60_000).toISOString() },
	], now);
	assert.equal(parsed.length, 1);
	assert.equal(parsed[0].id, "101");

	assert.equal(newAlerts({}, parsed, now).length, 1);
	assert.equal(newAlerts({ "101": now - 10_000 }, parsed, now).length, 0);
});

test("B40: buildPushMessage and fcmBody include deep link and non-warning wording", () => {
	const msg = buildPushMessage({ id: "101", type: "Grass fire", location: "Drysdale", lat: -38.17, lon: 144.57 });
	assert.equal(msg.topic, "area_m191_723");
	assert.equal(msg.title, "Grass fire, Drysdale");
	assert.match(msg.body, /Not an official warning service/);
	assert.match(msg.url, /^sizeup:\/\/incident\?/);

	const body = fcmBody(msg);
	assert.equal(body.message.topic, "area_m191_723");
	assert.equal(body.message.data.url, msg.url);
});

test("B40: sendPushAlerts skips cleanly without FCM credentials and sends + records seen when configured", async () => {
	const store = new Map<string, string>();
	const LIVE = {
		get: async (k: string) => (store.has(k) ? { json: async () => JSON.parse(store.get(k)!) } : null),
		put: async (k: string, v: string) => { store.set(k, v); },
	} as any;
	const now = Date.UTC(2027, 0, 1, 6, 0, 0);
	const raw = [{ incidentNo: "201", incidentType: "Structure fire", incidentLocation: "Ocean Grove", incidentStatus: "Going", latitude: -38.26, longitude: 144.52, lastUpdatedDt: new Date(now - 30_000).toISOString() }];

	const skipped = await sendPushAlerts({ LIVE }, raw, now);
	assert.equal(skipped.sent, 0);
	assert.ok(skipped.skipped);

	const calls: string[] = [];
	const mockFetch = (async (url: string) => { calls.push(url); return new Response("{}", { status: 200 }); }) as any;
	const sent = await sendPushAlerts({ LIVE, FCM_PROJECT_ID: "sizeup-test", FCM_ACCESS_TOKEN: "tok" }, raw, now, mockFetch);
	assert.equal(sent.sent, 1);
	assert.equal(calls.length, 1);
	assert.ok(store.has("push-seen.json"));

	// Second run with same incident sends nothing.
	const again = await sendPushAlerts({ LIVE, FCM_PROJECT_ID: "sizeup-test", FCM_ACCESS_TOKEN: "tok" }, raw, now + 60_000, mockFetch);
	assert.equal(again.sent, 0);
});
