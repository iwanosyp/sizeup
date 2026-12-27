# Sizeup app

The Android app (React Native with Expo, decision D3). This is roadmap step **N1 Skeleton**: a job comes in, Sizeup shows the point it picked, the member can nudge it, then Go hands it to Google Maps or Waze. Wind, water, roads and history come in N2 to N5.

## What the app does (N1 to N7)

- **Ways in:** a `geo:` link (from a web page now, from SAS if EMV adds "Other app"), text or a map link shared to Sizeup, the clipboard (a Paste button, only when it holds something that reads as a job), a point picked on the map, or typed in.
- **The address screen (N10 step 1):** a list as you type, from the second letter, out of the packs on the phone. It takes short forms, a missing street type, units, part of a suburb and two roads as a corner. Exact numbers come first, then the nearest to Your area. The same street in two suburbs is always two rows, and a tapped row uses its own point, with no second search. Rows that aren't exact say why ("estimated", "more than one place", "no number", "suburb only"). A number inside a range such as 10-14 only counts on its own side of the road. Nothing typed leaves the phone unless the member taps Try Google Maps. Code: `src/AddressScreen.tsx`, `src/typeahead.ts`, `suggest` in `src/addressPack.ts`.
- **Reads:** `geo:` links (with or without `q=`), Google Maps, Waze and Apple Maps links, decimal coordinates in any text (including "38.2 S"), and degrees, minutes and seconds. Code: `src/location.ts`.
- **Google Maps short links** (`maps.app.goo.gl`, what Google Maps shares) need signal: Sizeup follows the link to find the place (`src/shortlink.ts`). With no signal it says so and offers to open the link in Google Maps, or to place the point by hand.
- **Addresses:** found on the phone, offline, in the test area's address pack (Vicmap Address, spike S10). Sizeup looks through the whole job text, line by line and from each number on, for the best match: the address point (rural points are at the property entrance), an estimate from the neighbouring numbers, where a cross street meets the road, or the middle of the road. Anything but an address point is shown as an estimate, with "Send the address to Google Maps instead". A missing number is estimated from the neighbours on the same side of the road; for rural numbers, measured along the road line. If the road is in several places and no locality is given, the one nearest the member's area ("Your area" in Settings, kept on the phone) is picked first and the card offers the others. Code: `src/address.ts`, `src/addressPack.ts`.
- **A whole page:** text in SAS's layout (`ALERT`, area, event code, words, address, map page, units) is cut to the address part first (`readPage` in `src/address.ts`), so the area's digits aren't read as a street number. A number only counts when it is right in front of the road. `CNR A RD/B RD` is read as a corner. A strike team page says it gives where to assemble, in the small print on Check the point. Tests: `test/page.test.ts`, all made-up pages.
- **The point:** shown on the offline map, with a fixed-pin nudge (move the map under the pin) that can be put back.
- **Go:** opens turn-by-turn in Google Maps, or Waze, to the point (or the address).
- **Conditions (N2):** wind now (direction as an arrow and compass point, speed, gusts), temperature and humidity, a wind change in the next 12 hours (a swing of 45 degrees or more that lasts more than an hour, with at least 10 km/h), the strongest gusts in the next 6 hours, and the next 6 hours one by one. It is an Open-Meteo forecast for the area (about 10 km), always labelled as a forecast with its time; the card says wind on the fireground can be very different. The last forecasts are kept on the phone: with no signal the card shows the kept one for that area, greyed out with a warning once it is over 3 hours old. Fire Danger Rating and Total Fire Ban are a link to the CFA website for now (showing them on the card waits on their terms). Code: `src/weather.ts`, `src/weatherStore.ts`, `src/Conditions.tsx`.
- **Privacy:** the job text stays in memory on the phone, and nothing is saved or sent. Addresses are looked up in the pack on the phone, not sent anywhere. The network is used for three things: downloading district packs (from the pack host, asking only for a district's files); following a Google Maps short link (to Google, which made it); and the forecast, which asks Open-Meteo for the job's area rounded to 0.1 degree (about 10 km), never the job's point or text. Then whatever the member's navigation app does after Go. The app asks for location once, with the first notice, and uses it on the phone for directions while a job is open. It has no background location permission.

- **Offline maps (N3):** the map and address data for a whole CFA district, downloaded to the phone from the Offline maps screen (Maps on the first screen). It suggests the district that holds Your area, lists the other 20, shows each download's size, asks before using mobile data, and shows progress with a Stop button. Each file is checked (size and SHA-256) before it is swapped in, so a bad or interrupted download leaves the old pack in use. Once a day, when Sizeup opens with no job and the phone is on Wi-Fi, it updates the districts on the phone. The card's map comes from the district pack that holds the point; if none does, the map says which district to download. Addresses are looked up in every pack on the phone, the one with Your area first. Packs are built with `packs/build.py` (see `packs/README.md`). Code: `src/packs.ts`, `src/packStore.ts`, `src/OfflineMaps.tsx`, `src/basemap.ts`, `src/addresses.ts`, `src/addressSearch.ts`.

- **Water (N4):** the three nearest hydrants by road from the job, with driving distance and time, straight-line distance and direction, and when the water corporation last checked each one. The 50 nearest in a straight line go to Valhalla on the phone (the district pack's routing file: Vicmap roads and DTP speed zones), and are ranked by driving time (times x 1.15, as S11 found). If one further out could still be quicker to drive to, the card shows that first answer, says it is still checking, and tries one hydrant in each 800 m block, then all of the quickest blocks. If routing fails, the card says so and ranks by straight line. Hydrants are numbered on the map; tap one for "Go to this hydrant". Mapped tanks and dams are a separate list, hidden until asked, flagged "Unverified" with a dashed outline and a question mark on the map (D8). Whether a hydrant carries recycled water is in the data but not shown until its meaning is confirmed. Code: `src/water.ts`, `src/waterStore.ts`, `src/Water.tsx`, `modules/sizeup-routing`.

- **Roads (N5):** the job's own road from Vicmap Transport (name, class, sealed or unsealed), and within 2 km anything worth knowing: seasonal tracks (closed now, or open until when), fords, load limits, height limits under 4.6 m (trucks without a permit are 4.3 m at most), 4WD tracks. Under those, how many gates and barriers Vicmap maps within 2 km, how far the nearest is and the year of its record; the data does not say if one is locked. A pack from before these says to update it. Only the 2 km around the job is checked, not the way there. Under that, current closures within 15 km from DTP's Unplanned Disruptions - Road, with how old the snapshot is; a snapshot over 3 hours old is not shown. The phone reads one statewide `closures.json` from the pack host, kept by the Worker (`../worker`), so the DTP key never reaches phones and the fetch says nothing about where the job is. Until the host and the DTP key exist, the card says closures are not set up and offers VicTraffic. Code: `src/roads.ts`, `src/roadsStore.ts`, `src/Roads.tsx`.

- **Settings and safety (N6):** a Settings and about screen (from the first screen). When a job comes in from SAS, a link or a share: show the card (default), or go straight to Google Maps or Waze. Straight through happens only for exact coordinates in Victoria; an address, an estimated point, a short link, typed or clipboard text always shows the card first, and the card is waiting on return. A one-time notice, and every card's footer, say Sizeup is unofficial, not from CFA or EMV, and not a warning service (with VicEmergency). Every part of the card says where it came from and when: address and map pack, forecast time, water and road pack, hydrant checked date, closures age. The About screen sets out what leaves the phone (gate G5). Code: `src/safety.ts`, `src/SettingsScreen.tsx`, `src/settings.ts`.

- **Test group (N7):** in test builds, "How did it go?" at the bottom of the card: five tap answers and a comment, shared by the member through any app. Only the answers and the version go: no job point, address, page text or time, and anything in the comment that looks like a coordinate, phone number, job number or street address is taken out. Release builds are signed with Sizeup's upload key when the build machine has one (`plugins/withReleaseSigning.js`, see `docs/test-group.md` (not in the public copy)), else the debug key. Code: `src/feedback.ts`, `src/Feedback.tsx`.

The app still carries a Geelong and Bellarine test area (`BUILT_IN` in `src/basemap.ts`: map, addresses, water, routing, roads and topo), used until a district is downloaded. There is no pack host yet: the Offline maps screen has a Pack host field for testing until the Sizeup R2 bucket exists (D7).

## Build

Needs Node 22, Java 17 and 21, Android SDK 37 and NDK 27.

The files for the built-in area are not committed. Their box must match `BUILT_IN` in `src/basemap.ts`.

1. Cut the basemap (15 MB) from a Protomaps daily build, with `go-pmtiles`:

```sh
go-pmtiles extract https://build.protomaps.com/YYYYMMDD.pmtiles assets/map/basemap.pmtiles --bbox=144.20,-38.40,144.75,-38.02 --maxzoom=15
```

2. Build the address pack for the same area (from the Vicmap open data WFS):

```sh
python ../spikes/s10-locating/fetch.py 144.20,-38.40,144.75,-38.02 /tmp/s10
python ../spikes/s10-locating/build_pack.py /tmp/s10 assets/map/addresses.sqlite 144.20,-38.40,144.75,-38.02
```

3. Build the water, routing, roads and topo files for the same area (needs `pyvalhalla`, `osmium`, `shapely`, `ijson` and `tippecanoe`, and downloads DTP's 477 MB statewide speed zones once):

```sh
python ../packs/build.py testarea 144.20,-38.40,144.75,-38.02 /tmp/testarea --zones-dir /tmp/zones
cp /tmp/testarea/water.sqlite /tmp/testarea/routing.tar /tmp/testarea/roads.sqlite /tmp/testarea/topo.pmtiles assets/map/
```

4. Build the map of the whole state for the incidents map (5 MB, under a minute, from the packs on `maps.sizeup.au`; needs `requests` and `pmtiles`):

```sh
python ../packs/state.py assets/map/state.pmtiles
```

If Vicmap is down, the published district 7 pack works too: copy its six files from `maps.sizeup.au` into `assets/map/` after checking each hash against `d07-manifest.json`. The app only uses the carried files for places in district 7.

5. Then:

```sh
npm ci
npm test            # location and address tests (Node)
npm run test:ui     # the 15 phone checks and 6 N6 checks, conditions, offline maps, water and roads, on the real screens (Jest)
npm run typecheck
npx expo prebuild -p android --no-install
cd android && ./gradlew assembleRelease
```

The APK is in `android/app/build/outputs/apk/release/`. Test builds are signed with the Android debug key. The `android/` folder is generated, so it is not committed.

## Layout

| Path | What |
| --- | --- |
| `web/` | The browser build (S28): the phone-only parts for the browser, its build and its check (`web/README.md`) |
| `App.tsx` | Screens and state: which job, nudging, the clipboard offer, short links |
| `src/location.ts` | Reading a location from links and text; Go links |
| `src/shortlink.ts` | Following a Google Maps short link |
| `src/address.ts` | Finding an address: the matcher from spike S10 |
| `src/addressPack.ts`, `src/addresses.ts` | Reading the area's address pack (SQLite), and opening it on the phone |
| `src/deployment.ts`, `src/deploymentStore.ts`, `src/deploymentDisk.ts` | N17 strike team marks: the deployment, its marks and water notes (pure), and its file, saved whole with the one before kept |
| `src/DeploymentScreen.tsx`, `src/DeploymentMap.tsx`, `src/useHere.ts` | N17: the deployment map, with topo, wind, incidents, hotspots and the truck; a job opens on top of it |
| `src/marks.ts`, `src/MarkScreen.tsx`, `src/PlaceMark.tsx`, `src/MarkTag.tsx` | N17 marks: when one saves in one tap, Place it, the tags with their ages, and crowding |
| `src/MarkedWater.tsx`, `src/markedWaterStore.ts` | N17 empty water: the crossed-out point on every map, and the marked water every map and nearest list reads while a deployment is open |
| `src/grid.ts`, `src/GridScreen.tsx` | N17 grid references: MGA zones 54 and 55 written in the app, reading what was typed, every place in Victoria it fits, and the square on the map |
| `src/pastDeployment.ts`, `src/pastStore.ts`, `src/PastScreen.tsx`, `src/PastMap.tsx` | N24 past deployments: what is kept and its timeline (pure), one file each on the phone, the list, and the map and timeline with nothing live on them |
| `src/settings.ts`, `src/AreaPicker.tsx` | The member's settings (their area, straight through, notice read), kept on the phone |
| `src/feedback.ts`, `src/Feedback.tsx` | N7: test group feedback, version |
| `plugins/withReleaseSigning.js` | Signs release builds with the upload key from the build machine's Gradle properties |
| `src/safety.ts`, `src/SettingsScreen.tsx` | N6: the unofficial and not-a-warning wording, the straight-through rule, what leaves the phone, the Settings and about screen |
| `src/water.ts`, `src/waterStore.ts`, `src/Water.tsx` | N4 water: nearest points, the routing request and ranking, the card section |
| `src/hotspots.ts`, `src/hotspotsStore.ts`, `src/HotspotLayer.tsx` | N12: satellite hotspots from DEA Hotspots, on the maps and under More, as estimates |
| `src/truck.ts`, `src/incidents.ts`, `src/incidentsStore.ts` | N11: the truck and the limits it can't use; fires near the route from CFA's feed |
| `src/roads.ts`, `src/roadsStore.ts`, `src/Roads.tsx` | N5 roads: access near the job, seasonal closures, closures snapshot, the card section |
| `modules/sizeup-routing` | Valhalla on the phone (Expo module, as tested in S12) |
| `src/packs.ts`, `src/packStore.ts`, `src/OfflineMaps.tsx` | N3 district packs: which district, manifest checks, download, checksum and swap, daily update, the screen |
| `assets/districts.json` | The 21 CFA district outlines, simplified (from `packs/build.py index`) |
| `src/weather.ts`, `src/weatherStore.ts`, `src/Conditions.tsx` | N2 conditions: reading the forecast, finding a wind change, keeping the last forecasts, the card section |
| `src/job.ts` | A job as the app holds it |
| `src/typeahead.ts` | Matching a half-typed address against the road names |
| `src/AddressScreen.tsx`, `src/PlacePoint.tsx` | The address screen, and moving the map under a fixed pin to place the point |
| `src/JobScreen.tsx`, `src/JobMap.tsx`, `src/MoreScreen.tsx` | The job: address, full map and one main action; the map itself; everything else |
| `src/mapView.ts`, `src/mapNotes.ts`, `src/check.ts` | The job map's sums (opening zoom, where labels go), its short words, and when the point must be checked. Pure |
| `src/wind.ts`, `src/WindLayer.tsx` | The wind moving on the maps: which way, how fast, where the arrows sit, and when they stay still |
| `src/Directions.tsx`, `src/WindBox.tsx`, `src/You.tsx`, `src/TurnIcon.tsx` | The directions screen, the wind box on both maps, the arrow or dot, and the turn pictures |
| `src/deploymentRoads.ts` | The same marks for the deployment map, from the truck and where the map is looking (D47) |
| `src/roadMarks.ts`, `src/RoadMarksLayer.tsx`, `tools/road-icons.mjs` | Closures, hazards, limits and fords on the maps (D46): which and where, the drawing, and its images |
| `src/MapStack.tsx`, `src/Motion.tsx` | The stack of map actions and the location button (D23), and the page slide and fade |
| `src/glance.ts`, `src/SizeupMark.tsx` | The Job page's glance rows, one big line and one small line each (D24), and the Sizeup mark for the address screen |
| `src/nav/` | Directions: `useDrive` runs them; `usePlan` finds the way from the station or a chosen start when the phone gives no position (D54), only to look at; `follow` keeps the place on the route and says turns; `way` finds what is on the way; `route` reads Valhalla's answer; `gps`, `voice` and `routing` are the phone's side |
| `__mocks__/` | The phone's GPS, voice and screen lock, stood in for screen tests |
| `modules/sizeup-intent` | Native module: the geo: link or shared text that opened the app |
| `plugins/withMapAssets.js` | Copies the map fonts and icons into the Android app at prebuild |
| `assets/map/` | Map styles for night and day, written by `tools/map-styles.mjs` from Protomaps' dark and light ones, fonts, icons |
| `test/` | Tests, run with Node's own test runner |

The package name is `au.sizeup.app`, from the `sizeup.au` domain (AR4). It cannot change once the app is on the Play Store. The domain was registered on 24 Dec 2026.

## Phone test (address screen)

1. **Ten addresses:** type ten you know, the way you would in the truck. Is the right one in the first four rows, and does the point land on the property?
2. **Keyboard:** it should be up when Sizeup opens, with rows showing above it. Count how many you can see.
3. **Speed:** the list should keep up with your typing, on the older phone too.
4. **Same street, two suburbs:** type `12 high st`. Each suburb should have its own row, nearest your area first.
5. **A corner:** type two roads you know that cross, with `&` between them.
6. **Flight mode:** repeat one. It should work the same.
7. **Not there:** type a made-up street. It should say so, with Try Google Maps and Pick on the map.
8. **Coming back:** press Back from the card and tap Finish job. The field should be empty and ready.

## Phone test (job map)

The labels, dots and buttons have only been drawn in a browser stand-in, so look hard at them on the phone.

1. **Arm's length:** open a job in town and hold the phone at arm's length. Can you read both hydrant numbers and distances?
2. **Look around:** drag, pinch and double tap. Do the labels stay on their hydrants, with no lag or jumping? Is it smooth on the older phone?
3. **Off the screen:** drag until a numbered hydrant is out of view. Its label should wait at the edge with an arrow pointing the right way. **Back to the job** should bring everything back.
4. **Tap a hydrant:** a label, then a plain dot. One strip should open for each, and the button should go to that hydrant.
5. **Dotted lines:** do they follow the road to each hydrant?
6. **Check the point:** open an estimated number, a corner, a pasted address and a suburb on its own. Each should say what to check, and the suburb should have no Go.
7. **More and back:** open More and close it. The map should be where you left it.
8. **Unverified water:** switch it on under More. Each should have a dashed ring and the word Unverified.
9. **Finish:** press Back on the job map. It should ask first; Keep the job keeps it. Finish job from More goes to the address screen, with How did that job go? under the list.
10. **Day mode, in the sun:** can you still read all of it?

## Phone test (directions)

**As a passenger, never the driver.** Nothing here has run in a moving vehicle. The directions have been driven only in tests, on real local routes.

1. **Allow location:** the notice shows again after this update. Got it should ask for your location. Pick Precise and While using the app.
2. **Starting by itself:** tap an exact address a few kilometres away. Directions should start with no other tap, and the time and distance should be close to what Google Maps says. How long from the tap to the first turn? Then try an estimated number: it should wait for Go.
3. **The turns:** is each one the right way, with the right road, in time to act on it? Write down any wrong turn, and whether the road data could have known.
4. **The voice:** can you hear it over the cab? Does it say each turn once far out and once near? Try the sound button.
5. **Miss a turn on purpose.** "Off the route" should show within a few seconds, then a new way. Time it.
6. **The map:** does it turn the way you're going, smoothly? Drag it, then Re-centre. Can you find yourself at a glance? Try Dot in Settings.
7. **Lock the phone for a minute**, then unlock it. It should pick up where you are.
8. **A warning on the way:** set a job on the far side of Brougham St, Geelong, so the way goes under the 2.7 m bridge, if you can. It should warn ahead of it. Try Go around it.
9. **The small map:** can you read the numbers at a glance, and tap it on a bumpy road? It should swap to the job map; Directions swaps back. How long does each swap take, and does the map flash? Try **Directions to the hydrant** too.
10. **Two maps at once:** is the big map still smooth, on the older phone too? Does the small one ever go blank or show behind the big one?
11. **Arriving:** the job map should open by itself, once, at the right moment. Drive on to a hydrant: the truck should follow.
12. **A rural job** at the end of a long driveway: does it say how far off the road the job is?
13. **The wind:** do the arrows on the map point the same way as the arrow in the box, as the map turns? Do they read as wind, not smoke? None should show on the small map; tap it and they should be on the job map. Is the map still smooth with them moving?
14. **Day mode in the sun, and at night.** How warm is the phone after 30 minutes, and how much battery did it use?
15. **Your truck:** set Heavy tanker in Settings and check the figures against the compliance plate. Set a job just past a bridge with a load limit under it, if you know one. The route should go round it with no tap, and More should say what it kept off. With Not set, it should only warn.
16. **Fires on the way:** on a day with a CFA fire near a road you can take, start directions past it. It should show CFA's type, status and time, say it once far out and once near, and only go around when you tap. Check the time against VicEmergency.
17. **Satellite hotspots:** on a day with fires, open a job near one. The squares should match the DEA Hotspots website, and More should give the nearest with its satellite and age. Can you tell the squares from the hydrant dots at arm's length? Tap one on the job map: it should say the satellite, how old and how close. Start directions past some: one warning for the group, said once far out and once near.
18. **Turning the map (N13):** turn the job map and the directions map with two fingers. Does it fight with pinch zoom? The compass should show once turned and put north back up when tapped, and the hydrant labels should stay clear of each other on a turned map.
19. **Overhead (N13):** on the way, tap Overhead: flat, north up, the arrow turning on the map. Tap Ahead to go back. Is Overhead easier to read at a roundabout?
20. **No Google Maps (N13):** there should be no Google Maps or Waze button. Type an address that isn't in the data: Open in Google Maps should be the one way there.
21. **Wind streaks (N13):** on a windy day, watch the streaks on the job map and on the way. Do they flow one way with no jump or reset? Do they stutter on this phone? Tap the wind box: they should go, with Arrows off in the box, and stay off for the next job.
22. **Lighter night map (N13):** at night and in full sun, can you pick out minor roads, water and street names at a glance? Do the hydrants, route and hotspots still stand out? Is it too bright in a dark cab?
23. **Pages (N13):** with directions running, tap Job: the Job page comes up and the turns keep being spoken. Tap Map: the same directions, not the job map. Try Back from each menu page, the menu, and the Job page. Does the close map show the three nearest hydrants at a glance? Is anything you used under More now hard to find?
24. **Incidents map (N13):** open it from the menu with signal. Are the squares where VicEmergency shows the same incidents? Tap a row: does the map go to it? Without signal, does it say so and keep the last read? Warnings: does Open VicEmergency open it?
25. **Incident icons (N14):** on the incidents map at arm's length, in sun and at night: can you tell a fire from a building fire, a vehicle and the grey ones, and a going one from one under control?
26. **Incidents on the job maps (N14):** with a job open near a real incident: is its icon where VicEmergency shows it, under the hydrants and the pin? Tap it: does the strip say CFA's words and when the feed was read? On the way, does it show on the directions map without getting in the way of the route?
27. **Smaller marker and water icons (N14):** on scene, is the small marker still easy to find, in sun and at night, and does it keep off the pin and the nearest hydrant? With unverified water on, can you tell a tank from a dam on the map before tapping?
28. **Transitions (N15):** driving, swap Ahead and Overhead a few times: does the dot stay on the route and in one spot while the map turns under it? Do Map and Job slide, and the swap to the job map fade, smoothly? With Remove animations on in the phone's settings, are they instant?
29. **The stack (N15; Job page and Menu are on the strip since D46):** driving, with one thumb: open the stack bottom left, turn Spoken turns and Wind arrows off and on, open the job map and the Job page from it, and close it by tapping the map and with Back. Is every button easy to hit in a moving truck? Does the location button re-centre after a drag, then swap Ahead and Overhead? Does the menu close from where it opened? Is the map's "i" clear of the stack?
30. **Disclaimer and credit (N15):** on a fresh install, and with a job shared to Sizeup before opening it: does the disclaimer come first, and the job open after I understand? Is "Unofficial. Not a warning service." on the address screen and the menu? On each map: does the credit show, then shrink to the i after 5 seconds or a touch, and can the i be tapped with a gloved finger?
31. **Stop and finish (N16; since D46 Stop is beside the time and Finish job is in the menu):** with directions running, open the stack: is Stop directions last before Close, and after it does the voice stop and the job map show with the job kept? On the job map, does Finish job in the stack ask Finish this job? first, and Finish job then go to the address screen? With gesture navigation and with three buttons: is there a little space above the status bar and above the bottom bar on every screen?
32. **Address screen (N16):** is the Sizeup mark and name at the top with the short notice under them? Does Menu, bottom left, open Offline maps, Settings and Sources? Is Paste the job bottom right, above the keyboard while it is up, and easy to reach with one thumb?
33. **Job card (N16):** on the Job page, do the three hydrant labels read at arm's length and stay clear of each other on the close map? Are the rows in the order water, roads, conditions, fires nearby, does Water start open, and do the others open and close with a gloved finger? Is a wind change in magenta in the Conditions row?
34. **Map and Job strip (N19):** on the job map, the Job page and with directions running: does a swipe along the strip bring the other page with your finger, and a tap on a name too, with gloves on? With gesture navigation and with three buttons, does it ever set off the phone's own home, back or app switch? Do both maps move smoothly with the pages? With Remove animations on, is it instant?
35. **Tapped hydrant (N19):** tap hydrant 1, hydrant 2 and an unnumbered dot, on the job map and the close map. Does each get its white ring and its distance at the bottom, does the map stay still, and does a tap on the map (and Back) put it back, but never the tap that picked it? Is the ring clear by night and in full sun? Does Directions to the hydrant go to that hydrant?
36. **Job page (N19):** are the time and Directions, and the bottom left button, in the same spots as on the map? Is there still enough room to read the rows, and are the three labels clear of each other on the shorter map (240, was 300)?
37. **Topo (D36):** open a job in the hills and turn Topo on in the stack. Do the 50 m lines and their heights read at arm's length, by night and in full sun, and can you still pick out the roads? Zoom in: do the 10 m lines come in without stuttering? With directions running, is the route still clear over the lines, and does the map stay smooth? Close Sizeup and open another job: is Topo still on?
38. **Downloads with the Sizeup label (N21):** with no pack host set in Offline maps, download or update your district, then open a job near a closure. Does the district finish and say it is ready offline, and do closures show with a fresh time?
39. **Road marks (D46):** open a job near a closure, a hazard and a low bridge. Does the box at the top count them, does Show all fit them and Back to the job return? Can you tell the marks apart at arm's length, by night and in full sun, and does a tap give the reason, the words from DTP and the time? With directions running and a closure on the route, does the warning still show and does Go around it work? Turn off Road hazards and Limits and fords, then open another job: are both back on?
40. **The menu on the strip (D46):** with one thumb, open the menu from the three bars and close it with the bars, Map, Job and Back. Does Finish job ask first, and is Stop beside the time easy to reach and hard to hit by accident? With no GPS yet, tap a hydrant and press Back: does it close the hydrant only? On a strike team deployment, are the menu bars in the same spot, and is Finish deployment in the menu asking first?
41. **Road marks on a deployment (D47):** start a deployment and open its map. Are closures, hazards, low bridges and fords there, and does the count say what is near the truck? Move the map 20 km away: do that place's limits come in, and zoomed well out does it say to zoom in? Drive a few kilometres: do the map and the count keep up without stuttering? Turn both switches off, open and finish a job on top, then close and open Sizeup: off after the job, on after opening again?
42. **Bug test fixes (27 Dec 2026):** parked in the station yard or a paddock, start directions: is the first turn said once, and do they carry on when you drive onto the road? With a warning up and a wind change forecast, on the phone's own screen and in its browser with the bars showing: can you see both, and reach Job map at the top of the layers list? Tap Go around it at a hazard with no other road: does it say No other way found? In the browser on Android and on an iPhone (a swipe from the edge), does Back ask before finishing the job? On a deployment, mark three things without moving, near a dam: does one tag show all three over the dam, and does a tap open each?
43. **Past deployments (N24):** with a deployment open in the version before, install this one over it: are the marks still there? Move one, remove one, undo one, then Finish. Close Sizeup fully, turn on flight mode and open it from Past deployments in the menu. Does the map load, can it be mistaken for a current one, and does the timeline have the move and the removal but not the undone mark? Tap a line, then a mark: does each take you to the other, with the line in view on a long list? Then Carry on, finish again, rename it and delete it, and open a job where water had been marked empty: is it back in the list?
44. **Smaller bug test fixes (27 Dec 2026):** at a job you know, do the hydrant distances match on the map, in the strip and on the Job page, and are they in the order you would drive to them? At night, can you read the road number signs? Is the map credit clear of the location button and the hydrant labels? Parked with directions running and not moving for a minute, in the app and in the browser: does "No GPS" come up when it shouldn't?
45. **Location that stays silent, and the incidents map (27 Dec 2026):** in Firefox and Chrome on Android, and Safari on an iPhone, indoors and outside: open a job. Do directions come up within about 15 seconds? If not, which words show, and is Android's location icon on? Give the browser approximate location only: does it say how closely the phone knows where it is? Open the incidents map and zoom out: is the whole of Victoria drawn, with towns and main roads?
46. **Your station (D54):** set Your station in Settings by its address: is the pin on the station, and is it still set after closing Sizeup? While choosing it, is there an empty band across the top of the map? (The test browser shows one; the map itself is whole.) Turn the phone's location off and open a job: after about 15 seconds, does it show the way "From your station, not where you are", and could anyone mistake it for live directions? Tap Show the route, then Change start. Turn location back on: do directions take over by themselves, and does the voice start only then?

## Phone test (water, gates and low bridges)

Rebuild the test area files first (`packs/README.md`).

1. **In town:** open a job in Ocean Grove. The hydrants should show as fast as before.
2. **Out of town:** open a job on a farm well away from a town, in flight mode. "Still checking hydrants further out" should show, then go. Time it. Are the three the ones you would drive to?
3. **Change jobs part way:** open a second job while the first is still checking. Only the second job's hydrants should show.
4. **Gates:** under More, Roads should say how many gates and barriers are mapped within 2 km. Do you know them?
5. **A low bridge:** set a point near Brougham St, Geelong. The map should warn of the 2.7 m height limit.

## Phone test (N1)

`npm run test:ui` runs all 15 checks below on the real screens, with the phone's parts stood in (`test/ui/checks.test.tsx`): the map reports a centre the test chooses, links, the clipboard and the Back button are captured, network calls are faked, and addresses come from a small made-up pack (`test/ui/pack.ts`) with an L-shaped rural road, a street with odd and even sides, and a road name in three towns. What it cannot show is how the phone itself behaves (the Android chooser, Google Maps and Waze opening, the map drawing, speed), so a phone run is still worth doing before a release.

`test/ui/conditions.test.tsx` checks the conditions section the same way, with Open-Meteo's answers made up: wind, gusts, temperature and humidity; a NW to SW change and its time; a steady day; no signal with nothing kept, then trying again; a kept forecast shown with no signal, greyed and warned when 4 hours old; a kept forecast for another area not shown; a fresh one used without asking again; the service's own error shown; the credit and fire danger links. `test/ui/offline.test.tsx` checks offline maps with the phone's files in memory and a fake pack host: no host set; Your area's district downloaded on Wi-Fi and checked; asking before mobile data; a file that fails its checksum thrown away with the old pack kept; an update downloading only the changed file; remove; a district with no pack; the daily update (Wi-Fi only, once a day); and which pack's map a point uses. `test/packs.test.ts` checks district lookups (Drysdale, Mildura, Bairnsdale, Sydney), manifest checks and what needs downloading.

`test/ui/checks.test.tsx` also runs six N6 checks on the real App: straight through opens navigation at once for an exact link and leaves the card ready; it never skips the card for an address, a short link, a point outside Victoria or typed text; the setting is chosen and kept in Settings and about; the notice shows until read; every card says it is unofficial and not a warning service and where the address came from; and a shared page's text (job number, caller, phone number, map codes) is never sent and never written to storage, with Go handing over only the point. `test/safety.test.ts` checks the straight-through rule. `test/feedback.test.ts` and `test/ui/feedback.test.tsx` check that shared feedback holds the answers and version only, that page-like details typed into the comment are taken out, that closing the share sheet keeps the answers, and that the version matches `app.json`.

`test/ui/roads.test.tsx` reads a made-up roads table in SQLite: the job's own road, a seasonal 4WD track closed in July, a ford, and a ford 5 km away left out; no road within 150 m says access may be private. Through the real hook with a fake pack host: near closures shown with their age and far ones left out, the same statewide file asked for whatever the job, a kept snapshot used with no signal and one over 3 hours old not shown, Check again, and no fetch at all when no host is set. `test/roads.test.ts` checks line decoding and distance, seasonal dates either side of the new year, the notes and their order, and closures filtering.

`test/ui/water.test.tsx` runs the water search on a made-up water table in SQLite with a stand-in router: a hydrant nearest in a straight line but 3 km round by road drops out of the top 3; routing failing falls back to straight line and says so; with few hydrants close it looks further out and sends at most 50 to routing; the card numbers hydrants, shows the checked date and opens Google Maps to the one tapped; mapped tanks and dams stay hidden until asked and are flagged unverified. `test/water.test.ts` checks distances, bearings, reading Valhalla's answer (both shapes) and the card's wording.

`test/weather.test.ts` checks the rounding, the reading of the answer and the wind change rules (a wobble, a one-hour blip and light winds are not changes).


On an Android phone with Google Maps (and Waze, if you use it):

1. **geo: link:** in Chrome, go to `data:text/html,<a href="geo:-38.19406,144.47178">Job</a>` and tap Job. Pick Sizeup. The card should show the point near Leopold on the map.
2. **Google Maps:** tap Google Maps. It should start directions to the point. Come back, open More and tap Waze.
3. **Move the point:** under More, tap Move the point, move the map a little, tap Done. The screen should say how far you moved it, and Go should use the new point. Tap Undo the nudge.
4. **Clipboard:** in Google Maps, press and hold to drop a pin, tap the coordinates to copy them, then open Sizeup (swipe it away first). Paste should show beside the field; tap it. Copy something that isn't a job: Paste should not show.
5. **Share, with signal:** in Google Maps, share a dropped pin to Sizeup. It should read the shared link and show the point.
6. **Share, without signal:** turn on flight mode and share again. It should say the link could not be read, and offer to open it in Google Maps or place the point.
7. **Text with no location:** share the words "GRASS FIRE" to Sizeup. It should ask for the address or let you place the point. Type an address that isn't in the maps and check that Go hands it to Google Maps.
8. **Back button:** from the moving map or More, Back closes it; from the job, Back asks before finishing it.
9. **An address:** type or paste an address you know on the Bellarine (your station's, say). The point should land on the property, with "Address point". Go should go to the point.
10. **A number that isn't there:** the same road with a number that doesn't exist. It should say "Estimated point", show how it was estimated, and offer "Send the address to Google Maps instead".
11. **Road only, or page-style text:** share `STRUCTURE FIRE JETTY RD CLIFTON SPRINGS`. It should find Jetty Road in Clifton Springs (middle of the road, as an estimate).
12. **No locality:** share `12 HIGH ST` to Sizeup. It should pick one and offer the other places with a High Street; tap one and the card should move there.
13. **Offline:** in flight mode, repeat step 9. It should work the same.
14. **Your area:** in Settings, tap Your area and pick your brigade's locality. Then share `12 HIGH ST` again: the nearest High Street should be picked first, with the note "the nearest your area".
15. **A rural number that isn't there:** on a winding rural road you know, type a number between two real ones. The estimate should sit on the road between them, on the right side, not cut across a paddock.
