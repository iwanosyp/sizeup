# Sizeup Worker

One Cloudflare Worker (decision D7, roadmap N5). Every two minutes it fetches DTP's
**Unplanned Disruptions - Road** (v3) with one key, trims it to what the app shows,
and writes `closures.json` to the packs bucket in R2, next to the district packs.
It also passes on CFA's public incidents feed (CC BY 4.0, D34) as `incidents.json`, unchanged but for
`sizeupFetched`, the time it was read: the browser version reads that (S28), since CFA's site doesn't let a
web page read the feed. Phones still read CFA directly. Since 26 Dec 2026.
**Planned works are off since 31 Dec 2026 (D106).** Reading them took more CPU than the Worker is allowed, and
stopped the live closures too. `PLANNED_ON` in `src/index.ts` turns them back on: don't, on the free Workers plan,
until the read is made lighter. How they work when on:

From 29 Dec 2026 it also read DTP's **Planned Disruptions - Road** (v1, same key, CC BY 4.0, D81) every
10 minutes into `planned.json` (every record, kept for the Worker; a fault leaves the last good list, with the
fault noted). DTP lists about 10,000 records, most of them a permit for months or years with set hours each
week ("8:00 PM" for "PT-15H0M", that is to 5 am). Only closures of roads and ramps (DTP's impact "Closures",
in DTP's words from the description, less "Lanes closed") on at that moment go into `closures.json`, marked
`planned`, with `until` (when the stint ends, so the app drops it then) and `hours`; the same closure listed
twice goes once. Lanes closed, blocked or affected are left out: on the night of 29 Dec that left about 420 of 1,550, mostly
freeway ramps. Times with no offset are Melbourne time.

Since 30 Dec 2026 it also keeps a **fire log** for checking the app's one fire, one row rule (D84, plan step 2):
every 15 minutes it reads VicEmergency's `osom-geojson.json` and adds CFA's and DEECA's fires (points, ids,
times, status, resources, size) and each burn area's id, name and box to `fire-log/YYYY-MM-DD.json` (UTC day).
The burn areas go in only when their ids change. Only what the public feed already shows, never its contact
fields or long text, and nothing from a phone. `node app/tools/fire-join-check.mjs DAY ...` runs the rule over it.
Turn it off once the check is done.
Phones fetch that one statewide file, so the key never reaches a phone and the
fetch says nothing about where a job is.

The file is rewritten when the closures change, and at least every 10 minutes so the
app can tell a quiet feed from a stale one. The app hides a snapshot over 3 hours old.

**Live** on the Sizeup account since 25 Dec 2026, every 2 minutes. Its key is DTP's Subscription Key (the
portal's Data Platform API token is refused with 401 MessageBlocked). With no key it does nothing. The key has no expiry date in the DTP portal (Alex, 26 Dec 2026); if DTP ever refuses it, make a new Subscription Key in the portal and put it in with `npx wrangler secret put DTP_KEY`. It writes to the `sizeup-live` bucket, and phones read it at `https://live.sizeup.au/closures.json` (D32).

```sh
npm ci
npm test          # trimming DTP records, paging, writing only on change (fake R2 and fetch)
npm run typecheck
# Deploying (Sizeup account only; the token is injected by the cloud environment):
# npx wrangler secret put DTP_KEY
# npx wrangler deploy
```

DTP allows 20 calls a minute; a run makes at most 10 (500 records a page). Field names
come from DTP's v3 OpenAPI file, and matched the live feed on 25 Dec 2026. DTP's `updated` times are
Melbourne local time, with no offset.

Closures: Department of Transport and Planning, CC BY 4.0.

## The photo Worker

`photo/` is a second, separate Worker, `sizeup-photo` (N26, D92): `maps.sizeup.au/aerial/2026/{z}/{x}/{y}.webp`, zoom 14 to 17, from the squares `packs/aerial.py` copies there. It only reads, and its logs stay off: a tile's address shows roughly where a phone's map is looking (D85). Everything else on `maps.sizeup.au` still comes straight from the bucket.

Deploy from `worker/`: `CLOUDFLARE_API_TOKEN=placeholder npx wrangler deploy -c photo/wrangler.jsonc`. Its route, `maps.sizeup.au/aerial/*`, was added by hand in the Cloudflare dashboard (30 Dec 2026): the session's token can't change routes, so Wrangler uploads new code and then reports an error on the route.

## The crash report Worker

`reports/` is a third Worker, `sizeup-reports` (B17, D107, `docs/crash-alerts.md` (not in the public copy)): it takes a phone's short crash report at `report.sizeup.au`, keeps it in a bucket with no public address, and tells Alex about a new kind of crash through Better Stack. It uses `app/src/crash.ts` to drop anything that isn't allowed. Logs stay off.

Once, before the first deploy: make the `sizeup-reports` bucket (`npx wrangler r2 bucket create sizeup-reports`); make a Better Stack heartbeat, "Sizeup crash reports", every hour with 30 minutes' grace, by email; then deploy, and put its address in with `npx wrangler secret put CRASH_HEARTBEAT_URL -c reports/wrangler.jsonc`.

Deploy from `worker/`: `CLOUDFLARE_API_TOKEN=placeholder npx wrangler deploy -c reports/wrangler.jsonc`. Read the reports with `node scripts/crashes.mjs` from the top folder.
