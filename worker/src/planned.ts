/**
 * DTP Planned Disruptions - Road (v1) to closures (D81). Works on the arterial roads and
 * freeways DTP coordinates, CC BY 4.0, the same key as the unplanned feed, refreshed by
 * DTP every 30 minutes. Pure, so it runs under Node tests as well as on the Worker.
 *
 * Seen in the first real read (29 Dec 2026): about 10,000 records, most of them a permit for
 * months or years with set hours each week (Monday "8:00 PM" for "PT-15H0M", that is to 5 am).
 * So only closures of roads and ramps (DTP's impact "Closures", less lanes closed) that are on at
 * this moment go to the phones, each with the time its stint ends.
 */
import type { Closure } from "./closures.ts";

export const PLANNED_FEED = "https://api.opendata.transport.vic.gov.au/opendata/roads/disruptions/planned/v1/?format=GeoJson";
/** Pages are chained by a token; a run takes at most this many. */
export const PLANNED_MAX_PAGES = 20;

type Part = { type?: string; coordinates?: unknown; geometries?: Part[] };
export type Recurrence = { startDay?: string; daysDuration?: number; startTime?: string; duration?: string; allDay?: boolean };
type Props = {
	id?: string; status?: string; closedRoadName?: string; startIntersectionRoadName?: string; startIntersectionLocality?: string;
	eventType?: string; eventSubtype?: string; eventDueTo?: string;
	impact?: { direction?: string; impactType?: string; delay?: string; numberLanesImpacted?: string; speedLimitOnSite?: string };
	duration?: { start?: string; end?: string; recurrences?: Recurrence[] };
	description?: string; lastUpdated?: string;
};
export type PlannedFeature = { type?: string; geometry?: Part | null; properties?: Props };
export type PlannedPage = { features?: PlannedFeature[]; nextPageDetails?: { nextPageToken?: string; hasMoreRecords?: boolean } };

/** As kept in planned.json: every record, with what is needed to tell when it is on. */
export type Planned = Closure & { works: string | null; category: string | null; from: string | null; to: string | null; rec: Recurrence[] };
/** As sent to phones in closures.json: on now, until `until` (ms), in these hours. */
export type PlannedNow = Closure & { planned: true; until: number | null; hours: string | null; bridge?: true };

const r5 = (v: number) => Math.round(v * 1e5) / 1e5;
/** Fewer points than the unplanned feed's 40: there are many more of these. */
const MAX_POINTS = 16;
const DAY = 1440, WEEK = 7 * DAY;
const clean = (s: string | undefined | null) => (s && String(s).trim() ? String(s).trim().replace(/\s+/g, " ").slice(0, 400) : null);
const isPair = (c: unknown): c is [number, number] => Array.isArray(c) && c.length >= 2 && Number.isFinite(c[0]) && Number.isFinite(c[1]);

/** Each length of road (or lone point) in the geometry, however it is nested. */
function parts(g: Part | null | undefined): [number, number][][] {
	if (!g) return [];
	if (Array.isArray(g.geometries)) return g.geometries.flatMap(parts);
	const c = g.coordinates;
	if (isPair(c)) return [[c]];
	if (Array.isArray(c) && c.every(isPair)) return g.type === "MultiPoint" ? c.map((p) => [p]) : [c];
	if (Array.isArray(c)) return c.flatMap((x) => parts({ type: g.type === "MultiPolygon" ? "Polygon" : "LineString", coordinates: x }));
	return [];
}

function thin(cs: [number, number][]): [number, number][] {
	const step = Math.max(1, Math.ceil(cs.length / MAX_POINTS));
	return cs.filter((_, i) => i % step === 0 || i === cs.length - 1).map((c) => [r5(c[0]), r5(c[1])]);
}

// ---- Time: DTP writes local Melbourne time with no offset in some records, UTC in others ----

