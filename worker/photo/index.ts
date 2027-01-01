// The close-up aerial photo for Satellite (N26, D92): GET /aerial/2026/{z}/{x}/{y}.webp, zoom 14 to 17.
// Each zoom 12 square is one PMTiles file on sizeup-maps (packs/aerial.py). This finds the tile in
// its square and sends it. It keeps no logs and writes nothing: see wrangler.jsonc.
type Bucket = { get(key: string, opts: { range: { offset: number; length: number } }): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null> };
export type Env = { MAPS: Bucket };
type Entry = { id: number; run: number; length: number; offset: number };
type Square = { data: number; entries: Entry[] };

const TILE = /^\/aerial\/2026\/(\d{1,2})\/(\d{1,6})\/(\d{1,6})\.webp$/;
const HEAD = 16384; // PMTiles keeps its header and first index within this
const LONG = "public, max-age=2592000", SHORT = "public, max-age=300";

/** A tile's number in a PMTiles file: every tile of the zooms above, then its place on the Hilbert curve. */
export function tileId(z: number, x: number, y: number): number {
	let id = (4 ** z - 1) / 3;
	for (let s = 2 ** (z - 1); s >= 1; s /= 2) {
		const rx = x & s ? 1 : 0, ry = y & s ? 1 : 0;
		id += s * s * ((3 * rx) ^ ry);
		if (!ry) {
			if (rx) { x = s - 1 - (x & (s - 1)); y = s - 1 - (y & (s - 1)); }
			[x, y] = [y, x];
		}
	}
	return id;
}

async function unzip(b: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
	return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
}

export async function readSquare(buf: ArrayBuffer): Promise<Square> {
	const v = new DataView(buf), u64 = (at: number) => Number(v.getBigUint64(at, true));
	if (new TextDecoder().decode(new Uint8Array(buf, 0, 7)) !== "PMTiles" || v.getUint8(7) !== 3) throw new Error("not a PMTiles file");
	const at = u64(8), len = u64(16), zipped = v.getUint8(97);
	if (at + len > buf.byteLength) throw new Error("index too long");
	const raw = new Uint8Array(buf, at, len);
	const d = zipped === 2 ? await unzip(raw) : raw;
	let p = 0;
	const next = () => { let n = 0, m = 1, b; do { b = d[p++]!; n += (b & 127) * m; m *= 128; } while (b > 127); return n; };
	const n = next(), entries: Entry[] = [];
	let id = 0;
	for (let i = 0; i < n; i++) entries.push({ id: (id += next()), run: 0, length: 0, offset: 0 });
	for (const e of entries) e.run = next();
	for (const e of entries) e.length = next();
	entries.forEach((e, i) => { const o = next(); e.offset = o ? o - 1 : entries[i - 1]!.offset + entries[i - 1]!.length; });
	if (entries.some((e) => !e.run)) throw new Error("more than one index"); // squares are far too small to need it
	return { data: u64(56), entries };
}

export function findTile(s: Square, id: number): Entry | null {
	let lo = 0, hi = s.entries.length - 1;
	while (lo <= hi) {
		const mid = (lo + hi) >> 1, e = s.entries[mid]!;
		if (id < e.id) hi = mid - 1;
		else if (id >= e.id + e.run) lo = mid + 1;
		else return e;
	}
	return null;
}

const kept = new Map<string, Promise<Square | null>>(); // the squares asked for lately: a map asks for many tiles of one
function square(env: Env, key: string): Promise<Square | null> {
	const have = kept.get(key);
	if (have) return have;
	const p = (async () => {
		const o = await env.MAPS.get(key, { range: { offset: 0, length: HEAD } });
		if (!o) return null;
		return readSquare(await o.arrayBuffer());
	})();
	p.then((s) => { if (!s && kept.get(key) === p) kept.delete(key); }, () => { if (kept.get(key) === p) kept.delete(key); });
	if (kept.size >= 40) kept.delete(kept.keys().next().value!);
	kept.set(key, p);
	return p;
}

const none = (status: number, cache: string) => new Response(null, { status, headers: { "Cache-Control": cache } });

export async function answer(req: Request, env: Env): Promise<Response> {
	if (req.method !== "GET" && req.method !== "HEAD") return none(405, "no-store");
	const m = TILE.exec(new URL(req.url).pathname);
	if (!m) return none(404, SHORT);
	const [z, x, y] = m.slice(1).map(Number) as [number, number, number], up = 2 ** (z - 12);
	if (z < 14 || z > 17 || x >= 2 ** z || y >= 2 ** z) return none(404, SHORT);
	const key = `aerial/2026/squares/12-${Math.floor(x / up)}-${Math.floor(y / up)}.pmtiles`;
	try {
		const s = await square(env, key);
		if (!s) return none(404, SHORT); // not copied, or not yet
		const e = findTile(s, tileId(z, x, y));
		if (!e) return none(404, LONG); // Vicmap has no photo there
		if (req.method === "HEAD") return new Response(null, { headers: { "Content-Type": "image/webp", "Cache-Control": LONG, "Content-Length": String(e.length) } });
		const o = await env.MAPS.get(key, { range: { offset: s.data + e.offset, length: e.length } });
		if (!o) return none(404, SHORT);
		return new Response(await o.arrayBuffer(), { headers: { "Content-Type": "image/webp", "Cache-Control": LONG } });
	} catch {
		return none(503, "no-store");
	}
}

export default {
	async fetch(req: Request, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> {
		const cache = (caches as unknown as { default: Cache }).default, u = new URL(req.url);
		const key = u.origin + u.pathname, get = req.method === "GET";
		const hit = get ? await cache.match(key) : undefined;
		if (hit) return hit;
		const res = await answer(req, env);
		if (get && (res.status === 200 || res.status === 404)) ctx.waitUntil(cache.put(key, res.clone()));
		return res;
	},
};
