import { test } from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { answer, type Env, tileId } from "../photo/index.ts";

/** A PMTiles file of made-up tiles, laid out as the format says. */
function file(tiles: [number, number, number, string][]): Uint8Array {
	const list = tiles.map(([z, x, y, body]) => ({ id: tileId(z, x, y), body: Buffer.from(body) })).sort((a, b) => a.id - b.id);
	const out: number[] = [], put = (n: number) => { while (n > 127) { out.push((n % 128) | 128); n = Math.floor(n / 128); } out.push(n); };
	put(list.length);
	list.forEach((t, i) => put(t.id - (i ? list[i - 1]!.id : 0)));
	list.forEach(() => put(1));
	list.forEach((t) => put(t.body.length));
	let at = 0;
	list.forEach((t, i) => { put(i ? 0 : 1); at += t.body.length; });
	const dir = gzipSync(Buffer.from(out)), head = Buffer.alloc(127);
	head.write("PMTiles"); head[7] = 3; head[97] = 2;
	head.writeBigUInt64LE(127n, 8); head.writeBigUInt64LE(BigInt(dir.length), 16); head.writeBigUInt64LE(BigInt(127 + dir.length), 56);
	return Buffer.concat([head, dir, ...list.map((t) => t.body)]);
}
const reads: string[] = [];
const bucket = (files: Record<string, Uint8Array>): Env => ({
	MAPS: {
		async get(key, { range }) {
			reads.push(key);
			const f = files[key];
			return f ? { arrayBuffer: async () => new Uint8Array(f.subarray(range.offset, range.offset + range.length)).buffer } : null;
		},
	},
});
const ask = (env: Env, path: string, method = "GET") => answer(new Request(`https://maps.example/${path}`, { method }), env);

test("tile numbers are the PMTiles ones", () => {
	assert.deepEqual([[0, 0, 0], [1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0], [2, 0, 0]].map(([z, x, y]) => tileId(z!, x!, y!)), [0, 1, 2, 3, 4, 5]);
	assert.equal(tileId(12, 3423, 1763), 19078479); // the format's own example
	const seen = new Set<number>();
	for (let x = 0; x < 32; x++) for (let y = 0; y < 32; y++) seen.add(tileId(5, x, y));
	assert.equal(seen.size, 1024);
	assert.equal(Math.min(...seen), 341);
	assert.equal(Math.max(...seen), 1364);
});

test("sends the right tile from the right square, and reads a square's index once", async () => {
	const env = bucket({
		"aerial/2026/squares/12-10-20.pmtiles": file([[14, 40, 80, "far"], [17, 320, 640, "corner"], [17, 351, 671, "other corner"]]),
		"aerial/2026/squares/12-11-20.pmtiles": file([[17, 352, 671, "next square"]]),
	});
	for (const [path, body] of [["14/40/80", "far"], ["17/320/640", "corner"], ["17/351/671", "other corner"], ["17/352/671", "next square"]]) {
		const r = await ask(env, `aerial/2026/${path}.webp`);
		assert.equal(r.status, 200);
		assert.equal(await r.text(), body);
		assert.equal(r.headers.get("content-type"), "image/webp");
		assert.match(r.headers.get("cache-control")!, /max-age=2592000/);
	}
	assert.equal(reads.length, 4 + 2);
	const gap = await ask(env, "aerial/2026/17/330/650.webp"); // the square is there, the photo isn't: the sea
	assert.equal(gap.status, 404);
	assert.match(gap.headers.get("cache-control")!, /2592000/);
});

test("a square not copied yet is soon asked for again; nothing else on the bucket can be read", async () => {
	const env = bucket({ "aerial/2026/squares/12-50-50.pmtiles": Buffer.from("broken".repeat(40)), "aerial/2026/squares/x": Buffer.from("x") });
	const soon = await ask(env, "aerial/2026/14/4/4.webp");
	assert.equal(soon.status, 404);
	assert.match(soon.headers.get("cache-control")!, /max-age=300$/);
	for (const p of ["aerial/2026/squares/x", "aerial/2026/squares/12-50-50.pmtiles", "aerial/2026/13/1/1.webp", "aerial/2026/18/1/1.webp", "aerial/2026/14/99999/1.webp", "d07-manifest.json"]) assert.equal((await ask(env, p)).status, 404, p);
	assert.equal((await ask(env, "aerial/2026/14/200/200.webp")).status, 503); // a broken file is an error, never kept
	assert.equal((await ask(env, "aerial/2026/14/4/4.webp", "PUT")).status, 405);
});