const MELB = new Intl.DateTimeFormat("en-AU", {
	timeZone: "Australia/Melbourne", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "long",
});
function melb(ms: number) {
	const p = Object.fromEntries(MELB.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
	const wall = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
	return { weekday: p.weekday, minutes: +p.hour * 60 + +p.minute, offset: Math.round((wall - Math.floor(ms / 60_000) * 60_000) / 60_000) };
}
const melbOffsets = new Map<string, number>();
function melbOffset(key: string, asUtc: number): number {
	const have = melbOffsets.get(key);
	if (have !== undefined) return have;
	const off = melb(asUtc).offset;
	if (melbOffsets.size >= 512) melbOffsets.clear();
	melbOffsets.set(key, off);
	return off;
}
/** A DTP time to ms: with Z or an offset as given, without one as Melbourne time. */
export function timeOf(s: string | null): number {
	if (!s) return NaN;
	if (/(Z|[+-]\d\d:?\d\d)$/.test(s)) return Date.parse(s);
	const asUtc = Date.parse(`${s}Z`);
	return Number.isFinite(asUtc) ? asUtc - melbOffset(s.slice(0, 13), asUtc) * 60_000 : NaN;
}

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
/** "8:00 PM", "21:00" or "07:00:00" to minutes after midnight. */
export function clock(t: string | undefined): number | null {
	const m = /^\s*(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?\s*$/i.exec(t ?? "");
	if (!m) return null;
	let h = +m[1] % (m[3] ? 12 : 24);
	if (m[3]?.toUpperCase() === "PM") h += 12;
	return h * 60 + +m[2];
}
/** "PT10H0M", "PT7H" or "PT-15H0M" to minutes. A negative one ends that many hours before its start time, the next day. */
export function span(d: string | undefined): number | null {
	const m = /^PT(-?\d+)H(?:(-?\d+)M)?$/i.exec((d ?? "").trim());
	if (!m) return null;
	const v = +m[1] * 60 + Math.sign(+m[1] || 1) * Math.abs(+(m[2] ?? 0));
	return ((v % DAY) + DAY) % DAY || DAY;
}
type Stint = { start: number; length: number };
/** Each weekly stint as minutes after Monday 00:00 and a length. */
function stints(rs: Recurrence[]): Stint[] {
	return rs.flatMap((r) => {
		const d = DAYS.indexOf(r.startDay ?? ""), n = Math.max(1, r.daysDuration ?? 1);
		if (d < 0) return [];
		if (r.allDay) return [{ start: d * DAY, length: n * DAY }];
		const c = clock(r.startTime), l = span(r.duration);
		return c === null || l === null ? [] : [{ start: d * DAY + c, length: (n - 1) * DAY + l }];
	});
}
const hhmm = (m: number) => `${String(Math.floor((m % DAY) / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** The hours, as "20:00 to 05:00", when the works don't run all day. */
export function hoursOf(rs: Recurrence[]): string | null {
	const said = [...new Set(stints(rs).filter((s) => s.length < DAY).map((s) => `${hhmm(s.start)} to ${hhmm(s.start + s.length)}`))];
	return said.length ? said.slice(0, 2).join(", ") : null;
}

/** When the stint on now ends (ms), or null when the works are not on now. */
export function onUntil(c: Planned, now: number, atNow?: number): number | null {
	if (c.status && /inactive|cancel|complete|reopened/i.test(c.status)) return null;
	const from = timeOf(c.from), to = timeOf(c.to);
	if ((Number.isFinite(from) && from > now) || (Number.isFinite(to) && to < now)) return null;
	const end = Number.isFinite(to) ? to : null;
	if (!c.rec.length) return end;
	const at = atNow ?? (() => { const t = melb(now); return DAYS.indexOf(t.weekday) * DAY + t.minutes; })();
	let best: number | null = null;
	for (const s of stints(c.rec)) for (const shift of [-WEEK, 0]) {
		const a = s.start + shift;
		if (a <= at && at < a + s.length) best = Math.max(best ?? 0, now + (a + s.length - at) * 60_000);
	}
	return best === null ? null : end === null ? best : Math.min(best, end);
}

/** What the works do to traffic, in DTP's own words where the description gives them: "Entry ramp closed". */
export function impactOf(description: string | null, impactType: string | null): string | null {
	const m = /Impact to traffic will be ([^.]+?)\s*\./i.exec(description ?? "");
	const said = m?.[1]?.trim();
	return said ? said[0].toUpperCase() + said.slice(1) : impactType;
}

/** The kind of works, from the start of DTP's description ("Road Maintenance Works activities occurring between ..."). */
export function worksOf(description: string | null): string | null {
	const m = /^(.{3,80}?) activities occurring/i.exec(description ?? "");
	return m ? m[1].trim() : description && description.length <= 120 ? description : null;
}

/** One record to a closure per length of road. Ids carry the part, so lengths don't replace each other. */
export function toPlanned(f: PlannedFeature): Planned[] {
	const p = f.properties ?? {};
	if (!p.id) return [];
	const ls = parts(f.geometry).filter((l) => l.length);
	const description = clean(p.description), category = clean(p.impact?.impactType);
	const base = {
		works: worksOf(description),
		road: clean(p.closedRoadName), type: clean(p.eventType) ?? "Planned works", subtype: clean(p.eventSubtype),
		status: clean(p.status), impact: impactOf(description, category), description, updated: clean(p.lastUpdated),
		category, from: clean(p.duration?.start), to: clean(p.duration?.end), rec: (p.duration?.recurrences ?? []).slice(0, 14),
	};
	return ls.map((l, i) => ({ id: `planned:${p.id}${ls.length > 1 ? `#${i}` : ""}`, ...base, at: thin(l) }));
}

/** All pages to one list, repeats once, in a stable order. */
export function plannedOf(pages: PlannedPage[]): Planned[] {
	const seen = new Map<string, Planned>();
	for (const pg of pages) for (const f of pg.features ?? []) for (const c of toPlanned(f)) seen.set(c.id, c);
	return [...seen.values()].sort((a, b) => a.id.localeCompare(b.id));
}

/** The closures among them that are on now, for the phones: roads and ramps. Lanes closed, blocked or affected are left out, and
 * the same closure listed twice (DTP often has one per permit) goes once. The long description is
 * cut to the kind of works, to keep the file small. */
export function closedNow(items: Planned[], now: number): PlannedNow[] {
	const out: PlannedNow[] = [], seen = new Map<string, PlannedNow>();
	const t = melb(now), atNow = DAYS.indexOf(t.weekday) * DAY + t.minutes;
	for (const c of items) {
		if (!/^closures?$/i.test(c.category ?? "") || /^lanes?\b/i.test(c.impact ?? "")) continue;
		const until = onUntil(c, now, atNow);
		if (until === null && (c.rec.length || Number.isFinite(timeOf(c.to)))) continue;
		const key = JSON.stringify([c.road, c.impact, c.at]), had = seen.get(key);
		if (had) { if ((until ?? Infinity) > (had.until ?? Infinity)) had.until = until; continue; }
		const { category: _c, from: _f, to: _t, rec, works, description: full, ...rest } = c;
		const bridge = /\bbridge\b/i.test(`${c.road ?? ""} ${full ?? ""}`);
		const p: PlannedNow = { ...rest, description: works, planned: true, until, hours: hoursOf(rec), ...(bridge && { bridge: true as const }) };
		seen.set(key, p);
		out.push(p);
	}
	return out;
}
