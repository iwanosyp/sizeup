// app.sizeup.au (S28, L9, D44): serves the browser build of the app from the sizeup-app bucket.
// Behind Cloudflare Access until the release gates are met. No logs, no cookies of its own.
export interface Env { APP: R2Bucket }

const TYPES: Record<string, string> = {
	html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8",
	css: "text/css; charset=utf-8", json: "application/json", wasm: "application/wasm", png: "image/png",
	svg: "image/svg+xml", ico: "image/x-icon", webmanifest: "application/manifest+json", ttf: "font/ttf", pbf: "application/x-protobuf",
};
// Cross-origin isolated, which the address and water databases need in the browser (expo-sqlite's
// web version uses SharedArrayBuffer). Every outside service the app reads answers with CORS.
const HEADERS = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY",
	"Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp", "Cross-Origin-Resource-Policy": "same-origin" };

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405, headers: HEADERS });
		let key: string;
		// A badly formed address, such as "/%", is the asker's mistake, not a fault here.
		try { key = decodeURIComponent(new URL(request.url).pathname).replace(/^\/+/, ""); } catch { return new Response("Bad request", { status: 400, headers: HEADERS }); }
		if (key === "" || key.endsWith("/")) key += "index.html";
		// A map file asked for in part (speed plan step 4): the browser reads the rough state map in
		// pieces while the whole of it downloads. R2 reads the range itself.
		const part = request.headers.has("Range") && /\.pmtiles$/.test(key);
		// A copy the browser already has is answered with 304 and no body (onlyIf reads If-None-Match).
		let obj: R2Object | R2ObjectBody | null = await env.APP.get(key, part ? { range: request.headers } : { onlyIf: request.headers });
		// A single-page app: an address that isn't a file gets the page, so a reload never 404s.
		if (!obj && !/\.[a-z0-9]+$/i.test(key)) { key = "index.html"; obj = await env.APP.get(key); }
		if (!obj) return new Response("Not found", { status: 404, headers: HEADERS });
		// A file with a content hash in its name is kept for good. Everything else (the page, the service
		// worker, the map library, routing, map fonts and icons) is checked each time, so a new version
		// is never served from an old copy: the ETag makes the check cheap.
		const fresh = !/[.-][0-9a-f]{32}(@\dx)?\.[a-z0-9]+$/.test(key);
		const keep = fresh ? "no-cache" : "public, max-age=31536000, immutable";
		if (!("body" in obj)) return new Response(null, { status: 304, headers: { ...HEADERS, ETag: obj.httpEtag, "Cache-Control": keep } });
		const ext = key.split(".").pop()!.toLowerCase();
		const r = part ? obj.range as { offset?: number; length?: number } | undefined : undefined;
		const span = r && r.offset !== undefined && r.length !== undefined ? { "Content-Range": `bytes ${r.offset}-${r.offset + r.length - 1}/${obj.size}` } : null;
		return new Response(request.method === "HEAD" ? null : obj.body, { status: span ? 206 : 200, headers: { ...HEADERS, ...span, "Accept-Ranges": "bytes",
			"Content-Type": TYPES[ext] ?? "application/octet-stream",
			"Cache-Control": keep, ETag: obj.httpEtag } });
	},
};
