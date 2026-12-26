# Website, Play, the light lock and the browser version

Plan, 26 Dec 2026. The steps, in order, are in `docs/go-live.md` (not in the public copy). The nine pages have been live since 26 Dec 2026. Decisions D38, D39 and D41; steps N20, N21, S28 and L9 in `docs/roadmap.md` (not in the public copy).

## Order

**Changed 26 Dec 2026 (D43, Alex):** S28 and L9 come first; the Play part of N20 waits. S28 no longer waits on N20.

| Step | What | Done when | Waits on |
| --- | --- | --- | --- |
| 1. N20 Play and the site | Play internal testing, and `sizeup.au` with its pages | The privacy policy is live and a tester has installed Sizeup from Play | `support@` and `privacy@sizeup.au`, the upload key, the Play account, the N7 gates before anyone but Alex |
| 2. N21 The light lock | `maps.sizeup.au` and `live.sizeup.au` answer only the app and `app.sizeup.au` | A download works in the app; a plain request is refused | A build that sends the header on every phone in use |
| 3. S28 Browser trial | Can a real iPhone do it? | Pass or fail on each question below | N20 |
| 4. L9 `app.sizeup.au` | The browser version, linked from the landing page | Its own gates are met | S28 passing |

## The site (N20)

- **Drafted** in `site/`: the front page with a made-up job to tap through, Get the app, Data (sources and how often each updates), Privacy, Security, Report a problem, Help, What's new, Who makes Sizeup. The Play listing is in `docs/store-listing.md`.
- Privacy and sources come from the app's own files, so the two can't differ. No cookies, analytics or forms: reports are emails the person sends.
- `node build.mjs --live` refuses to build until both addresses have been tested.
- Store and browser links stay as "Not out yet" until there is something to link to.

## The light lock (N21, D38)

The worry is scrapers running up the bill (Alex). By Cloudflare's R2 prices, read 26 Dec 2026, that risk is small: downloads are free, the first 10 million reads a month are free, and after that a million reads cost US$0.36. A whole district is about 7 reads. So the lock is kept simple, and never at the cost of a member's download.

1. The app sends a header naming itself with every request to the two hosts. It is not a secret: anyone can read it in the app. Built 26 Dec 2026 (Alex said yes): `X-Sizeup-App: 1`, the same on every phone, only to these two hosts and never to a host set in Offline maps (`labelFor` in `app/src/packs.ts`).
2. Browsers: only `https://app.sizeup.au` is allowed to read the files (CORS on both buckets).
3. A Cloudflare custom rule refuses requests to the two hosts with neither the header nor that origin. The free plan has five of these.
4. The free plan's one rate limit rule, by internet address over 10 seconds. Set it well above a whole station downloading on one Wi-Fi.
5. A billing notification on the Sizeup account.

**What it doesn't do:** stop someone who copies the header. The data is public and openly licensed anyway. Check the CC BY and ODbL terms on limiting access before turning it on.

**Order matters.** Switched on first, the rule would stop downloads on every build already out. Ship the header, see it arrive, then turn the rule on. Two things outside the app read `maps.sizeup.au` and need the header first: the weekly pack build (`packs/weekly.sh`, `packs/upload.sh`) and the Better Stack check on the district 7 manifest (B12). Turning the rule off is the way back.

## The browser version (S28 then L9, D39)

For everyone, but designed for iPhone first, because an iPhone app needs a paid Apple membership, a Mac or build service, and native code we don't have (L3). Android members are pointed to the Play app: SAS can open it, and a browser can't be opened that way.

S28 asks, on a real iPhone, with made-up jobs:

| Question | Pass |
| --- | --- |
| Does routing run in the browser? (26 Dec 2026: yes in Chromium, directions and hydrants by road from the built-in area and district 7; an iPhone still to run) | A route and hydrant distances from a district pack, close to the app's time |
| Does it work with no signal? | Opens and does a whole job in flight mode |
| Do the maps stay? | Still there after two weeks unused, from the home screen. Safari can clear a site's storage after about 7 days unused if it isn't on the home screen |
| Is it quick enough? | Never slower to directions than what members do now |
| Is it readable and does location work? | Map, voice and position hold up for a whole drive, as a passenger |

If routing fails, the choice is a smaller version (map, water, wind and roads, with directions handed to Apple Maps, which would send the job out and need Alex's yes) or waiting for L3.

Rules it keeps:

- **Whole districts only.** Reading the map piece by piece would show our host roughly where the job is (G5).
- **CFA's feed** can't be read by a browser on another site (checked 26 Dec 2026: no cross-site permission). The Worker passes on the statewide file as `live.sizeup.au/incidents.json`, every 2 minutes, since 26 Dec 2026 (Alex).
- **The gates still apply.** A web address open to anyone is a release. It sits behind a sign-in for invited testers until one real iPhone passes S28, then opens to everyone (D45).

## Waiting on Alex

- `support@sizeup.au` and `privacy@sizeup.au`, on Proton, working since 26 Dec 2026. Proton's DNS records go in Cloudflare, and Cloudflare's Email Routing stays off: only one of them can receive the domain's mail.
- Play account, upload key, a second Android phone (`docs/test-group.md` (not in the public copy)).

Settled 26 Dec 2026 (Alex): the name on the policy and listing is Sizeup, which Google allows as long as the policy names the app (it can also show a personal account's legal name and country on Play); `privacy@sizeup.au` in the privacy policy and `support@sizeup.au` for everything else; emails are deleted within 12 months; someone with an iPhone can run S28.
