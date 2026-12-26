# Sizeup Worker

One Cloudflare Worker (decision D7, roadmap N5). Every two minutes it fetches DTP's
**Unplanned Disruptions - Road** (v3) with one key, trims it to what the app shows,
and writes `closures.json` to the packs bucket in R2, next to the district packs.
It also passes on CFA's public incidents feed (CC BY 4.0, D34) as `incidents.json`, unchanged but for
`sizeupFetched`, the time it was read: the browser version reads that (S28), since CFA's site doesn't let a
web page read the feed. Phones still read CFA directly. Since 26 Dec 2026.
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
