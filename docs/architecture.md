# Sizeup architecture

How Sizeup is put together, as built. Checked against the code and the live map server on 30 Dec 2026. What is next is in `docs/roadmap.md` (not in the public copy).

**In one line:** everything a job needs is on the phone before the job, and anything live is extra.

| Read this | For |
| --- | --- |
| [The whole system](#the-whole-system) | One diagram, from open data to the crew |
| [A job, start to finish](#a-job-start-to-finish) | What happens on the phone, and what works with no signal |
| [What leaves the phone](#what-leaves-the-phone) | Every request, and what it gives away |
| [District packs](#district-packs) | The offline files, their sizes and how they are built |
| [Workers and the website](#workers-and-the-website) | What runs on Cloudflare |
| [The app, by area](#the-app-by-area) | Which file does what |
| [How changes go out](#how-changes-go-out) | Checks, merging, uploads |
| [Data, licences and libraries](#data-licences-and-libraries) | What we use, and what each one asks of us |
| [Privacy and security](#privacy-and-security) | Rules, secrets, dependency warnings |
| [Costs](#costs) | About A$200 a year |
| [How the choices were made](#how-the-choices-were-made) | AR1 to AR7, with the full comparisons folded away |

## What it has to do

1. **The job card never waits for the network.** A truck may have one bar or none. Map, water, addresses and directions are already on the phone.
2. **Phone apps first, website second.** The app is the offline product. The website is for the project page, privacy and help.
3. **One part-time developer.** Few moving parts, no servers to patch, nothing that pages someone at 2 am.
4. **Free to run, or close to it.** Open data, open source, free tiers.
5. **Private by default.** Job details stay on the phone. No accounts at launch.

## The whole system

Solid lines are what a job depends on. Dotted lines are live extras: every screen works without them.

```mermaid
flowchart LR
  VIC["Vicmap, DTP speed zones,<br/>OpenStreetMap"]
  DTP["DTP road closures<br/>and planned works"]
  FEEDS["VicEmergency,<br/>CFA incidents,<br/>DEA Hotspots"]
  WX["Open-Meteo<br/>forecast"]
  JOB["A job: SAS, link, share,<br/>clipboard or typed"]

  VIC -->|"weekly"| BUILD["packs/weekly.sh"]
  BUILD --> MAPS[("maps.sizeup.au<br/>21 district packs,<br/>directions file")]
  DTP -.->|"every 2 to 10 min"| WK["Closures Worker"]
  WK -.-> LIVE[("live.sizeup.au<br/>one closures file")]

  subgraph P["On the phone"]
    STORE[("Offline maps")] --> CORE["Address match,<br/>directions, water,<br/>road limits"]
    CORE --> SCR["Job map, directions,<br/>Job page,<br/>deployment map"]
  end

  MAPS -->|"on Wi-Fi,<br/>before the job"| STORE
  JOB --> CORE
  LIVE -.->|"every 5 min"| SCR
  FEEDS -.->|"whole state,<br/>every 2 to 10 min"| SCR
  WX -.->|"area rounded<br/>to about 10 km"| SCR
```

Left out to keep it readable: the Worker's copy of CFA's incidents for the browser version, the photo Worker (Satellite only), the private feed log, the website, and Google (short links, and as a fallback when Sizeup can't give directions). They are in the tables below.

## A job, start to finish

```mermaid
flowchart LR
  IN["Job comes in"] --> FIND["Point found<br/>on the phone"]
  FIND --> Q{"Any doubt about<br/>the point?"}
  Q -->|"No"| GO["Directions start<br/>by themselves"]
  Q -->|"Estimated, in Victoria"| BOTH["Directions start,<br/>check still shown"]
  Q -->|"Suburb only, several places,<br/>placed or moved, outside Victoria"| CHECK["Crew checks the point,<br/>then taps Go"]
  CHECK --> GO
  GO --> SCENE["On scene:<br/>job and two nearest hydrants"]
  BOTH --> SCENE
  SCENE --> FIN["Finish job<br/>asks first"]
```

`check.ts` decides which way a job goes (D76). Page text is held in memory only, and is gone when the job is finished (G5).

### What works with no signal

| Part | No signal | With signal |
| --- | --- | --- |
| Map, addresses, hydrants, tanks and dams | Yes, from the district's pack | The same |
| Directions and driving times | Yes, worked out on the phone | The same. Traffic is never known |
| Limits, fords, seasonal closures, level crossings | Yes, from the pack | The same |
| Public buildings, power lines | Yes, carried in the app | The same |
| Sunset and last light | Yes, worked out on the phone | The same |
| Warnings, fire danger, burn areas | The last read, for up to 24 hours, with its time | Warnings every 2 minutes, burn areas every 15 |
| Wind and weather | The last forecast for the area, greyed after 3 hours | Every 30 minutes |
| Road closures (planned works are off, D106) | The last file, hidden after 3 hours | Every 5 minutes |
| CFA incidents, satellite hotspots | Only what was read since Sizeup opened | Every 2 and 10 minutes |
| Satellite photo | The district's wide photo, where its pack has one | The sharp photo too |

## What leaves the phone

The member sees this in the privacy policy, one tap from Sources and about. The words of that page and the longer pages under it are in `about.ts`, `policy.ts` and `sources.ts`. The app shows them (`About.tsx`) and `site/` builds the same words into `sizeup.au` (D121).

| Goes to | What it learns | When |
| --- | --- | --- |
| Open-Meteo | An area rounded to 0.1° (about 10 km): the job's, or on a deployment the Staging mark's or the truck's, or on Map the phone's own (Your area if it has no position) | Every 30 minutes with a job, a deployment or Map open |
| VicEmergency | Nothing about the job: the whole state is read | Every 2 minutes with a job, a deployment, Map or the address screen open |
| CFA incidents feed | Nothing about the job: the whole state is read | Every 2 minutes, the same screens |
| DEA Hotspots | Nothing about the job: the whole state is read | Every 10 minutes with a job, a deployment or Map open |
| `live.sizeup.au` | Nothing about the job: one closures file for the state | Every 5 minutes with a job, a deployment or Map open |
| `maps.sizeup.au` | Which whole districts are downloaded; for a district not on the phone, the pieces of its street map the map reads, which show roughly where it is looking (D96) | Offline maps, a daily check with no job open, and a job or Map in a district not on the phone, with signal. A stored district never asks. It keeps no logs |
| The photo Worker | The part of the photo the map is looking at (D85) | Only with Satellite on. It keeps no logs |
| The crash report Worker, `report.sizeup.au` | Sizeup's version, the phone's model, the hour, the kind of error and where in the code it stopped (D107) | Only after Sizeup closes by itself, unless switched off. It keeps no logs, and nothing about who sent it |
| Google (short links) | The `maps.app.goo.gl` link, read to find where it points | A job arrives as a short link |
| Google Maps | The point, the address, or what was typed | Only when the member taps it, and only offered when Sizeup can't find the place or give directions (D21) |
| Cloudflare Access | A tester's email, for a sign-in code | Browser version only |
| Wherever the member chooses | Feedback answers | The member shares them |

**Never sent:** page text (apart from the Google rows above), what was last copied (checked on the phone to offer Paste the job), the phone's exact position, strike team marks and notes, past deployments. The exact position is kept only as the place of a mark. The browser version reads CFA's incidents from the Worker's copy at `live.sizeup.au/incidents.json`, since CFA's site doesn't let a web page read the feed.

## District packs

A pack is everything for one CFA district (AR5): 21 districts, format 6, all on `maps.sizeup.au`. Together, as rebuilt 31 Dec 2026, they are 1.77 GB, from 26.8 MB (District 4) to 151.4 MB (District 14). Water reaches about 20 km past the border and routing about 25 km (D116). Built by `packs/build.py`; the details are in `packs/README.md`.

| File | What it holds | From | District 7 (70 MB) |
| --- | --- | --- | --- |
| `basemap.pmtiles` | The map | Protomaps build of OpenStreetMap | `████████████████████` 18.1 MB |
| `addresses.sqlite` | Addresses, roads and localities. Found on the phone, never sent (S10) | Vicmap Address | `████████████` 10.8 MB |
| `routing.tar` | Valhalla tiles for directions on the phone, with gates, barriers and low bridges | Vicmap Transport, DTP speed zones | `███████████████████████` 20.7 MB |
| `roads.sqlite` | Road class, seal, seasonal dates, fords, load and height limits, level crossings | Vicmap Transport | `██████` 5.3 MB |
| `aerial.pmtiles` | The wide satellite photo. Optional: Districts 6, 7, 14 and 15 only (N26, D92) | Vicmap imagery | `██████` 5.0 MB |
| `topo.pmtiles` | Contours and tracks, no hill shading (D36) | Vicmap Elevation, Vicmap Transport | `█████` 4.9 MB |
| `water.sqlite` | Hydrants with their checked date; tanks and dams, always Unverified (D8) | Vicmap Hydro | `█████` 4.8 MB |
| Manifest | Version, date, sources, and each file's size and SHA-256. Written last | | Tiny |

**Beside the districts:** one directions file for all of Victoria, 213 MB (D78, `packs/state_routing.py`). Once it is on the phone, every route and the water list's driving times use it. Without it, a route comes only from the job's own district.

**Carried in the app:** no district (D119), so the first job needs one downloaded. A 5 MB map of the whole state (`packs/state.py`), about 20,400 named places (`packs/places.py`), power lines of 66 kV and up (`packs/power.py`) and the nine Total Fire Ban districts (`packs/tfb.py`).

**Three rules that keep it safe:**

- A place's water, roads and map come only from its own district's pack (`holderFor` in `app/src/packs.ts`). Never a neighbour's.
- The phone checks each file's size and SHA-256, then swaps the new pack in whole. A half download never breaks the card. Pieces of a street map read over the internet can't be checked that way, so they are only ever the map, never water, limits or directions.
- Older packs still work. Format 5 is the same but for its topo, which has nearly no contours in it, so topo draws nothing from one. The photo files are optional both ways.

**Another state, one day (D105):** Sizeup covers Victoria only, and nothing is built for anywhere else. Four rules keep new work from making it harder:

- **Translate at the source.** A state's own codes, times and field names are turned into Sizeup's in the pack builder or the Worker. The app reads one format and never asks which state it is in.
- **Not known is never none.** Where a source doesn't exist or doesn't reach, the screen says so: "Closures over the border may be missing", never "No closures".
- **An area's name comes from `label`** (`app/src/packs.ts`). A CFA district's id is its number, `07`, and stays that way. An area elsewhere has a state and a place, `tas-north`, and carries its name in `assets/districts.json`.
- **Name the real source.** "CFA incidents" stays "CFA incidents". Wording isn't made general for a state Sizeup doesn't cover.

These are for new work. What reads Victoria's sources on the phone now (VicEmergency, CFA, DTP times, Vicmap codes) stays until a state is chosen (L7).

**Updates:** the phone checks once a day with no job open, when Sizeup opens and in the background (`backgroundUpdate.ts`, D56, D60). It downloads only what changed, and only on Wi-Fi. Past incidents are not in the packs yet (L1).

<details>
<summary>Sizes measured in the spikes, before the packs were built</summary>

| Part | Format | Built from | Rough size per area |
| --- | --- | --- | --- |
| Basemap | PMTiles (vector tiles) | Protomaps build of OpenStreetMap, plus a Vicmap tracks layer | 4 MB for the Bellarine, 21 MB for Geelong, the Bellarine and the Surf Coast; Victoria 171 MB (spike S1) |
| Water points | SQLite with an R-tree | Vicmap Hydro: hydrants, tanks, dams | About 1 MB to download per area; all Victoria's hydrants 7.4 MB (spike S2) |
| Addresses | SQLite | Vicmap Address, roads and localities | 0.3 MB gzipped for a farming area, 5.3 MB for Geelong and the Bellarine; found on the phone, never sent (spike S10) |
| Routing | Valhalla tiles, gzipped tar | Vicmap Transport and DTP Speed Zones (spikes S16, S11) | 2.3 MB for Geelong and the Bellarine |
| Past incidents | SQLite | Feed archive (spike S3) | Under 1 MB |
| Manifest | JSON: version, date, checksum, size, licence notes | All of the above | Tiny |

</details>

## Workers and the website

All on Sizeup's own Cloudflare account, and no other. There is no database server (D7).

| What | Address | Does | Runs | Logs |
| --- | --- | --- | --- | --- |
| Closures Worker (`worker/`) | `live.sizeup.au` | Reads DTP's live closures and planned works (D81, off since 31 Dec 2026, D106) into one statewide `closures.json`; copies CFA's feed to `incidents.json` for the browser version; keeps a fire log every 15 minutes while D84's check runs | Every 2 minutes | Errors and a run summary |
| Photo Worker (`worker/photo/`) | `maps.sizeup.au/aerial/*` | Hands out one tile of the sharp photo at a time (D92) | On request | None, on purpose |
| Feed log (`spikes/s3-feed-archive/`) | Private bucket | Saves CFA's feed for Alex's own analysis (S3, D2) | Every minute | |
| Website (`site/`) | `sizeup.au` | Ten pages, privacy and security included. Sources and licences, at `/data`, is linked from the foot and How it works. A small Worker carrying the pages, since Pages uploads don't work through the cloud sessions' proxy | On request | None |
| Browser version (`web/`) | `app.sizeup.au` | Serves the web build from the `sizeup-app` bucket, behind Cloudflare Access (D45). A file with a content hash in its name is kept by the browser for good; the rest is checked each time. A map file can be asked for in part | On request | None |

- `closures.json` is rewritten when closures change, and at least every 10 minutes, so the app can tell a quiet feed from a stale one. Bucket: `sizeup-live`. Packs: `sizeup-maps` (D32).
- DTP's Subscription Key is a Worker secret. With no key the closures Worker does nothing.
- Better Stack watches them (B12). The closures Worker and the feed log call a heartbeat after a good run, and two keyword checks read `sizeup.au/privacy` and a district manifest every 30 minutes. A heartbeat call carries nothing but the call itself.

## The app, by area

React Native with Expo, TypeScript, Android first (D3). The same code runs in the browser (D44). Pure logic sits apart from the parts that touch the phone, so most of it is tested under Node. Files are in `app/src/` unless a path is given.

### Taking the job in

| What | Where |
| --- | --- |
| The link or share that opened the app: SAS, a `geo:` link, a share | `modules/sizeup-intent` |
| Coordinates and map links; Google Maps short links | `location.ts`, `shortlink.ts` |
| The address screen: the mark, Menu top right (D57), Paste the job bottom right; nearest places first when location is already allowed (D29) | `AddressScreen.tsx` |
| Whether a point needs checking, and when directions start by themselves (D76) | `check.ts` |
| First launch: the notice (F1 to F3), then truck, station and maps (D62), once each, kept in settings | `Disclaimer.tsx`, `Setup.tsx` |

### Job map, directions and Job page

Two pages, Map and Job, side by side on a strip along the bottom (D33). They slide, so directions keep going while the Job page shows. Google Maps is offered only when Sizeup can't give directions (D21).

| What | Where |
| --- | --- |
| The job's screen: strip, one bar under both pages, menu on the strip (D46) | `JobScreen.tsx`, `PageStrip.tsx` |
| Job map: the point, the two nearest hydrants labelled, the rest as dots, wind and warnings | `JobMap.tsx` |
| Limits, fords and gates on the way, from every district the route passes, and which districts are missing | `wayDistricts.ts`, `nav/way.ts`, `roadsStore.ts` `readWay` |
| Directions: following the route, turns spoken by the phone's own voice, what is ahead on the way. Position is used only while a job is open and Sizeup is on the screen | `Directions.tsx`, `nav/` |
| A route that ends over 1 km from the point counts as no route (D76) | `nav/routing.ts` `END_MAX_M` |
| The last good fix from any map, in memory only, starts the next job's directions | `nav/gps.ts` `recentFix` |
| Valhalla on the phone, through `valhalla-mobile` | `modules/sizeup-routing` |
| The truck's height and weight; limits it can't use are avoided by themselves (D18) | `truck.ts`, `incidents.ts` |
| Job page: a close map with numbered hydrants, then rows that open: On the way, Water, Roads, Conditions, Fires nearby now | `JobPage.tsx`, `glance.ts` |
| Closures, hazards, limits, fords and seasonal closures drawn where they are, with switches that last for one job | `roadMarks.ts`, `RoadMarksLayer.tsx`, icons from `app/tools/road-icons.mjs` |
| One way in: the roads within 4 km as a graph, its bridges, and where the single way joins (D74) | `wayIn.ts`, `roadsStore.ts` `findRoads` |
| Stop directions keeps the job; Finish job asks first (D24) | `JobScreen.tsx` |

### Live information

| What | Where |
| --- | --- |
| Warnings (L2): reading VicEmergency's feed, levels, inside or not, the job line, crossings on a route. Built to `docs/warnings-spec.md` (not in the public copy) | `warnings.ts` |
| Warnings: read every 2 minutes while on screen, last read kept 24 hours (D72) | `warningsStore.ts` |
| CFA incidents (every 2 minutes) and satellite hotspots (every 10): one read for every screen, last read kept 24 hours (D103) | `incidentsStore.ts`, `hotspotsStore.ts`, `keptFeed.ts` |
| Warnings: areas and triangles on every map, Full warning, one list with incidents | `WarningLayer.tsx`, `WarningParts.tsx`, `WarningsList.tsx` |
| Fire danger and burn areas (D73): the district from the carried `assets/tfb-districts.json`; the larger file every 15 minutes | `fireDanger.ts`, `FireDangerLine.tsx` |
| CFA incidents on the maps, with start time and resources (D77) | `incidents.ts` (`startOf`, `incidentMore`, `incidentName`), `IncidentLayer.tsx`, icons from `iconPaths.ts` by `app/tools/incident-icons.mjs` |
| Satellite hotspots as estimates (N12), close in as the square of ground each pixel covered (F45) | `hotspots.ts` (`pixelM`, `oneEach`, `hotspotSquares`), `HotspotLayer.tsx` |
| The wind: streaks that move one way, on their own clock, and can be switched off (N13) | `wind.ts`, `WindLayer.tsx` |
| The wind dot, the same on every map, with notices about missing data behind it (D75). `WindBox.tsx` is left for the wind's words | `WindDot.tsx`, `FireDangerLine.tsx` `useDangerChip` |
| Sunset and last light, with temperature and humidity | `sun.ts` |

### On every map

| What | Where |
| --- | --- |
| Maps from `@maplibre/maplibre-react-native` and PMTiles; the state map goes under a district's, however late it comes. A style not ready in 0.3 s shows first as the rough state map with the same layers, and the street map then takes its place on the same map (speed plan, P13) | `mapParts.tsx` `useMapStyle`, `web/maplibre.tsx` |
| A district not on the phone, with signal: its street map read in pieces from `maps.sizeup.au`, over the state map, saying it needs signal and isn't saved (D96). In the browser on a first visit, the state map is read in pieces from `app.sizeup.au` while the whole file saves, ahead of the routing engine (`queue.ts`) | `basemap.ts` `onlineFiles`, `builtIn.ts` `piecesOf` |
| No district on the phone (D119): the address screen and a job with an address say so and offer the download. A job waiting on an address is looked up again when the first district arrives, and the station stands in for the middle of the area | `App.tsx`, `AddressScreen.tsx`, `trouble.ts` |
| Whether "No map here" or "outside Victoria" should show, so neither appears over the bays: a district anywhere on the screen, or Victoria on three sides within about 50 km (F41) | `basemap.ts` `victoriaHere` |
| Whether a job's point is outside Victoria, so directions wait for the crew: by the Total Fire Ban districts the app carries (about 100 m), not the CFA district outlines, which are out by up to 1 km. Within 300 m of the border counts as Victoria | `border.ts` `outsideVictoria` |
| Topo (D36): contours and tracks, off until turned on. Always in the map, hidden when off, so switching it on never covers the route | `topo.ts`, `TopoLayer.tsx`, `packs/topo.py` |
| Satellite (N26, D85 to D89, `docs/satellite.md` (not in the public copy)): off until turned on. The photo goes under the contours and roads: the pack's wide one, with the sharp one over it | `satellite.ts` `photoPlace`, `Satellite.tsx`, `packs/aerial.py` |
| Public buildings and names (D79, D80); street names from zoom 14 | `places.ts` (`GROUP`, `FROM_ZOOM`, `saysKind`), `PlaceLayer.tsx`, `placeRows.ts` `withPlaces`, `iconPaths.ts` `placeSvg`, `tools/place-icons.mjs`, `tools/map-styles.mjs` |
| Named places for the address list and Your station (D61) | `assets/places.json`, `places.ts`, `placeRows.ts` |
| Power lines of 66 kV and up (D93) | `power.ts`, `PowerLayer.tsx` |
| What a tank or dam is, and which copy of the data it came from (F42) | `mapNotes.ts` `aboutWater`, `waterFrom.ts` |
| Map from the menu (F46): the deployment map with no Mark | `LookMap.tsx` |
| A tapped empty spot, the same on the Map, the deployment map and the job map (D112) | `SpotStrip.tsx` |

### Strike team deployments

| What | Where |
| --- | --- |
| The deployment, its marks and its water notes, saved on the phone and read back before they show | `deployment.ts`, `deploymentStore.ts`, `deploymentDisk.ts` |
| Naming a mark, notes on marks, and the Notes page (N30, D98) | `WriteScreen.tsx`, `NotesPage.tsx` |
| Marking: placed on the map from the truck, or a long press where it is (D64). In the browser a 600 ms hold or a right click | `DeploymentScreen.tsx`, `MarkScreen.tsx`, `PlaceMark.tsx`, `DeploymentMap.tsx`, `web/maplibre.tsx` |
| The same road marks as a job, measured from the truck (D47) | `deploymentRoads.ts` |
| The open deployment's marks on a job's map and on Drop a pin (F39); a job's map can remove one, with Undo (F40) | `markedWaterStore.ts`, `DeploymentMarks.tsx` |
| Past deployments, each its own file. Nothing in one reaches a job or an open deployment (N24) | `pastStore.ts` |

### Downloads, layout and the browser

| What | Where |
| --- | --- |
| One queue of district downloads, kept going when the screen that started it closes (F31) | `downloads.ts` |
| "No offline map here." with the district's Download button, on every map (F28) | `GetDistrict.tsx` |
| Directions across districts (D78): fetching and installing the statewide file, and using it when it is there | `packStore.ts` (`vicRouting`, `fetchRouting`, `installRouting`), `OfflineMaps.tsx`, `waterStore.ts` `filesFor`, `upload_routing.sh` |
| Tablets (N27, D94): which layout the window gets. One tree for every layout, so turning a tablet keeps the same map | `tablet.ts`, `MarksList.tsx`, `JobPage.tsx` `JobRows`, `Directions.tsx` `DriveTop` |
| Every time on screen, on the phone's own clock (D31) | `time.ts` |
| Browser versions of the map, files, databases, routing, Back and launch links; a service worker keeps it offline, starting once the addresses are saved | `app/web/`, `app/web/README.md` |
| Valhalla 3.9.3 in WebAssembly, the same open, route and matrix as Android (S28) | `app/modules/sizeup-routing/web/` |

## How changes go out

```mermaid
flowchart LR
  BR["Branch"] --> CH["check.mjs<br/>every check"]
  CH --> SC["session-check.mjs<br/>clean commit, with a record"]
  SC --> OK{"Alex agrees<br/>the merge"}
  OK --> MAIN["main"]
  MAIN --> APK["Android test build<br/>to Alex's phone"]
  MAIN --> WEB["app.sizeup.au"]
  MAIN --> SITE["sizeup.au"]
  MAIN --> WRK["Workers, by wrangler"]
```

- **Checks:** the session check before each merge is the one that counts. GitHub runs the same check, and opens the app on an emulator, in the public repository each time it is refreshed (D122). Its record goes on the `session-checks` branch.
- **What's new:** each change a member would notice adds a line to `site/whats-new.json`. `scripts/whats-new.mjs` gives them a version at release, sets it in the app (D101), and `web/upload.sh` stops if a build has no entry. Steps: Releasing in `web/README.md`.
- **Uploads** are done by hand from a cloud session, to the Sizeup account only, with the deploy token kept on that environment.
- **Data packs:** `packs/weekly.sh` in a fresh cloud session each week (D40). It uploads only districts that changed, manifest last. If a district fails its checks, last week's stays live. It is not yet on its schedule.
- **Environments:** a developer's machine with a test bucket, and live. No separate staging site at this size.

<details>
<summary>Planned for app store releases, not built</summary>

```mermaid
flowchart LR
  TAG["Version tag vX.Y.Z"] --> BA["Build Android<br/>Linux runner"]
  TAG --> BI["Build iPhone<br/>macOS runner"]
  BA --> PI["Google Play<br/>internal testing"] --> PS["Staged roll-out"]
  BI --> TF["TestFlight"] --> AS["App Store review<br/>and release"]
```

- Android builds on a free Linux runner. iPhone needs a macOS runner (free for public repositories on GitHub; Codemagic is the fallback).
- The upload key stays on Alex's computer, never in the repo or on GitHub.
- Testers get builds through Play internal testing and TestFlight first.
- Website and Workers would publish on merge to `main`, and a scheduled GitHub workflow would build the packs. GitHub Actions is out while its free allowance is used up.

</details>

## Data, licences and libraries

### Data

| Source | Licence | What the app must do |
| --- | --- | --- |
| Vicmap Hydro (hydrants, water points) | CC BY 4.0 | Credit the State of Victoria (DTP) in the app |
| Vicmap Address, Vicmap localities | CC BY 4.0 | Credit the State of Victoria (DTP) in the app |
| VicEmergency feed: warnings, fire danger ratings and bans, burn areas | CC BY 3.0 AU, under EMV's Emergency data notice (D69) | Credit the State of Victoria, link the notice, show when it was last received, use no logos |
| Vicmap Features of Interest (named places) | CC BY 4.0 | Credit the State of Victoria (DEECA); show the date each was last checked |
| Vicmap Admin (Total Fire Ban districts) | CC BY 4.0 | Credit the State of Victoria |
| Vicmap Elevation (contours) | CC BY 4.0 | Credit the State of Victoria |
| Vicmap imagery (aerial photo) | Free use, agreed by Vicmap for the phone keeping tiles it has shown. Our own copy was not asked about (D87) | Credit State of Victoria (2026) |
| Geoscience Australia power lines (D93) | CC BY 4.0 | Credit the Commonwealth of Australia (Geoscience Australia); never say there are none, as smaller lines are not in it |
| DEA Hotspots (Geoscience Australia) | CC BY 4.0 on GA's own pages; data.gov.au's copy says not specified (D20) | Credit Geoscience Australia; say it is an estimate, and not for safety-of-life decisions |
| CFA incidents feed (JSON) | CC BY 4.0, published by CFA on data.vic.gov.au (D34) | Credit CFA with the time; show CFA's words unchanged; link back to CFA |
| Vicmap Transport roads, DTP Speed Zones | CC BY 4.0 | Credit the State of Victoria and the Department of Transport and Planning |
| DTP Unplanned Disruptions - Road (closures) | CC BY 4.0 | Credit DTP; show each closure's age; times are Melbourne time with no offset (D31) |
| DTP Planned Disruptions - Road (planned works, D81; not read since 31 Dec 2026, D106) | CC BY 4.0 | Same key and credit; only closures on now, in DTP's hours; arterial roads and freeways only, no council works |
| Protomaps basemap | ODbL data, BSD tools | Credit OpenStreetMap on the map |
| Open-Meteo weather | CC BY 4.0, free for non-profit use (S8) | Credit Open-Meteo |

### Libraries

| Layer | Library | Licence |
| --- | --- | --- |
| App framework | React Native with Expo (AR1) | MIT |
| Map | MapLibre Native (`@maplibre/maplibre-react-native`); `maplibre-gl` in the browser | BSD / MIT |
| Base map tiles | PMTiles | BSD |
| Directions on the phone | Valhalla through `valhalla-mobile`, in our own Expo module | MIT |
| On-device data | SQLite | Public domain |
| Phone services | Expo modules: location, speech, SQLite, file system, clipboard, network, keep awake, fonts, background task and task manager (the daily map check, D60) | MIT |
| Screen edges | `react-native-safe-area-context` (agreed by Alex, 25 Dec 2026), so nothing sits under the status bar or the gesture bar | MIT |
| Drawing (icons, wind arrows, the mark) | `react-native-svg` | MIT |
| Typeface | Atkinson Hyperlegible, through `@expo-google-fonts` | OFL 1.1 |
| Workers | Cloudflare Workers, wrangler | MIT / Apache |
| Pack build | Python, pyarrow, osmium, Valhalla tools (as in S16) | Open source |

### Accounts and services

| What | Used for | Cost (check before signing up) | Notes |
| --- | --- | --- | --- |
| GitHub (`iwanosyp/firewise`) | Code, issues, Actions for builds and data packs | Free for public repositories | In place. Private, with its Actions off. The public copy, `iwanosyp/sizeup`, runs them free (D122). Packs run in cloud sessions |
| Cloudflare, Sizeup's own account | R2 storage, Workers, website, DNS | Free tiers; R2 has no download fees | Set up 25 Dec 2026 (`docs/cloudflare-setup.md` (not in the public copy)). Sizeup's own account, no other |
| DTP Open Data Platform | The Subscription Key for Unplanned Disruptions - Road | Free | Key set up 25 Dec 2026, kept only as the Worker's secret. The portal's Data Platform API token is a different thing and doesn't work for the feeds |
| Domain name | Website, map server and live files | About A$15 to A$40 a year | `sizeup.au` (AR4) |
| Apple Developer Program | iPhone app, TestFlight | About A$149 a year | Needs a legal name or organisation on the listing |
| Google Play Console | Android app | US$25 once | Identity checks and a 12-tester closed test for new personal accounts |
| Weather, Open-Meteo (spike S8) | Wind and weather on the card | Free for non-profit use | Each phone calls it with the job's area rounded to about 10 km |
| Better Stack | Alerts when a server stops, and for a new kind of crash (B17) | Free tier: 10 heartbeats, shared with Alex's other apps | It gets the crash report's own fields only (`docs/crash-alerts.md` (not in the public copy)), and passes them to Alex's email (Proton Mail) and Slack. The privacy page names all three |
| Push service (later, L6) | Alerts for a saved area | Free (Firebase Cloud Messaging, Apple Push) | Only when L6 is built |

### Domains

- **`sizeup.au`** is registered (24 Dec 2026), with its DNS on the Sizeup Cloudflare account.
- **`maps.sizeup.au`** serves district packs, and **`live.sizeup.au`** closures and other live files (D32).
- App links (spike S4) need two small files on the website, for iPhone and Android.

## Privacy and security

- **Job details stay on the phone**, unless the member taps to open them in Google Maps or the job is a short Google Maps link. No analytics on job content, no server that sees it.
- **No accounts at launch.** Settings and saved areas stay on the phone. An optional account, for a locked backup only, is planned for later (N25, D52, `docs/deployment-history.md`).
- **Packs are public data,** served read-only. Checksums in the manifest catch broken downloads.
- **Secrets:** the Cloudflare deploy token is kept on the cloud environment and reaches the Sizeup account only; the DTP key and the four Better Stack heartbeat addresses are Worker secrets; the upload key, once made, is backed up off the repo (`docs/test-group.md` (not in the public copy)). None is ever in the repo or a chat. Once releases build on GitHub, their keys go in GitHub Actions secrets with the smallest permissions that work.
- **Not a replacement for official systems.** The app says so where the card is shown, as already planned.
- **Dependency warnings** (`npm audit`, and GitHub's Dependabot on the public copy), reviewed 26 Dec 2026. Fixed: `tar` in `examples/other-map-app` (it unpacks the plugins Cordova downloads; pinned to 8 with an override, and `cordova prepare android` still installs all three plugins), and `babel-plugin-istanbul` in the app's tests. Left, because none of them reads anything from outside Sizeup:
  - `css-select`, `css-what` and `domutils` under `react-native-svg`: only its SvgCss and SvgXml parts use them, and Sizeup draws only its own shapes. The fix needs a major version of `react-native-svg` that isn't out.
  - `parse5` and `jsdom` (high), `glob`, `minimatch` and the `jest` packages: test and build tools run on the repo's own files, never in the app. Fixed by Expo and Jest releases, not by hand.
  - `glob` and `minimatch` in the Cordova example and the S12 spike: the same, build tools only.
  - The worker, the feed log and the site have none.
  Look again when Expo moves to a new SDK.

## Costs

| Item | Per year |
| --- | --- |
| Apple Developer Program | About A$149 |
| Domain | About A$15 to A$40 |
| Google Play | US$25 once |
| Cloudflare, GitHub | A$0 on free tiers at expected use |
| **Total** | **About A$200 a year**, plus the one-off Play fee |

## How the choices were made

All seven are decided.

| # | Decision | Choice |
| --- | --- | --- |
| AR1 | Phone app stack | **Decided 24 Dec:** React Native with Expo (B), after S12 (D3, `docs/spikes/s12-platform.md` (not in the public copy)) |
| AR2 | Back end | **Decided 23 Dec:** static files on R2 (1) plus the live feed snapshots, no database server (S17, D7) |
| AR3 | Website | **Decided 23 Dec:** static site on Cloudflare Pages, deployed from the repo. Built as a small Worker instead, as Pages uploads don't work through the cloud sessions' proxy |
| AR4 | Domain | **Decided 24 Dec:** `sizeup.au`, registered 24 Dec 2026. The app's package name (`au.sizeup.app`) is built from it |
| AR5 | Pack area size | **Decided 23 Dec:** one pack per CFA district. Measured in S17: 7 to 53 MB per district, median 22 MB, all 21 districts 482 MB |
| AR6 | Crash reports | **Decided 23 Dec:** opt-in only, no location or personal data in reports. **Changed 31 Dec 2026 (D107):** on unless switched off; the rest stands |
| AR7 | Whose name is on the store listings | **Decided 23 Dec:** Alex's personal developer accounts for now, moving to an association later (D5) |

<details>
<summary>AR1, phone app stack: the six options compared</summary>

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

</details>

<details>
<summary>AR2, back end: the three options compared</summary>

| | 1. Static files (recommended) | 2. Small API server | 3. Hosted back end (Supabase or Firebase) |
| --- | --- | --- | --- |
| What it is | GitHub Actions builds packs; R2 serves them; one Worker archives the feed | A server or container answering API calls (for example on Fly.io or Cloud Run) | A managed database with logins and an API |
| Works when the phone is offline | Yes, the phone already has the packs | Only what was cached | Only what was cached |
| Cost | Free tier (R2 10 GB, no download fees; Workers free plan) | A few dollars to tens of dollars a month | Free tier, then paid |
| Things that can break at 2 am | Almost none: files on a CDN | The server, its database, its updates | The provider's limits and changes |
| Good for later features | Push alerts need a small addition (roadmap L6) | Anything | Accounts, sync, sharing |
| Lock-in | Low: files can move to any host | Low | Medium to high |

**Recommendation: 1, static files.** Add a Worker endpoint only when a feature needs one (push alerts for a saved area, roadmap L6).

</details>

<details>
<summary>AR3, website: the two options compared</summary>

| | Static site on Cloudflare Pages (recommended) | Same code as the app (React Native Web or Flutter web) |
| --- | --- | --- |
| Use | Project page, privacy policy, help, share links that open the app | A full web version of the card |
| Effort | Low (Astro or plain HTML) | Partly "free" with React Native, poor with Flutter |
| Offline | Not needed | Unreliable on iPhone |

**Recommendation: static site.** A read-only web card can come later if share links prove useful (spike S4).

</details>

<details>
<summary>AR4, domain: the options looked at</summary>

- **Check the name first** (spike S5): trade marks and app stores before buying anything.
- **Options:** `sizeup.au` (needs an Australian connection, which an Australian citizen or resident has), `sizeup.org.au` (needs an eligible non-profit organisation, so maybe later once there is an association), or `sizeup.app`. **`sizeup.au` is registered** (24 Dec 2026).

</details>

### Still to do

1. One full run of the weekly pack build, then its schedule (D40).
2. The rest is in `docs/roadmap.md` (not in the public copy).
