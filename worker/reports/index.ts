/**
 * Crash reports (B17, D107). A phone sends one short report after Sizeup closes by itself, in the only
 * shape app/src/crash.ts allows. The same crash is one file with a count, and the first of a kind in a
 * version alerts Alex at once. Nothing says who sent it: no address, id or header is read or kept.
 */
import { clean, type Report } from "../../app/src/crash.ts";

export interface Env {
	REPORTS: R2Bucket;
	/** Better Stack heartbeat, a secret. "/fail" on the end of it raises an incident. Missing in tests. */
	CRASH_HEARTBEAT_URL?: string;
}
export type Kept = Omit<Report, "at" | "device" | "os"> & {
	/** About how many: two at the same moment can be counted as one. */
	count: number; first: string; last: string;
	/** Which phones and versions, each once. */
	on: string[];
	/** Alex has been told. False is tried again each hour. */
	told: boolean;
};

export const MOST_BYTES = 8192;
/** New kinds kept in one day. Anyone can send to an open address, so there is a limit; the last alert says it was reached. */
export const MOST_NEW = 20;
export const KEEP_MS = 90 * 24 * 3600_000;
const CORS = { "Access-Control-Allow-Origin": "https://app.sizeup.au", "Cache-Control": "no-store" };
const say = (status: number) => new Response(null, { status, headers: CORS });

/** The same crash in the same version has the same id: its kind, its error and the top of where it stopped. */
export async function idOf(r: Report): Promise<string> {
	const sum = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([r.build, r.kind, r.name, r.frames.slice(0, 5)])));
	return [...new Uint8Array(sum)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The alert's words. */
export const words = (k: Kept, more = "") =>
	`Sizeup ${k.app} (${k.build}) closed by itself: ${k.name}\nOn ${k.on.join(", ")}, ${k.first}:00 UTC\n${k.frames.slice(0, 8).join("\n") || "No place in the code was given."}${more}`;

/** Tell Better Stack. A good beat first: it closes the last incident, so a second new crash isn't hidden under it. */
async function tell(env: Env, text: string, fetchFn: typeof fetch): Promise<boolean> {
	const url = env.CRASH_HEARTBEAT_URL?.trim();
	if (!url) return false;
	try {
		await fetchFn(url, { method: "HEAD" });
		return (await fetchFn(`${url}/fail`, { method: "POST", body: text })).ok;
	} catch { return false; }
}

async function bodyOf(request: Request): Promise<string | null> {
	if (Number(request.headers.get("Content-Length") ?? 0) > MOST_BYTES || !request.body) return null;
	const parts: Uint8Array[] = [], from = request.body.getReader();
	for (let size = 0; ;) {
		const { done, value } = await from.read();
		if (done) break;
		size += value.byteLength;
		if (size > MOST_BYTES) { await from.cancel(); return null; }
		parts.push(value);
	}
	return new TextDecoder().decode(await new Blob(parts as BlobPart[]).arrayBuffer());
}

export async function take(request: Request, env: Env, now = Date.now(), fetchFn: typeof fetch = fetch): Promise<Response> {
	if (request.method !== "POST") return say(405);
	let r: Report | null = null;
	try { r = clean(JSON.parse(await bodyOf(request) ?? "")); } catch { /* not a report */ }
	if (!r) return say(400);
	const key = `kinds/${r.app}/${await idOf(r)}.json`, phone = `${r.device} (${r.os})`;
	const old = await env.REPORTS.get(key);
	if (old) {
		const k = await old.json<Kept>();
		// Written only if no one else has since: a count lost is better than one report undoing another.
		await env.REPORTS.put(key, JSON.stringify({ ...k, count: k.count + 1, last: r.at > k.last ? r.at : k.last, on: k.on.includes(phone) || k.on.length >= 20 ? k.on : [...k.on, phone] } satisfies Kept), { onlyIf: { etagMatches: old.etag } });
		return say(204);
	}
	const day = `new/${new Date(now).toISOString().slice(0, 10)}/`;
	const today = (await env.REPORTS.list({ prefix: day, limit: MOST_NEW })).objects.length;
	if (today >= MOST_NEW) return say(204);
	const { at, device: _d, os: _o, ...rest } = r;
	const kept: Kept = { ...rest, count: 1, first: at, last: at, on: [phone], told: false };
	const put = await env.REPORTS.put(key, JSON.stringify(kept), { onlyIf: { etagDoesNotMatch: "*" } });
	if (!put) return say(204); // another phone's, a moment before: that one alerts
	await env.REPORTS.put(day + key.replaceAll("/", "-"), "");
	if (await tell(env, words(kept, today === MOST_NEW - 1 ? `\nThis is the ${MOST_NEW}th new kind today. Any more today aren't kept.` : ""), fetchFn))
		await env.REPORTS.put(key, JSON.stringify({ ...kept, told: true }), { onlyIf: { etagMatches: put.etag } });
	return say(204);
}

/** Each hour: delete what is over 90 days old, tell of any crash whose alert didn't get through, and beat. */
export async function hourly(env: Env, now = Date.now(), fetchFn: typeof fetch = fetch) {
	const all: R2Object[] = [];
	for (let cursor: string | undefined; ;) {
		const page = await env.REPORTS.list({ cursor });
		all.push(...page.objects);
		if (!page.truncated) break;
		cursor = page.cursor;
	}
	const old = all.filter((o) => now - o.uploaded.getTime() > (o.key.startsWith("new/") ? 2 * 24 * 3600_000 : KEEP_MS)).map((o) => o.key);
	if (old.length) await env.REPORTS.delete(old.slice(0, 1000));
	// Only the last two days' new kinds are looked at, so this stays small.
	const recent = all.filter((x) => x.key.startsWith("new/") && !old.includes(x.key));
	let told = 0;
	for (const o of recent) {
		const key = o.key.split("/")[2]!.replace(/^kinds-(.+)-([0-9a-f]+\.json)$/, "kinds/$1/$2"), obj = await env.REPORTS.get(key);
		const k = obj ? await obj.json<Kept>() : null;
		if (!obj || !k || k.told) continue;
		if (await tell(env, words(k), fetchFn)) { told++; await env.REPORTS.put(key, JSON.stringify({ ...k, told: true }), { onlyIf: { etagMatches: obj.etag } }); }
	}
	// Don't beat while a recent crash is open (last 2 days): a HEAD beat resolves the Better Stack incident (B29).
	if (!told && !recent.length && env.CRASH_HEARTBEAT_URL) await fetchFn(env.CRASH_HEARTBEAT_URL.trim(), { method: "HEAD" }).catch(() => {});
}

export default {
	fetch: (request, env) => take(request, env),
	async scheduled(_e, env) { await hourly(env); },
} satisfies ExportedHandler<Env>;
