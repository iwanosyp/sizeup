/**
 * Lightweight response-area incident push alerts (Stage 5, B40, D125).
 * Maps active CFA/VicEmergency incidents to coarse ~20 km grid topics (never exact GPS, no accounts)
 * and sends FCM HTTP v1 topic messages when FCM credentials are configured.
 */

export type PushIncident = {
	id: string;
	type: string;
	location?: string;
	lat: number;
	lon: number;
	updated?: number;
};

export type PushMessage = {
	topic: string;
	title: string;
	body: string;
	url: string;
};

/** Coarse grid step (0.2 deg, ~20 km) so subscriptions never reveal an exact address or position. */
export const TOPIC_STEP = 0.2;
const SEEN_TTL_MS = 24 * 3600_000;
const FRESH_MS = 30 * 60_000;

/** Coarse FCM topic name for a Victorian point, e.g. "area_m191_723". */
export function topicFor(lat: number, lon: number): string {
	const rLat = Math.round(lat / TOPIC_STEP);
	const rLon = Math.round(lon / TOPIC_STEP);
	const fmt = (n: number) => (n < 0 ? `m${Math.abs(n)}` : `${n}`);
	return `area_${fmt(rLat)}_${fmt(rLon)}`;
}

/** Extract pushable incidents from CFA's raw getIncidentJSON results array. */
export function parseCfaResults(results: unknown[], now: number): PushIncident[] {
	const out: PushIncident[] = [];
	for (const item of results) {
		if (!item || typeof item !== "object") continue;
		const r = item as Record<string, unknown>;
		const id = String(r.incidentNo ?? r.id ?? "").trim();
		const lat = Number(r.latitude ?? r.lat);
		const lon = Number(r.longitude ?? r.lon);
		if (!id || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
		const status = String(r.incidentStatus ?? "").toLowerCase();
		if (status.includes("safe") || status.includes("closed")) continue;
		const type = String(r.incidentType ?? r.category1 ?? "Incident").trim() || "Incident";
		const location = [r.incidentLocation, r.municipality].map((v) => String(v ?? "").trim()).filter(Boolean).join(", ");
		const rawTime = typeof r.lastUpdatedDt === "string" ? Date.parse(r.lastUpdatedDt) : Number(r.lastUpdatedDt);
		const updated = Number.isFinite(rawTime) ? rawTime : now;
		out.push({ id, type, location: location || undefined, lat, lon, updated });
	}
	return out;
}

/** Filter to brand-new, recently updated incidents not yet pushed. */
export function newAlerts(seen: Record<string, number>, incidents: PushIncident[], now: number): PushIncident[] {
	return incidents.filter((inc) => {
		if (seen[inc.id]) return false;
		if (inc.updated && now - inc.updated > FRESH_MS) return false;
		return true;
	});
}

/** Build the deep-link URL and notification payload for one incident (B40, D125). */
export function buildPushMessage(inc: PushIncident): PushMessage {
	const topic = topicFor(inc.lat, inc.lon);
	const title = inc.location ? `${inc.type}, ${inc.location}` : inc.type;
	const body = "Tap for directions in Sizeup. From CFA / VicEmergency. Not an official warning service.";
	const params = new URLSearchParams({
		lat: inc.lat.toFixed(5),
		lon: inc.lon.toFixed(5),
		title,
		source: "cfa",
	});
	return { topic, title, body, url: `sizeup://incident?${params.toString()}` };
}

/** FCM HTTP v1 request body for a topic message. */
export function fcmBody(msg: PushMessage) {
	return {
		message: {
			topic: msg.topic,
			notification: { title: msg.title, body: msg.body },
			data: { url: msg.url, title: msg.title },
			android: { priority: "high" },
		},
	};
}

export type PushEnv = {
	LIVE: R2Bucket;
	FCM_PROJECT_ID?: string;
	FCM_ACCESS_TOKEN?: string;
};

/**
 * Diff against push-seen.json in R2 and send FCM topic pushes for new active incidents.
 * No-ops gracefully if FCM credentials are not configured yet.
 */
export async function sendPushAlerts(
	env: PushEnv,
	rawResults: unknown[],
	now = Date.now(),
	fetchFn: typeof fetch = fetch,
): Promise<{ sent: number; skipped?: string }> {
	if (!env.FCM_PROJECT_ID || !env.FCM_ACCESS_TOKEN) {
		return { sent: 0, skipped: "no FCM credentials yet" };
	}
	const old = await env.LIVE.get("push-seen.json");
	const prev = old ? ((await old.json()) as Record<string, number>) : {};
	const seen: Record<string, number> = {};
	for (const [k, t] of Object.entries(prev)) {
		if (now - t < SEEN_TTL_MS) seen[k] = t;
	}
	const active = parseCfaResults(rawResults, now);
	const fresh = newAlerts(seen, active, now);
	if (!fresh.length) return { sent: 0 };

	const endpoint = `https://fcm.googleapis.com/v1/projects/${env.FCM_PROJECT_ID.trim()}/messages:send`;
	let sent = 0;
	for (const inc of fresh) {
		const msg = buildPushMessage(inc);
		const res = await fetchFn(endpoint, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${env.FCM_ACCESS_TOKEN.trim()}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify(fcmBody(msg)),
		});
		if (res.ok) {
			seen[inc.id] = now;
			sent++;
		}
	}
	if (sent > 0) {
		await env.LIVE.put("push-seen.json", JSON.stringify(seen), {
			httpMetadata: { contentType: "application/json" },
		});
	}
	return { sent };
}
