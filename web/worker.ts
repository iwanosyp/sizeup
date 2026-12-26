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
		let key = decodeURIComponent(new URL(request.url).pathname).replace(/^\/+/, "");
		if (key === "" || key.endsWith("/")) key += "index.html";
		let obj = await env.APP.get(key);
		// A single-page app: an address that isn't a file gets the page, so a reload never 404s.
		if (!obj && !/\.[a-z0-9]+$/i.test(key)) { key = "index.html"; obj = await env.APP.get(key); }
		if (!obj) return new Response("Not found", { status: 404, headers: HEADERS });
		const ext = key.split(".").pop()!.toLowerCase();
		// The page and the service worker are checked each time; everything else has a hashed name.
		const fresh = key === "index.html" || key === "sw.js";
		return new Response(request.method === "HEAD" ? null : obj.body, { headers: { ...HEADERS,
			"Content-Type": TYPES[ext] ?? "application/octet-stream",
			"Cache-Control": fresh ? "no-cache" : "public, max-age=31536000, immutable", ETag: obj.httpEtag } });
	},
};
