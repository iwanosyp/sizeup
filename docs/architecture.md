# Sizeup architecture

Status: decided and built, updated 26 Dec 2026. AR1 to AR7 are decided and N1 to N16 (steps 1 and 2) are built on this design; "As built" below says what exists now. The proposal sections after it are kept as the record of how each choice was made. Roadmap: `docs/roadmap.md` (not in the public copy). Spikes that feed this: S1 offline maps, S2 and S2b hydrants, S3 feed archive, S7 SAS hand-off, S12 platform, S16 own routing.

## What the architecture has to do

1. **The job card never waits for the network.** A crew member opens a job on a truck with one bar of signal or none. Everything the card needs (map, water points, route, past incidents) is already on the phone.
2. **iPhone and Android apps first, website second.** The apps are the offline product. The website is for the project page, share links and maybe a read-only card.
3. **One part-time developer.** Few moving parts, no servers to patch, nothing that pages someone at 2 am.
4. **Free to run, or close to it.** Open data, open source, free tiers.
5. **Private by default.** Job details from SAS stay on the phone. No accounts at launch.

## As built (26 Dec 2026)

- **Phone app** (`app/`): React Native with Expo, TypeScript, Android first (D3). The job comes in from SAS or a `geo:` link, a share, the clipboard or typing, and is held in memory only. The job map fills the screen, with the point, the two nearest hydrants labelled, every other hydrant as a dot, the wind and any warnings. A point that is not exact has to be checked first. Directions run in the app; Google Maps is offered only when Sizeup can't give directions (D21). They start by themselves for an exact address tapped in the list or an exact link (`check.ts` decides), otherwise from Go; the job stays in a small map, and arriving opens the job map (N10 steps 3 and 4). While they run, the phone's position, only while a job is open and Sizeup is on the screen, is followed along a Valhalla route from the job's district pack, turns are spoken by the phone's own voice, and closures, limits, fords, gates and fires from CFA's feed on the route are shown ahead. Satellite hotspots from DEA Hotspots show on the job and directions maps as estimates (N12, `hotspots.ts`). With a truck set in Settings, a load or height limit it can't use is kept off by itself (N11, `truck.ts`, `incidents.ts`). A job has two pages, Map and Job, swapped by a tap or a swipe on a strip along the bottom (N19, D33, `PageStrip.tsx`): Map is the job map, then directions; Job (`JobPage.tsx`, N16) is a close map with the hydrants numbered, then glance rows that open: On the way (while directions run), Water (with the unverified water switch), Roads, Conditions and Fires nearby now (`glance.ts`). Stop directions ends the spoken turns and keeps the job; Finish job asks first (D24). The address screen has the Sizeup mark, a Menu bottom left and Paste the job bottom right; with location already allowed, its list puts the nearest places first (D29). Every time on screen is on the phone's own clock, through `time.ts` (D31). The pages sit side by side and slide, so directions keep going while the Job page shows. Under both, and not moving with them, are the strip and one bar (`JobScreen.tsx`): the time and Directions, the time left on the way, or the hydrant tapped on either page's map. The menu is three bars on the strip, which stays under it; the maps have a button for layers and map controls only (D46). Closures and hazards, and limits, fords and seasonal closures, are drawn on both maps with the closed length (`roadMarks.ts` decides, `RoadMarksLayer.tsx` draws, images from `app/tools/road-icons.mjs`), each with a switch that lasts for one job; closures are read again every 5 minutes while a job or a deployment is open. A finished deployment is kept on the phone as its own file, and nothing in it reaches a job or an open deployment (`pastStore.ts`, N24). The deployment map has the same marks, measured from the truck (`deploymentRoads.ts`, D47). A menu goes over either page: the incidents map (every incident in CFA's feed, `IncidentsMap.tsx`; since N14 the feed is read while a job is open, and its incidents are also on the job and directions maps as map images, `IncidentLayer.tsx`, made from `iconPaths.ts` by `app/tools/incident-icons.mjs`), Warnings (which waits on terms for the VicEmergency feed), This job (move the point, finish job), Settings, Sources and about (the source, licence and date of every item, what Sizeup is, what leaves the phone) and How did it go?. The wind moves on the job map and the directions map, not the small map or the close map, as streaks the map draws, each on its own clock (`wind.ts`, `WindLayer.tsx`, N13 step 2), and can be switched off.
- **Topo layer** (`packs/topo.py`, `app/src/topo.ts`, `app/src/TopoLayer.tsx`): Vicmap contours and tracks as lines from each pack's `topo.pmtiles`, off until the member turns Topo on (D36). Its layers are always in the map, hidden when off, so switching it on never covers the route. A pack older than format 6 has nearly no contours in it, so topo draws nothing from one; the rest of a format 5 pack still works.
- **Native modules:** `modules/sizeup-intent` (the link or share that opened the app) and `modules/sizeup-routing` (Valhalla on the phone, through `valhalla-mobile`). Maps through `@maplibre/maplibre-react-native` and PMTiles.
- **District packs** (`packs/build.py`, format 6): one per CFA district (21), each with `basemap.pmtiles`, `addresses.sqlite`, `water.sqlite`, `routing.tar`, `roads.sqlite` and `topo.pmtiles`, plus a manifest with each file's size and SHA-256, written last. District 7 is about 50 MB (map 18.1, addresses 10.8, water 2.5, routing 8.2, roads 5.3, contours and tracks 4.9). A Bellarine test area is carried in the app.
- **Closures Worker** (`worker/`): live on the Sizeup Cloudflare account since 25 Dec 2026. Every 2 minutes it reads DTP's Unplanned Disruptions - Road with DTP's Subscription Key (a Worker secret), and writes one statewide `closures.json` to the `sizeup-live` R2 bucket, served at `live.sizeup.au` (D32) when it changes, or every 10 minutes. With no key it does nothing. Workers Logs are on. Deployed with wrangler from a cloud session, with the deploy token kept on that environment.
- **Ways out from the phone** (the same list as Sources and about, `safety.ts`): Open-Meteo gets the job's area rounded to 0.1° (about 10 km); CFA's incidents feed and DEA Hotspots are read for the whole state, so they learn nothing about the job; a Google Maps short link is read to find where it points; the pack host serves whole districts and the closures file; Google Maps and Waze get the point when tapped; the phone's position is never sent or kept; feedback goes only where the member shares it. The browser version also signs testers in through Cloudflare Access (their email, for a code), and reads CFA's feed from the Worker's copy at `live.sizeup.au/incidents.json`.
- **Not live yet:** `sizeup.au` is active (26 Dec 2026). `maps.sizeup.au` serves district packs from `sizeup-maps` and `live.sizeup.au` serves closures from `sizeup-live` (D32), so phones can fetch closures. All 21 districts are on `maps.sizeup.au` as format 6 (26 Dec 2026, N18). The weekly build is `packs/weekly.sh` in a cloud session (D40), not yet on its schedule. The website is live at `sizeup.au` (26 Dec 2026): nine pages (N20), as a small Worker carrying the pages (`site/`), since Pages uploads don't work through the cloud sessions' proxy. The S3 feed log runs every minute into a private bucket, for Alex's own analysis (D2). Better Stack watches them (B12): each Worker calls its heartbeat after a good run, and two keyword checks read `sizeup.au/privacy` and a district manifest every 30 minutes. A heartbeat call carries nothing but the call itself.
- **Browser version** (S28, D44, `web/`, `app/modules/sizeup-routing/web/`): Valhalla 3.9.3 compiled to WebAssembly, with the same open, route and matrix as the Android module; `app.sizeup.au` behind Cloudflare Access, served from the `sizeup-app` bucket. The app itself in the browser: `app/web/` swaps the map, files, databases, routing, Back and launch links for browser versions (`app/web/README.md`); a service worker keeps it offline.
- **Tests:** 156 logic tests (`npm test`), 146 screen tests (`npm run test:ui`) and 6 Worker tests (26 Dec 2026).

## The whole system, back end to front end

```mermaid
flowchart LR
  subgraph Sources["Open data sources"]
    VH["Vicmap Hydro<br/>hydrants and water points<br/>CC BY 4.0"]
    VE["VicEmergency feed<br/>incidents and warnings"]
    OV["Vicmap Transport roads<br/>and DTP speed zones, CC BY 4.0"]
    PT["Protomaps basemap<br/>from OpenStreetMap, ODbL"]
    WX["Weather<br/>Open-Meteo, CC BY 4.0 (S8)"]
    DTP["DTP Unplanned Disruptions - Road<br/>CC BY 4.0"]
    DEA["DEA Hotspots<br/>Geoscience Australia"]
  end

  subgraph Build["Build: GitHub Actions, weekly and on demand"]
    B1["Water points pack<br/>SQLite per area"]
    B2["Routing tiles<br/>Valhalla per area"]
    B3["Basemap<br/>PMTiles per area"]
    B4["Past incidents<br/>per area"]
    MF["Manifest<br/>versions and checksums"]
  end

  subgraph CF["Cloudflare, separate Sizeup account"]
    WK["Closures Worker<br/>every 2 minutes, live"]
    AR["Feed log Worker (S3)<br/>every minute, private"]
    R2[("R2 storage<br/>packs, manifest, feed archive")]
    CDN["maps.sizeup.au and live.sizeup.au<br/>served from R2 (D32)"]
    PG["Pages<br/>website"]
  end

  subgraph Phone["Phone app, iPhone and Android"]
    DL["Pack downloader<br/>Wi-Fi at the station"]
    DB[("On-device store<br/>packs and settings")]
    JC["Job card"]
    MAP["MapLibre map"]
    RT["Valhalla routing<br/>on the phone"]
    IN["Job input<br/>share sheet, clipboard, link"]
  end

  SAS["SAS / pager app"] -->|"share or copy"| IN
  VH --> B1
  OV --> B2
  PT --> B3
  DTP --> WK --> R2
  VE -.-> AR -.-> R2
  R2 -.-> B4
  B1 & B2 & B3 & B4 --> MF
  B1 & B2 & B3 & B4 & MF -->|"upload"| R2
  R2 --> CDN --> DL --> DB
  DB --> JC & MAP & RT
  IN --> JC
  RT --> JC
  WX -.->|"live, only if signal"| JC
  VE -.->|"live, whole state"| JC
  DEA -.->|"live, whole state"| JC
  JC -.->|"only when Sizeup cannot give directions"| NAV["Google Maps"]
  PG --- WEB["Website<br/>project page, share links"]
```

How to read it: the left half runs on GitHub and Cloudflare with nobody watching; the right half runs on the phone and works with no signal. At job time the phone reads only what is optional and live: weather for the job's rough area, and CFA incidents and hotspots for the whole state. Dotted lines are optional or not built yet.

## Proposals

There are three choices to make. The first is the big one.

### 1. Phone app stack (**Decision**)

| | A. Flutter | B. React Native with Expo | C. Kotlin Multiplatform (Compose) | D. Capacitor | E. Native (Kotlin and Swift) | F. Website only (installable web app) |
| --- | --- | --- | --- | --- | --- | --- |
| Language | Dart | TypeScript | Kotlin | TypeScript, HTML, CSS | Two: Kotlin and Swift | TypeScript |
| One code base for both phones | Yes | Yes | Yes (logic and screens) | Yes | No, two apps | Yes |
| Offline maps (MapLibre) | Native map, `maplibre_gl` plugin | Native map, `maplibre-react-native` (a MapLibre project), offline packs | Native map, `maplibre-compose` (newer) | MapLibre GL JS in a web view; heavier | Best | Same as D, but storage can be wiped |
| Routing on the phone (Valhalla, spike S16) | Ferrostar has a Flutter binding; or Valhalla through a small native plugin | Ferrostar binding is newer and community-built (to check); or our own Expo native module | Best fit: Ferrostar is built for Kotlin and Swift | Native plugin written in Kotlin and Swift | Valhalla Mobile and Ferrostar directly | Not realistic (no native code) |
| Share sheet target, clipboard, links from SAS (spike S7) | Plugins exist; small native bits | Community modules; Expo native modules for the rest | Kotlin on Android; Swift bits on iPhone | Plugins exist; small native bits | Full control | Android share target only; iPhone very limited |
| Storage that is not wiped | Yes | Yes | Yes | Yes | Yes | **No on iPhone**: Safari can clear site data after 7 days unused unless the app is added to the home screen |
| iPhone builds without a Mac | Through a build service (Codemagic, or GitHub macOS runners) | Yes, Expo's cloud builds (free tier has a monthly limit) | Through a build service | Through a build service | Through a build service | Not needed |
| Look and speed | Very smooth, draws its own controls | Native controls, smooth | Native on Android; good on iPhone | Good; a web page inside an app | Best | Good |
| Web version from the same code | Possible but weak | Fine for simple screens (React Native Web) | No useful web output | Yes, the same code runs as the website | No | It is the website |
| Community and help | Large | Largest | Smaller, iPhone side newer | Medium | Large, split in two | Large |
| Upkeep | Low: one tool chain | Medium: library and Expo SDK upgrades | Medium | Medium | High | Low |
| Effort for one part-time developer | Medium | Medium | Medium to high | Low to medium | High (twice the work) | Lowest, but fails the offline goal |
| Main risk | Learning Dart; plugin quality varies | Routing binding maturity; upgrade churn | Fewer people to learn from; Mac needed | Map in a web view; native plugins needed anyway | Time | iPhone storage and SAS hand-off |

Also looked at and ruled out: .NET MAUI (weak offline MapLibre support), NativeScript (small community), Tauri mobile (web view, young), and a shared Rust core with two native apps (how Ferrostar itself is built; too much for one person).

**Shortlist: A, Flutter, and B, React Native with Expo.** Spike S12 builds the same small test app in both and settles it on a real phone.

**Decided 24 Dec 2026: B, React Native with Expo** (D3). S12 found both could do everything, with no speed difference anyone would notice. React Native used 70 to 120 MB less memory in every run, its native module for Valhalla was simpler, and it shares TypeScript with the Worker. The notes below are kept as they were written before the spike.

- **Lean: Flutter**, if Alex is happy to learn Dart: fewest moving parts, a working Ferrostar binding, native map.
- **React Native with Expo** if Alex would rather stay in TypeScript: native map, cloud iPhone builds without a Mac, the largest community. Better than Capacitor because the map is native.
- **Kotlin Multiplatform** only if Alex already knows or wants Kotlin. **Capacitor** is now the weakest of the four shared options. **E** is too much for one person; **F** is ruled out by iPhone storage.

Either way, the website stays a small separate static site.

### 2. Back end

| | 1. Static files (recommended) | 2. Small API server | 3. Hosted back end (Supabase or Firebase) |
| --- | --- | --- | --- |
| What it is | GitHub Actions builds packs; R2 serves them; one Worker archives the feed | A server or container answering API calls (for example on Fly.io or Cloud Run) | A managed database with logins and an API |
| Works when the phone is offline | Yes, the phone already has the packs | Only what was cached | Only what was cached |
| Cost | Free tier (R2 10 GB, no download fees; Workers free plan) | A few dollars to tens of dollars a month | Free tier, then paid |
| Things that can break at 2 am | Almost none: files on a CDN | The server, its database, its updates | The provider's limits and changes |
| Good for later features | Push alerts need a small addition (roadmap L6) | Anything | Accounts, sync, sharing |
| Lock-in | Low: files can move to any host | Low | Medium to high |

**Recommendation: 1, static files.** Add a Worker endpoint only when a feature needs one (push alerts for a saved area, roadmap L6).

### 3. Website

| | Static site on Cloudflare Pages (recommended) | Same code as the app (React Native Web or Flutter web) |
| --- | --- | --- |
| Use | Project page, privacy policy, help, share links that open the app | A full web version of the card |
| Effort | Low (Astro or plain HTML) | Partly "free" with React Native, poor with Flutter |
| Offline | Not needed | Unreliable on iPhone |

**Recommendation: static site.** A read-only web card can come later if share links prove useful (spike S4).

## Offline packs

A pack is everything for one CFA district (AR5), built weekly and downloaded on Wi-Fi. The sizes below are from the spikes; the built district 7 pack is in "As built" above. Past incidents are not in the packs yet (L1).

| Part | Format | Built from | Rough size per area |
| --- | --- | --- | --- |
| Basemap | PMTiles (vector tiles) | Protomaps build of OpenStreetMap, plus a Vicmap tracks layer | 4 MB for the Bellarine, 21 MB for Geelong, the Bellarine and the Surf Coast; Victoria 171 MB (spike S1) |
| Water points | SQLite with an R-tree | Vicmap Hydro: hydrants, tanks, dams | About 1 MB to download per area; all Victoria's hydrants 7.4 MB (spike S2) |
| Addresses | SQLite | Vicmap Address, roads and localities | 0.3 MB gzipped for a farming area, 5.3 MB for Geelong and the Bellarine; found on the phone, never sent (spike S10) |
| Routing | Valhalla tiles, gzipped tar | Vicmap Transport and DTP Speed Zones (spikes S16, S11) | 2.3 MB for Geelong and the Bellarine |
| Past incidents | SQLite | Feed archive (spike S3) | Under 1 MB |
| Manifest | JSON: version, date, checksum, size, licence notes | All of the above | Tiny |

The phone checks the manifest when it has signal, downloads only what changed, checks the checksum, and swaps the new pack in whole, so a half-download never breaks the card.

## Deploy process

```mermaid
flowchart TB
  subgraph Code["Code changes"]
    PR["Pull request"] --> CI["GitHub Actions: tests, lint"]
    CI --> M["Merge to main"]
  end

  M --> WEB["Website: Cloudflare Pages builds and publishes"]
  M --> WRK["Worker: wrangler deploy from Actions"]

  subgraph Release["App release, on a version tag"]
    TAG["Tag vX.Y.Z"] --> BA["Build Android<br/>Linux runner"]
    TAG --> BI["Build iPhone<br/>macOS runner"]
    BA --> PI["Google Play internal testing"]
    BI --> TF["TestFlight"]
    PI --> PS["Staged roll-out on Play"]
    TF --> AS["App Store review and release"]
  end

  subgraph Data["Data packs, weekly cron and on demand"]
    CR["Scheduled workflow"] --> FE["Fetch sources"]
    FE --> BU["Build packs"]
    BU --> CK["Checks: counts, sizes, test routes"]
    CK -->|"pass"| UP["Upload to R2, then manifest last"]
    CK -->|"fail"| KEEP["Keep last week's packs, open an issue"]
  end
```

- **Code, as it works now:** each piece of work is built on a branch, `node scripts/check.mjs` runs everything, and `node scripts/session-check.mjs` runs it again on a clean commit and records the result on the `session-checks` branch before Alex agrees a merge to `main`. GitHub's own check runs on `main` only, to stay within the free allowance. The diagram shows the pull request flow planned for later.
- **Website and Worker:** planned to publish on merge to `main`. For now the Worker is deployed by hand with wrangler, from a cloud session, to the Sizeup account only.
- **Apps:** release on a version tag. Android builds on a free Linux runner; iPhone needs a macOS runner (free for public repositories on GitHub; Codemagic is the fallback). Signing keys live in GitHub Actions secrets, never in the repo. Testers get builds through Play internal testing and TestFlight first.
- **Data, as it works now:** `packs/weekly.sh` in a fresh cloud session each week (D40), uploading only districts that changed; GitHub Actions is out while its free allowance is used up. The plan below still holds otherwise:
- **Data:** a weekly workflow rebuilds packs. The manifest uploads last, so phones never see a half-published set. If checks fail, last week's packs stay live.
- **Environments:** `dev` (a developer's machine and a test R2 bucket) and `prod`. A separate staging site is not needed at this size; TestFlight and Play internal testing do that job for the apps.

## Dependencies

### Accounts and services

| What | Used for | Cost (check before signing up) | Notes |
| --- | --- | --- | --- |
| GitHub (`iwanosyp/firewise`) | Code, issues, Actions for builds and data packs | Free for public repositories | Already in place |
| Cloudflare, a **new Sizeup account** | R2 storage, Worker cron, Pages website, DNS | Free tiers; R2 has no download fees | Set up 25 Dec 2026 (`docs/cloudflare-setup.md` (not in the public copy)). Sizeup's own account, no other |
| DTP Open Data Platform | The Subscription Key for Unplanned Disruptions - Road | Free | Key set up 25 Dec 2026, kept only as the Worker's secret. The portal's Data Platform API token is a different thing and doesn't work for the feeds |
| Domain name | Website and `packs.` subdomain | About A$15 to A$40 a year | See domains below |
| Apple Developer Program | iPhone app, TestFlight | About A$149 a year | Needs a legal name or organisation on the listing |
| Google Play Console | Android app | US$25 once | Identity checks and a 12-tester closed test for new personal accounts |
| Weather, Open-Meteo (spike S8) | Wind and weather on the card | Free for non-profit use | Each phone calls it with the job's area rounded to about 10 km |
| Crash reports (optional) | Finding crashes | Free tiers (for example Sentry) | Off by default or opt-in, to keep the privacy promise |
| Push service (later, L6) | Alerts for a saved area | Free (Firebase Cloud Messaging, Apple Push) | Only when L6 is built |

### Domains

- **Check the name first** (spike S5): trade marks and app stores before buying anything.
- **Options:** `sizeup.au` (needs an Australian connection, which an Australian citizen or resident has), `sizeup.org.au` (needs an eligible non-profit organisation, so maybe later once there is an association), or `sizeup.app`. **`sizeup.au` is registered** (24 Dec 2026).
- **Set-up:** DNS on the Sizeup Cloudflare account; `sizeup.au` for the website, `maps.sizeup.au` for district packs and `live.sizeup.au` for closures and other live files (D32). App links (spike S4) need two small files on the website for iPhone and Android.

### Data and licences

| Source | Licence | What the app must do |
| --- | --- | --- |
| Vicmap Hydro (hydrants, water points) | CC BY 4.0 | Credit the State of Victoria (DTP) in the app |
| Vicmap Address, Vicmap localities | CC BY 4.0 | Credit the State of Victoria (DTP) in the app |
| VicEmergency feed | Terms not found (D34) | Credit; follow any limits on storing or showing |
| DEA Hotspots (Geoscience Australia) | CC BY 4.0 on GA's own pages; data.gov.au's copy says not specified (D20) | Credit Geoscience Australia; say it is an estimate, and not for safety-of-life decisions |
| CFA incidents feed (JSON) | CC BY 4.0, published by CFA on data.vic.gov.au (D34) | Credit CFA with the time; show CFA's words unchanged; link back to CFA |
| Vicmap Transport roads, DTP Speed Zones | CC BY 4.0 | Credit the State of Victoria and the Department of Transport and Planning |
| DTP Unplanned Disruptions - Road (closures) | CC BY 4.0 | Credit DTP; show each closure's age; times are Melbourne time with no offset (D31) |
| Protomaps basemap | ODbL data, BSD tools | Credit OpenStreetMap on the map |
| Open-Meteo weather | CC BY 4.0, free for non-profit use (S8) | Credit Open-Meteo |

### Software

| Layer | Library | Licence |
| --- | --- | --- |
| App framework | React Native with Expo (option B, decided after S12) | MIT |
| Map | MapLibre Native (`@maplibre/maplibre-react-native`) | BSD / MIT |
| Routing on the phone | Valhalla through `valhalla-mobile`, in our own Expo module | MIT |
| On-device data | SQLite | Public domain |
| Screen edges | `react-native-safe-area-context` (agreed by Alex, 25 Dec 2026), so nothing sits under the status bar or the gesture bar | MIT |
| Basemap tiles | PMTiles | BSD |
| Drawing (icons, wind arrows, the mark) | `react-native-svg` | MIT |
| Phone services | Expo modules: location, speech, SQLite, file system, clipboard, network, keep awake, fonts | MIT |
| Typeface | Atkinson Hyperlegible, through `@expo-google-fonts` | OFL 1.1 |
| Website | Astro or plain HTML | MIT |
| Build tools | Python, pyarrow, osmium, Valhalla tools (as in S16) | Open source |
| Worker | Cloudflare Workers, wrangler | MIT / Apache |

## Privacy and security

- **Job details never leave the phone.** No analytics on job content, no server that sees it.
- **No accounts at launch.** Settings and saved areas stay on the phone. An optional account, for a locked backup only, is planned for later (N25, D52, `docs/deployment-history.md`).
- **Packs are public data,** served read-only. Checksums in the manifest catch broken downloads.
- **Secrets:** the Cloudflare deploy token is kept on the cloud environment and reaches the Sizeup account only; the DTP key and the three Better Stack heartbeat addresses are Worker secrets; the upload key, once made, is backed up off the repo (`docs/test-group.md` (not in the public copy)). None is ever in the repo or a chat. Once releases build on GitHub, their keys go in GitHub Actions secrets with the smallest permissions that work.
- **Not a replacement for official systems.** The app says so where the card is shown, as already planned.
- **Dependency warnings** (`npm audit`, and GitHub's Dependabot on the public copy), reviewed 26 Dec 2026. Fixed: `tar` in `examples/other-map-app` (it unpacks the plugins Cordova downloads; pinned to 8 with an override, and `cordova prepare android` still installs all three plugins), and `babel-plugin-istanbul` in the app's tests. Left, because none of them reads anything from outside Sizeup:
  - `css-select`, `css-what` and `domutils` under `react-native-svg`: only its SvgCss and SvgXml parts use them, and Sizeup draws only its own shapes. The fix needs a major version of `react-native-svg` that isn't out.
  - `parse5` and `jsdom` (high), `glob`, `minimatch` and the `jest` packages: test and build tools run on the repo's own files, never in the app. Fixed by Expo and Jest releases, not by hand.
  - `glob` and `minimatch` in the Cordova example and the S12 spike: the same, build tools only.
  - The worker, the feed log and the site have none.
  Look again when Expo moves to a new SDK.

## Rough running costs

| Item | Per year |
| --- | --- |
| Apple Developer Program | About A$149 |
| Domain | About A$15 to A$40 |
| Google Play | US$25 once |
| Cloudflare, GitHub | A$0 on free tiers at expected use |
| **Total** | **About A$200 a year**, plus the one-off Play fee |

## Open decisions

| # | Decision | Recommendation |
| --- | --- | --- |
| AR1 | Phone app stack | **Decided 24 Dec:** React Native with Expo (B), after S12 (D3, `docs/spikes/s12-platform.md` (not in the public copy)) |
| AR2 | Back end | **Decided 23 Dec:** static files on R2 (1) plus the live feed snapshots, no database server (S17, D7) |
| AR3 | Website | **Decided 23 Dec:** static site on Cloudflare Pages, deployed from the repo |
| AR4 | Domain | **Decided 24 Dec:** `sizeup.au`, registered 24 Dec 2026. The app's package name (`au.sizeup.app`) is built from it |
| AR5 | Pack area size | **Decided 23 Dec:** one pack per CFA district. Measured in S17: 7 to 53 MB per district, median 22 MB, all 21 districts 482 MB |
| AR6 | Crash reports | **Decided 23 Dec:** opt-in only, no location or personal data in reports |
| AR7 | Whose name is on the store listings | **Decided 23 Dec:** Alex's personal developer accounts for now, moving to an association later (D5) |

## Next steps

1. Done 24 Dec: spike S12 built the same small test app in Flutter and in React Native with Expo and ran both on a real phone.
2. Done 24 Dec: Alex picked AR1, React Native with Expo (D3).
3. Done 23 Dec: spike S1 measured basemap sizes.
4. Done 24 Dec: `sizeup.au` registered (AR4).
5. Done 25 Dec: the Sizeup Cloudflare account, R2 bucket and closures Worker. 26 Dec: `sizeup.au` active, `maps.sizeup.au` and `live.sizeup.au` on their buckets (D32).
6. A weekly GitHub Actions job to build and upload the packs, manifest last.
7. The website on Cloudflare Pages.
