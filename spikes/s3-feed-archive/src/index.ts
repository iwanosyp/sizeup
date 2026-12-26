/**
 * Spike S3: CFA incident feed archive.
 *
 * Runs once a minute on a Cloudflare Worker cron. Fetches CFA's JSON incident
 * feed, and when it has changed since the last fetch, saves a gzipped snapshot
 * to a private R2 bucket. Also records when each incident was first seen, so
 * the lag between an incident's origin time and its appearance in the feed can
 * be measured.
 *
 * Throwaway spike code. The archive is for Alex's own analysis only and is
 * never published (roadmap decision D2).
 */

export interface Env {
	ARCHIVE: R2Bucket;
	FEED_URL: string;
	USER_AGENT: string;
	/** Better Stack heartbeat (B12), a secret. Called after each run that read the feed. */
	HEARTBEAT_URL?: string;
}

interface Incident {
	incidentNo: number;
	originDateTime?: string; // "dd/MM/yyyy HH:mm:ss", Victorian local time
	lastUpdatedDt?: number; // epoch ms
	incidentStatus?: string;
	territory?: string;
	incidentType?: string;
}

interface SeenEntry {
	firstSeen: string; // ISO UTC, when this archive first saw it
	origin?: string; // originDateTime as the feed gave it
	firstStatus?: string;
	territory?: string;
	type?: string;
}

interface State {
	lastHash?: string;
	lastChange?: string;
	seen: Record<string, SeenEntry>;
}

const STATE_KEY = "state/state.json";
const SEEN_KEEP_DAYS = 14;

export default {
	async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
		ctx.waitUntil(archiveOnce(env).then(async (r) => {
			if (!("error" in r) && env.HEARTBEAT_URL) await fetch(env.HEARTBEAT_URL.trim(), { method: "HEAD" }).catch(() => {});
		}));
	},

	// GET /run triggers one fetch by hand when testing locally. Nothing else is served.
	async fetch(request: Request, env: Env): Promise<Response> {
		const url = new URL(request.url);
		if (url.pathname === "/run") {
			const result = await archiveOnce(env);
			return Response.json(result);
		}
		return new Response("Not found", { status: 404 });
	},
} satisfies ExportedHandler<Env>;

export async function archiveOnce(env: Env): Promise<Record<string, unknown>> {
	const now = new Date();
	const stamp = now.toISOString();
	let body: string;
	try {
		const res = await fetch(env.FEED_URL, {
			headers: { "User-Agent": env.USER_AGENT, Accept: "application/json" },
		});
		body = await res.text();
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
	} catch (err) {
		await env.ARCHIVE.put(`errors/${datePath(now)}.json`, JSON.stringify({ at: stamp, error: String(err) }));
		return { at: stamp, error: String(err) };
	}

	const hash = await sha256(body);
	const state = await readState(env);
	if (hash === state.lastHash) {
		return { at: stamp, changed: false };
	}

	let incidents: Incident[] = [];
	try {
		incidents = (JSON.parse(body) as { results?: Incident[] }).results ?? [];
	} catch (err) {
		await env.ARCHIVE.put(`errors/${datePath(now)}.json`, JSON.stringify({ at: stamp, error: `bad JSON: ${err}` }));
		return { at: stamp, error: "bad JSON" };
	}

	// Snapshot of the whole feed body, exactly as received.
	await env.ARCHIVE.put(`snapshots/${datePath(now)}.json.gz`, await gzip(body), {
		httpMetadata: { contentType: "application/json", contentEncoding: "gzip" },
		customMetadata: { fetchedAt: stamp, sha256: hash, count: String(incidents.length) },
	});

	// First sightings, for the lag measurement.
	let newCount = 0;
	for (const inc of incidents) {
		const key = String(inc.incidentNo);
		if (!state.seen[key]) {
			state.seen[key] = {
				firstSeen: stamp,
				origin: inc.originDateTime,
				firstStatus: inc.incidentStatus,
				territory: inc.territory,
				type: inc.incidentType,
			};
			newCount++;
		}
	}
	if (newCount > 0) {
		// Keep a permanent copy of first sightings, one object per change.
		const fresh = Object.fromEntries(
			Object.entries(state.seen).filter(([, v]) => v.firstSeen === stamp),
		);
		await env.ARCHIVE.put(`first-seen/${datePath(now)}.json`, JSON.stringify(fresh));
	}

	pruneSeen(state, now);
	state.lastHash = hash;
	state.lastChange = stamp;
	await env.ARCHIVE.put(STATE_KEY, JSON.stringify(state));
	return { at: stamp, changed: true, incidents: incidents.length, newIncidents: newCount };
}

async function readState(env: Env): Promise<State> {
	const obj = await env.ARCHIVE.get(STATE_KEY);
	if (!obj) return { seen: {} };
	return (await obj.json()) as State;
}

function pruneSeen(state: State, now: Date) {
	const cutoff = now.getTime() - SEEN_KEEP_DAYS * 86_400_000;
	for (const [k, v] of Object.entries(state.seen)) {
		if (Date.parse(v.firstSeen) < cutoff) delete state.seen[k];
	}
}

/** "2026/12/23/012651123Z" style path (to the millisecond), sortable. */
function datePath(d: Date): string {
	const iso = d.toISOString(); // 2026-12-23T01:26:51.123Z
	return `${iso.slice(0, 4)}/${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}${iso.slice(20, 23)}Z`;
}

async function sha256(text: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function gzip(text: string): Promise<ArrayBuffer> {
	const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
	return await new Response(stream).arrayBuffer();
}
