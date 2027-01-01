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
- **Privacy:** the job text stays in memory on the phone and is never saved. It is not sent, unless the member taps Try Google Maps or Open in Google Maps. What was last copied is checked on the phone when Sizeup opens or comes back, to offer Paste the job. Addresses are looked up in the pack on the phone, not sent anywhere. The network is used for three things: downloading district packs (from the pack host, asking only for a district's files); following a Google Maps short link (to Google, which made it); and the forecast, which asks Open-Meteo for the job's area rounded to 0.1 degree (about 10 km), never the job's point or text. Then whatever the member's navigation app does after Go. The app asks for location once, with the first notice, and uses it on the phone for directions while a job is open. It has no background location permission.

- **Offline maps (N3):** the map and address data for a whole CFA district, downloaded to the phone from the Offline maps screen (Maps on the first screen). It suggests the district that holds Your area, lists the other 20, shows each download's size, asks before using mobile data, and shows progress with a Stop button. Each file is checked (size and SHA-256) before it is swapped in, so a bad or interrupted download leaves the old pack in use. Once a day, when Sizeup opens with no job and the phone is on Wi-Fi, it updates the districts on the phone. The card's map comes from the district pack that holds the point; if none does, the map says which district to download. Addresses are looked up in every pack on the phone, the one with Your area first. Packs are built with `packs/build.py` (see `packs/README.md`). Code: `src/packs.ts`, `src/packStore.ts`, `src/OfflineMaps.tsx`, `src/basemap.ts`, `src/addresses.ts`, `src/addressSearch.ts`.

- **Water (N4):** the three nearest hydrants by road from the job, with driving distance and time, straight-line distance and direction, and when the water corporation last checked each one. The 50 nearest in a straight line go to Valhalla on the phone (the district pack's routing file: Vicmap roads and DTP speed zones), and are ranked by driving time (times x 1.25, D100). If one further out could still be quicker to drive to, the card shows that first answer, says it is still checking, and tries one hydrant in each 800 m block, then all of the quickest blocks. If routing fails, the card says so and ranks by straight line. Hydrants are numbered on the map; tap one for "Go to this hydrant". Mapped tanks and dams are a separate list, hidden until asked, flagged "Unverified" with a dashed outline and a question mark on the map (D8). Whether a hydrant carries recycled water is in the data but not shown until its meaning is confirmed. Code: `src/water.ts`, `src/waterStore.ts`, `src/Water.tsx`, `modules/sizeup-routing`.

- **Roads (N5):** the job's own road from Vicmap Transport (name, class, sealed or unsealed), and within 2 km anything worth knowing: seasonal tracks (closed now, or open until when), fords, load limits, height limits under 4.6 m (trucks without a permit are 4.3 m at most), 4WD tracks. Under those, how many gates and barriers Vicmap maps within 2 km, how far the nearest is and the year of its record; the data does not say if one is locked. A pack from before these says to update it. Only the 2 km around the job is checked, not the way there. Under that, current closures within 15 km from DTP's Unplanned Disruptions - Road, with how old the snapshot is; a snapshot over 3 hours old is not shown. The phone reads one statewide `closures.json` from the pack host, kept by the Worker (`../worker`), so the DTP key never reaches phones and the fetch says nothing about where the job is. Until the host and the DTP key exist, the card says closures are not set up and offers VicTraffic. Code: `src/roads.ts`, `src/roadsStore.ts`, `src/Roads.tsx`.

- **Settings and safety (N6):** a Settings and about screen (from the first screen). When a job comes in from SAS, a link or a share: show the card (default), or go straight to Google Maps or Waze. Straight through happens only for exact coordinates in Victoria; an address, an estimated point, a short link, typed or clipboard text always shows the card first, and the card is waiting on return. A one-time notice, and every card's footer, point to VicEmergency for warnings (D68). Every part of the card says where it came from and when: address and map pack, forecast time, water and road pack, hydrant checked date, closures age. The About screen sets out what leaves the phone (gate G5). Code: `src/safety.ts`, `src/SettingsScreen.tsx`, `src/settings.ts`.

- **Test group (N7):** in test builds, "How did it go?" at the bottom of the card: five tap answers and a comment, shared by the member through any app. Only the answers and the version go: no job point, address, page text or time, and anything in the comment that looks like a coordinate, phone number, job number or street address is taken out. Release builds are signed with Sizeup's upload key when the build machine has one (`plugins/withReleaseSigning.js`, see `docs/test-group.md` (not in the public copy)), else the debug key. Code: `src/feedback.ts`, `src/Feedback.tsx`.

The app carries no district of its own (D119). Until one is downloaded there are no addresses, water, limits or directions, and the address screen says so with a Download button. Points and map links still open, on the rough map of the state, or the streets over the internet with signal (D96). Water, roads and the map for a place come only from that place's own downloaded district, never another's (R1).

## Build

Needs Node 22, Java 17 and 21, Android SDK 37 and NDK 27.

1. The named places (fire, police, ambulance and SES stations, hospitals, schools, halls; D61) are committed in `assets/places.json`. Refresh them with `python ../packs/places.py assets/places.json` (under a minute, from Vicmap Features of Interest; needs `requests`).

2. Build the map of the whole state that every map starts from (5 MB, under a minute, from the packs on `maps.sizeup.au`; needs `requests` and `pmtiles`):

```sh
python ../packs/state.py assets/map/state.pmtiles
```

4. Then:

```sh
npm ci
npm test            # location and address tests (Node)
npm run test:ui     # the 15 phone checks and 6 N6 checks, conditions, offline maps, water and roads, on the real screens (Jest)
npm run typecheck
npx expo prebuild -p android --no-install
cd android && ./gradlew assembleRelease
```

Before a test build goes out, check What's new has it: `node scripts/whats-new.mjs check` from the top folder (Releasing in `web/README.md`).

The APK is in `android/app/build/outputs/apk/release/`. Test builds are signed with the Android debug key. If Maven Central answers 429, add `--init-script` with the full path of `spikes/s12-platform/central-mirror.gradle`. The `android/` folder is generated, so it is not committed.

A crash report names the code it stopped in. Android's names are kept as written (`-dontobfuscate` in `app.json`). JavaScript's are a place in the bundle: to find the line, keep `android/app/build/generated/sourcemaps/react/release/index.android.bundle.map` with each build that goes out, or build it again from the same commit.

## Layout

| Path | What |
| --- | --- |
| `modules/sizeup-crash` | What Android or iOS saw when Sizeup closed by itself (B17). The iOS part waits for the iPhone app and has never been compiled |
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
| `src/safety.ts`, `src/SettingsScreen.tsx` | N6: the VicEmergency wording (D68), the straight-through rule, what leaves the phone, the Settings and about screen |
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
| `src/Directions.tsx`, `src/WindDot.tsx`, `src/You.tsx`, `src/TurnIcon.tsx` | The directions screen, the wind dot on both maps, the arrow or dot, and the turn pictures |
| `src/deploymentRoads.ts` | The same marks for the deployment map, from the truck and where the map is looking (D47) |
| `src/roadMarks.ts`, `src/RoadMarksLayer.tsx`, `tools/road-icons.mjs` | Closures, hazards, limits and fords on the maps (D46): which and where, the drawing, and its images |
| `src/MapStack.tsx`, `src/Motion.tsx` | The stack of map actions and the location button (D23), and the page slide and fade |
| `src/glance.ts`, `src/SizeupMark.tsx` | The Job page's glance rows, one big line and one small line each (D24), and the Sizeup mark for the address screen |
| `src/nav/` | Directions: `useDrive` runs them; `usePlan` finds the way from a chosen start when the phone gives no position (D54), only to look at; `follow` keeps the place on the route and says turns; `way` finds what is on the way; `route` reads Valhalla's answer; `gps`, `voice` and `routing` are the phone's side |
| `__mocks__/` | The phone's GPS, voice and screen lock, stood in for screen tests |
| `modules/sizeup-intent` | Native module: the geo: link or shared text that opened the app |
| `modules/sizeup-cover` | Native module: the colour of a map before its first picture, night or day, in place of MapLibre's cream |
| `plugins/withMapAssets.js` | Copies the map fonts and icons into the Android app at prebuild |
| `tools/emulator-check.mjs` | Opens an Android build on an emulator and walks its maps (Emulator check, below) |
| `tools/patch-maplibre.mjs` | One fix to the map library's Android code, made on install: a map whose style changes gets every layer back, in order (X25) |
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

**As a passenger, never the driver.** Alex has used Sizeup on a real deployment, and N10 is done (30 Dec 2026).

**What has been run.** N10 to N16 on Alex's phone, 26 Dec 2026, and tests 34 to 38 the same day. The ones marked Done below were marked off on 30 Dec 2026, from that deployment. Alex said 39, 44, 69, 70, 74, 78 to 83 and 85 worked there; 40, 41, 50, 61 to 67, 76 and 77 were taken from ordinary use. No one went through them question by question. Still to run: the rest, mostly ones that need a check against another source (VicEmergency, CFA, DEA Hotspots, a compliance plate), flight mode or a set-up place, and 87 on, which cover work that hasn't been in a build on a phone yet.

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
15. **Your truck:** set Heavy tanker in Settings and check the figures against the compliance plate. Set a job just past a bridge with a load limit under it, if you know one. The route should go round it with no tap, and the Job page should say "Route avoids:" and what. With no truck set, it should only warn.
16. **Fires on the way:** on a day with a CFA fire near a road you can take, start directions past it. It should show CFA's type, status and time, say it once far out and once near, and only go around when you tap. Check the time against VicEmergency.
17. **Satellite hotspots:** on a day with fires, open a job near one. The squares should match the DEA Hotspots website, and More should give the nearest with its satellite and age. Can you tell the squares from the hydrant dots at arm's length? Tap one on the job map: it should say the satellite, how old and how close. Start directions past some: one warning for the group, said once far out and once near.
18. **Turning the map (N13):** turn the job map and the directions map with two fingers. Does it fight with pinch zoom? The compass should show once turned and put north back up when tapped, and the hydrant labels should stay clear of each other on a turned map.
19. **Overhead (N13):** on the way, tap Overhead: flat, north up, the arrow turning on the map. Tap Ahead to go back. Is Overhead easier to read at a roundabout?
20. **No Google Maps (N13):** there should be no Google Maps or Waze button. Type an address that isn't in the data: Open in Google Maps should be the one way there.
21. **Wind streaks (N13):** on a windy day, watch the streaks on the job map and on the way. Do they flow one way with no jump or reset? Do they stutter on this phone? Turn off Wind arrows in the layers button: they should go, and stay off for the next job.
22. **Lighter night map (N13):** at night and in full sun, can you pick out minor roads, water and street names at a glance? Do the hydrants, route and hotspots still stand out? Is it too bright in a dark cab?
23. **Pages (N13):** with directions running, tap Job: the Job page comes up and the turns keep being spoken. Tap Map: the same directions, not the job map. Try Back from each menu page, the menu, and the Job page. Does the close map show the three nearest hydrants at a glance? Is anything you used under More now hard to find?
24. **Incidents map (N13):** open it from the menu with signal. Are the squares where VicEmergency shows the same incidents? Tap a row: does the map go to it? Without signal, does it say so and keep the last read? Warnings: does Open VicEmergency open it?
25. **Incident icons (N14):** on the incidents map at arm's length, in sun and at night: can you tell a fire from a building fire, a vehicle and the grey ones, and a going one from one under control?
26. **Incidents on the job maps (N14):** with a job open near a real incident: is its icon where VicEmergency shows it, under the hydrants and the pin? Tap it: does the strip say CFA's words and when the feed was read? On the way, does it show on the directions map without getting in the way of the route?
27. **Smaller marker and water icons (N14):** on scene, is the small marker still easy to find, in sun and at night, and does it keep off the pin and the nearest hydrant? With unverified water on, can you tell a tank from a dam on the map before tapping?
28. **Transitions (N15):** driving, swap Ahead and Overhead a few times: does the dot stay on the route and in one spot while the map turns under it? Do Map and Job slide, and the swap to the job map fade, smoothly? With Remove animations on in the phone's settings, are they instant?
29. **The stack (N15; Job page and Menu are on the strip since D46):** driving, with one thumb: open the stack bottom left, turn Spoken turns and Wind arrows off and on, open the job map and the Job page from it, and close it by tapping the map and with Back. Is every button easy to hit in a moving truck? Does the location button re-centre after a drag, then swap Ahead and Overhead? Does the menu close from where it opened? Is the map's "i" clear of the stack?
30. **Disclaimer and credit (N15):** on a fresh install, and with a job shared to Sizeup before opening it: does the disclaimer come first, and the job open after I understand? Is "For warnings, check VicEmergency." on the address screen and the menu? On each map: does the credit show, then shrink to the i after 5 seconds or a touch, and can the i be tapped with a gloved finger?
31. **Stop and finish (N16; since D46 Stop is beside the time and Finish job is in the menu):** with directions running, open the stack: is Stop directions last before Close, and after it does the voice stop and the job map show with the job kept? On the job map, does Finish job in the stack ask Finish this job? first, and Finish job then go to the address screen? With gesture navigation and with three buttons: is there a little space above the status bar and above the bottom bar on every screen?
32. **Address screen (N16):** is the Sizeup mark and name at the top with the short notice under them? Does Menu, bottom left, open Offline maps, Settings and Sources? Is Paste the job bottom right, above the keyboard while it is up, and easy to reach with one thumb?
33. **Job card (N16):** on the Job page, do the three hydrant labels read at arm's length and stay clear of each other on the close map? Are the rows in the order water, roads, conditions, fires nearby, does Water start open, and do the others open and close with a gloved finger? Is a wind change in magenta in the Conditions row?
34. **Map and Job strip (N19):** on the job map, the Job page and with directions running: does a swipe along the strip bring the other page with your finger, and a tap on a name too, with gloves on? With gesture navigation and with three buttons, does it ever set off the phone's own home, back or app switch? Do both maps move smoothly with the pages? With Remove animations on, is it instant?
35. **Tapped hydrant (N19):** tap hydrant 1, hydrant 2 and an unnumbered dot, on the job map and the close map. Does each get its white ring and its distance at the bottom, does the map stay still, and does a tap on the map (and Back) put it back, but never the tap that picked it? Is the ring clear by night and in full sun? Does Directions to the hydrant go to that hydrant?
36. **Job page (N19):** are the time and Directions, and the bottom left button, in the same spots as on the map? Is there still enough room to read the rows, and are the three labels clear of each other on the shorter map (240, was 300)?
37. **Contours and tracks (D36):** open a job in the hills and turn Contours and tracks on in the stack. Do the 50 m lines and their heights read at arm's length, by night and in full sun, and can you still pick out the roads? Zoom in: do the 10 m lines come in without stuttering? With directions running, is the route still clear over the lines, and does the map stay smooth? Close Sizeup and open another job: is Topo still on?
38. **Downloads with the Sizeup label (N21):** with no pack host set in Offline maps, download or update your district, then open a job near a closure. Does the district finish and say it is ready offline, and do closures show with a fresh time?
39. **Done.** **Road marks (D46):** open a job near a closure, a hazard and a low bridge. Does the box at the top count them, does Show fit them and Back to the job return? Can you tell the marks apart at arm's length, by night and in full sun, and does a tap give the reason, the words from DTP and the time? With directions running and a closure on the route, does the warning still show and does Go around it work? Turn off Road hazards and Height and load limits, fords, then open another job: are both back on?
40. **Done.** **The menu on the strip (D46):** with one thumb, open the menu from the three bars and close it with the bars, Map, Job and Back. Does Finish job ask first, and is Stop beside the time easy to reach and hard to hit by accident? With no GPS yet, tap a hydrant and press Back: does it close the hydrant only? On a strike team deployment, are the menu bars in the same spot, and is Finish deployment in the menu asking first?
41. **Done.** **Road marks on a deployment (D47):** start a deployment and open its map. Are closures, hazards, low bridges and fords there, and does the count say what is near the truck? Move the map 20 km away: do that place's limits come in, and zoomed well out does it say to zoom in? Drive a few kilometres: do the map and the count keep up without stuttering? Turn both switches off, open and finish a job on top, then close and open Sizeup: off after the job, on after opening again?
42. **Bug test fixes (27 Dec 2026):** parked in the station yard or a paddock, start directions: is the first turn said once, and do they carry on when you drive onto the road? With a warning up and a wind change forecast, on the phone's own screen and in its browser with the bars showing: can you see both, and reach Job map at the top of the layers list? Tap Go around it at a hazard with no other road: does it say No other way found? In the browser on Android and on an iPhone (a swipe from the edge), does Back ask before finishing the job? On a deployment, mark three things without moving, near a dam: does one tag show all three over the dam, and does a tap open each?
43. **Past deployments (N24):** with a deployment open in the version before, install this one over it: are the marks still there? Move one, remove one, undo one, then Finish. Close Sizeup fully, turn on flight mode and open it from Past deployments in the menu. Does the map load, can it be mistaken for a current one, and does the timeline have the move and the removal but not the undone mark? Tap a line, then a mark: does each take you to the other, with the line in view on a long list? Then Carry on, finish again, rename it and delete it, and open a job where water had been marked empty: is it back in the list?
44. **Done.** **Smaller bug test fixes (27 Dec 2026):** at a job you know, do the hydrant distances match on the map, in the strip and on the Job page, and are they in the order you would drive to them? At night, can you read the road number signs? Is the map credit clear of the location button and the hydrant labels? Parked with directions running and not moving for a minute, in the app and in the browser: does "No GPS" come up when it shouldn't?
45. **Location that stays silent, and the incidents map (27 Dec 2026):** in Firefox and Chrome on Android, and Safari on an iPhone, indoors and outside: open a job. Do directions come up within about 15 seconds? If not, which words show, and is Android's location icon on? Give the browser approximate location only: does it say how closely the phone knows where it is? Open the incidents map and zoom out: is the whole of Victoria drawn, with towns and main roads?
46. **Your station (D54):** set Your station in Settings by its address: is the pin on the station, and is it still set after closing Sizeup? While choosing it, is there an empty band across the top of the map? (The test browser shows one; the map itself is whole.) Turn the phone's location off and open a job: after about 15 seconds, does it offer Choose a start, with Your station as one tap (D113)? Tap it: does it show the way "From your station, not where you are", and could anyone mistake it for live directions? Tap Show the route, then Change start. Turn location back on: do directions take over by themselves, and does the voice start only then?
47. **Android feedback fixes (27 Dec 2026):** at a job, zoom the map out by hand: does it stay where you put it? With wind at 10, 30 and 50 km/h, are the arrows fewer and fainter in light wind, more and yellow in strong wind, and never in the way of a hydrant or the pin? On the address screen with the keyboard up, can you reach Menu at the top right? In Sources and about, tap Open VicEmergency: does the VicEmergency app open if it is installed (F13)?
48. **Offline maps by map (F5, F21 to F23):** open Offline maps. Tap two districts on the map: do they turn blue, and is each easy to hit with a thumb? Tap Around my area: are your district and the ones touching it chosen? Download them on Wi-Fi: do they come one after another, and does the list stay in district order? Open a job, then the menu: is Offline maps there, with the job's district chosen?
49. **Toasts and the background check (D59, D60):** in flight mode, open a job: does "No wind forecast" show, then go after about 5 seconds, and not come back while the job is open? Leave Sizeup closed overnight on Wi-Fi with a district one version behind: is it up to date in the morning without opening it (Offline maps says the date)? Is there any notification or battery warning about it?
50. **Done.** **Finding the way and on scene (D58):** in a spot with weak signal, tap Directions: does the button turn grey and say Finding the way, with a line running along it and Stop beside it, and after 10 seconds count the seconds? Drive to a job and arrive: does the map go full screen by itself, with no address bar, a slim card at the foot and the job and its two nearest hydrants in view? Tap Stop on the way to another job: the same? Is the smaller Directions button still easy to hit?
51. **Stations and named places (F7, V7, D61):** in Settings, Your station: with your area set, are the nearest fire stations listed before you type? Type your brigade's name: is your station there, and is its pin on the station? Pick it on the map instead, near the station: is it called by the station's name, not coordinates? On the address screen, type a school, hospital or police station you know: is it found, and does the card say "Named place, not an address. Check it."? Is any well-known station missing, or named oddly?
52. **A moved point (F26):** find a station or address, then Move it a long way (a few km): does the heading say "Moved by you" and how far from the old place? Move it only a few metres: does it keep the name?
53. **Move the pin and Finish job on the map (F27, D95):** before Go and after Stop, are Move the pin and Finish job in the bar, easy to hit, and out of the way of Go? Are they gone while driving?
54. **Download from the map (F28):** pan or place a point in a district not on the phone: does "No offline map here." have a Download button for that district? On mobile data, does it ask first? Does the map fill in when it is done, and does the download carry on if you leave that screen?
55. **Your data (F29):** replaced by 131 (D121).
56. **Copying text (F30):** long-press text on Sources, Privacy, the Job page and the water list: can you select and copy it? Do buttons and rows still work with a plain tap?
57. **First launch (F1 to F3):** clear Sizeup's storage and open it: does the notice read easily, one point a line with its icon? Do Privacy and Security open and come back?
58. **Setup (F4, F22):** after I understand: truck, then station (is your station in the list?), then Offline maps with your district and its neighbours chosen. Is your area set from the station afterwards, in Settings? Can each step be skipped? Share a job before finishing setup: does the job open first?
59. **Downloads in the background (F31 to F34):** in setup, choose several districts and Download: is the size on the button straight away? Does Continue, keep downloading take you on while the address screen says how far along it is? Does the menu show one short line for maps? On the district map, can you tell what is on the phone from what is chosen? What happens to a download if you switch apps for a minute?
60. **All maps in setup, the route's districts, the new limit signs (F35, F36, D63):** in setup, does Download 21 and continue take you straight on, with the address screen counting through them? Start a job in a district you don't have, a few districts away: does the Download button name the ones on the way? Can you read the height and load numbers inside the red rings at arm's length, at night?
61. **Done.** **Long press to mark (F37, D64):** on a deployment, hold a finger on the map: does Mark open, and does the mark land where you held, not where the finger slid to? Does a hold while you pan the map do nothing? From the Mark button, does each kind open on the map at the truck to place?
62. **Done.** **Directions to a mark, Has water, marks everywhere (F38, F39, D65):** on a deployment, tap a mark and Directions: does the job open with the deployment's marks still on its map? Mark a dam Has water: can you tell its tick from a hydrant at a glance, and does it look older after a couple of hours? Drop a pin, for a job and for where you start from: are the incidents and marks there?
63. **Done.** **Remove a mark from a job (F40):** on a job opened from a deployment, tap a deployment mark, then Remove: does it go, and does Undo bring it back? Back on the deployment map, is it gone there too?
64. **Done.** **Over the bay (F41):** on the deployment map, move over the middle of Port Phillip, close in and then zoomed out over the state: is there no "No map here", no "outside Victoria" and no zoom line? Out in Bass Strait, past sight of land, do they come back?
65. **Done.** **What a tank or dam is (F42):** tap an Unverified dam on a job's map, then one on the deployment map: does each say what it is, Vicmap's feature number, and which district's data it came from, and can the words be selected?
66. **Done.** **The menu (F43):** open the menu on the address screen: are New job and Start a deployment first, and does New job bring the keyboard up in the address box? On a deployment, are New job and Finish deployment first, and does Offline maps open over it and come back?
67. **Done.** **Map in the menu (F46):** open Menu, then Map: does it open on you, with wind, incidents, hotspots and water, and no Mark? Tap an empty spot: does it say how far and give Directions (New job here went in D112)? Does it open a job there, and does Back on the phone close the spot, then the map?
68. **Hotspot squares (F45):** on a day with fires, zoom in on some on any map: is each a see-through square, Himawari's wide ones under VIIRS's small ones, older ones outlined? Do they match the DEA Hotspots website, with no square shown twice for one pass? Tap one: does it say which satellite and how big? Zoom out: back to the small squares?
69. **Done.** **Warnings on the maps:** on a day with warnings, open Map from the menu, a deployment and a job: are the areas there in the right places against VicEmergency's own map, readable in sun and at night, with hydrants still clear through the fill? Can a triangle be hit with a gloved finger, and does its strip say the level, "To the public", the places, how far and the read time, with Full warning working with no signal?
70. **Done.** **The job line:** open a job inside a warning area: is "Job is inside a Watch and Act area" readable at arm's length, and does it open the card? Is the Warnings row on the Job page first? Outside an area, is there no line at all?
71. **On the way:** drive towards an area: does "Watch and Act area in 900 m" show quietly from about 2 km out, never spoken, wait behind a closure, and go once the truck is across?
72. **The list and the address screen:** with warnings within 30 km of your area, is there one line under the address box, and does it open Warnings and incidents? On a poor signal, does the list say when it was read, and with no read at all, the box and Open VicEmergency? Do temperature, humidity and last light show in the map's wind box?
73. **Fire danger:** on a day with ratings, open a job, a deployment and the Map: does the rating and Total Fire Ban match CFA's own site for the district, in its words, with the colour readable in sun? Try a job near a district line (the Calder north of Gisborne): are both districts named? After midnight with no signal, does yesterday's rating stay off the screen?
74. **Done.** **Burn areas:** near a mapped fire, are the brown dashed areas there, clearly unlike the hotspot squares and the warning areas, with hydrants still readable? Tap a hotspot or a spot inside one: does it name the area and the date it was mapped?
75. **One way in:** open jobs at addresses you know: a long no through road, a court, a rural lane with a 4WD track out the back, and a street with two ways out. Does each say what you know, with the right road it joins and the unsealed part? Is the thin line on the job map along the right road? Is a short court or a driveway left unsaid?
76. **Done.** **The quieter deployment map (D75):** in the cab, is the fire danger chip readable at arm's length, and does a tap give the full line? Is the wind dot's arrow and speed readable, and the yellow ring on a windy day? Where something is missing (no closures, no district), does the toast show and then the small circle behind the dot, and does a tap on either open the wind and the notices together? Can the Download button be put away with Hide, and found again on that card?
77. **Done.** **The wind dot everywhere:** on the job map and on the way, is it the same dot as the deployment map, does a tap open the wind with any notices, and does the arrow turn with the map on the way?
78. **Done.** **Directions for an estimate (D76):** share or type a job that is only the middle of a street, or a corner. Do directions start by themselves, with the check still said? For a farm with a long drive, does it start to the road within 1 km?
79. **Done.** **Incidents (D77):** tap an incident on the job map, the deployment map and the Map. Does it say when it started and the resources, matching VicEmergency? Does Directions go there, and on the job map come back to the job?
80. **Done.** **Creek and river names:** zoom in on a creek or river you know. Is its name along it, and are road names readable without crowding the map?
81. **Done.** **From a deployment to a job:** start a deployment outside the station's district, wait for the truck dot, then open a job. Does the way start from the truck straight away, not the station? Zoom out and round the job: is there no black, with the rough map past the district's edge?
82. **Done.** **Directions across districts (D78):** in Offline maps, download Directions across districts. Then, from a start in one district, open a job in another (Inverleigh to Winslow, say). Does the way come straight away, and the time look right? In the browser on the phone, does it route without the tab reloading?
83. **Done.** **Public buildings on the maps (D80):** on the job map, the deployment map and Map, zoom in on a town you know. Are the round tiles clear of the hydrants and incidents at arm's length, by day and at night? Tap a fire station, a school and a Neighbourhood Safer Place: is each one where it is, and does Directions take you to its road?
84. **Buildings on the other maps (D80):** on Drop a pin (Your station in Settings), does a tapped building bring the pin onto it? On directions, grid references, Place it and a past deployment, are the buildings drawn, and not in the way?
85. **Done.** **Street names (D79):** one step out from where street names used to show, are the names there and readable at arm's length?
86. **The address list (D80):** type the first letters of a street near you. Do the streets still come first, with any child care or church after them? Type "church" with a town: do its churches come first?
87. **Planned works (D81):** at night, open a job near a freeway or main road with works on (VicTraffic shows them). Is the works barrier mark on the map, and in Roads saying planned works with its hours? Is the card's Roads row free of a warning for it? On the way past it, is there one quiet line, nothing spoken? Next morning, after the hours, is it gone?
88. **The Roads row with nothing near (D81):** on a small phone and at the largest text size, does "None reported to DTP within 15 km, read ... Council closures may be missing" fit, and read clearly?
89. **Larger dams (D84):** open a job near a farm dam or small lake you know that shows as an outline on the map. Is it in Water as an Unverified dam with its mapped area, and is the mark at the side nearest the road, not in the middle of the water? Does Directions take you to that side? With an older district pack, does Water still show dams with no area?
90. **Level crossings (D84):** drive a route over a level crossing you know. Does "Level crossing in 400 m" show quietly on the way, without being spoken or offering Go around?
91. **The hydrant count:** open a job in town. Does the Water row say "N mapped hydrants within 500 m", and does the number look right against the map?
92. **The wind change window (D88):** on a day with a change forecast, does the card say "Wind change between 17:00 and 18:00", and do the wind box and dot say "SW 30, 17:00 to 18:00"? Does it fit at the largest text size?
93. **The way in as one list (data points plan, step 3):** with directions to a job down a no through road that crosses a railway, open the Job page's On the way row: does it start with One road in, then the level crossing as a plain line and any ford or limit as a red box, in the order you meet them? Is it readable at arm's length?
94. **Near the border (step 4):** open a made-up job near Echuca or Mildura, then one in Geelong. Does only the first say "Near the NSW border" under Fires nearby and Warnings? A job in Bendigo with directions from Echuca should say it too.
95. **Power lines (D93):** on the job map near a terminal station Alex knows (Moorabool, or Geelong's), do the 66 kV and bigger lines show close in as a dashed grey line with "66 kV" along it, and never get taken for a road or track, by day and at night? With directions under one, does the Job page's On the way list say "66 kV power line crosses" as a plain line, or "3 power lines cross the route" for more than one, and is nothing spoken? With Satellite on, can the dashed line and its voltage still be seen over the photo?
96. **Plainer Job page (N28 step 1, D95):** with directions running past a closure and under power lines, does the Job page open with the closure and its road as the biggest line, and how far down is water? Tap On the way: is everything there, with the power lines as one count that opens? With a fire near the road, does the voice say "Grass fire in 2 kilometres, 450 metres off the road", and is that clear in the truck? With no signal, does it say the hotspots and warnings couldn't load, not that there are none?
97. **Satellite (N26, D89):** works in District 7. Turn it on in the stack. On the job map, directions, Map, a deployment and placing a point: is the same photo on all of them, and never a blank patch when you zoom and drag quickly? At night in the cab, is it too bright, and can you still pick out the side roads? In full sun, do hydrants, unverified water and the route stand out? In flight mode, does the blurred photo stay, with "No close-up photo here without signal", and does the sharp one return with signal without closing the map? Do directions start as quickly as with it off? With power lines about, can you pick them out over the photo? Near Ballarat, with its pack on the phone, does it say "No satellite photo here yet" until its photo is published?
98. **Icons (N28 step 2, D95):** before reading the words, can two or three members say what each icon on the Job page and in the menu is? Do they read in sun, by day and by night? Is water on the first screen without scrolling? Put a fire front and a fire flank on a deployment close together so their words drop off: can you tell which is which at arm's length?
99. **Messages that fold (N28 step 3, D95), as a passenger:** go past a closure, a low bridge or a CFA fire. Is 10 seconds long enough to read the message, and does it come back in time at 1 km? Can you tell the folder's icons apart at arm's length, in sun and at night, and hit it with gloves on? With Satellite on, does Show me have the photo, with the closed length and the way round easy to see over it? Does Show me load quickly, is the way round right, does it go back to the drive before the turn, and does the voice carry on? Dismiss one: is it quiet for the rest of the drive? On a deployment inside a warning area, dismiss it, close Sizeup and open it again: does it stay away?
100. **The changed notice (N29 step 1):** update a phone that already agreed to the notice. Does the notice show once, say location is for directions, nearest places and showing you on the map, and not show again? The location question's own sentence in `app.json` shows on iPhone builds only; Android asks in its own words.
101. **The last of the plainer screens (N28 step 4, D95):**
    - Setup, on a phone that has never had Sizeup: does it take under a minute, is it clear that each step can be left, and is the download size there before you tap? In a browser tab, does it say how to add Sizeup to the Home Screen first?
    - Back: is it top left on every page, and does the phone's own Back do the same thing, setup included?
    - Job map: before Go and after Stop, are the address, the time and Directions easy to read in the bar? On the smallest phone, how much of the map is left while messages show?
    - Move the pin, with gloves on: move it, then open it again. Does it say how far it was moved, and does Put it back put it exactly where it came in? Does the map fill the screen? (In the test browser its top strip was blank, a drawing fault there; look for the same in Chrome and Safari.)
    - Settings: tap the chosen truck again to clear it. Is that easy to find? Does Check it lead to the weight and height?
    - What the icons mean: open it from the map's layers in the truck. Does it have every icon you can see on the map, and does Back return you to the same map?
102. **Error messages (N29 step 2):** in flight mode, try to download a district, open a Google Maps short link and open a job never opened before. Does each message say what failed and what to do, with no code? Start a download and turn off the signal part way: does it say to check the signal and the space on the phone? Does "Contours and tracks" fit on its button in the stack?
103. **Speed, stored maps (speed plan, step 2):** in flight mode, with District 7 on the phone, open a made-up job with directions. Is there a plain dark area for a moment, then the directions map, with no job map flashing up first? With location slow to come (indoors), does the job map come within a second and stay until directions are ready? Open Menu, Map before the position comes: when it comes, does the map move to you without going blank? Drag it first, and does it stay where you put it? With Contours and tracks on, are they there on the first job after an install?
104. **The short privacy page (N29 step 3, D97):** open Sources and about, then Privacy. Do the bold words at the start of each point read well, and does the page read clearly in day and night? Do the email and OAIC links open?
105. **Your own marks, and notes (N30, D98):** start a made-up deployment.
    - Tap Mark, then Other. Does the keyboard leave the box, Cancel and Save or Next in sight? Try a name from the list and one you type.
    - Add a note to a mark straight after making it, then tap the mark. Is the dot on its tag easy to see in the truck?
    - Drop a second Meeting point. Does it say it replaces the first, and does Undo bring the first back?
    - Open Notes from the strip. Add one, edit it, delete it and undo. Close Sizeup and open it again: is everything still there?
    - Leave marks for 20 minutes and for an hour (a fire mark 4 and 10). Can you tell the three looks apart in sunlight and at night?
    - Finish. Are the names and notes in Past deployments, on the map and in the timeline?
106. **Speed, maps not stored (speed plan, step 3):** in the browser, in a private window on mobile data, with nothing downloaded, open a made-up point in District 7. Does a rough map come within a few seconds, saying "Rough map only. The street map is still downloading.", and do the streets then come up on the same map without it going blank or jumping? Do the nearest hydrant and directions come before the streets? Open a job in a district not on the phone, such as Bendigo: is it the rough map at once, with the offer to download the district, and never District 7's streets? On an Android phone just installed, is there a moment of rough map before the first job's streets?
107. **Street map over the internet (speed plan step 4, D96):** on an Android phone with District 2 not downloaded and mobile data on, open a made-up job in Bendigo. Do the streets come within a few seconds, with "Street map needs signal here. Not saved." and the line that water, limits and directions need District 2? Turn on flight mode and pan: does the rough state map stay under it, with no blank map? With District 2 downloaded, is the notice gone, and does the phone make no request for the map (Settings, Network usage, or a router log)? In the browser, in a private window on mobile data, is a District 7 job's street map up within a few seconds, before the whole of it has saved?
108. **One name for one thing (N29 step 4):** on a small phone with large text, does "Place the pin" fit on its button when only the suburb is found? On the Job page, open Roads and On the way: do "One road in", "Route avoids:" and the lines under them read clearly at a glance? Tap a dam and a satellite hotspot on the map: does each strip fit?
109. **Taps while a map opens:** close Sizeup fully, open it, then Menu, Map, and tap the map straight away and keep tapping. Is the first spot it shows where you tapped, and near you? Do the same on a deployment, holding the map as soon as it opens: is the mark where you held? Once the map is still, does every tap work the first time?
110. **Driving time (D100):** on a few real drives, note the time Sizeup gives as you leave and how long it took, for short trips in town and longer ones on open road. Is it still short, or now long? By about how much?
111. **Smooth maps (speed plan step 6):** on an Android phone with a made-up job open and the wind over 20 km/h, drag the job map round in circles for a few seconds, then pinch and turn it. Does it keep up with the finger, and do the numbered hydrants and the route stay put on the streets? Do the same on Menu, Map with a few marks: do the marks' tags stay readable and not overlap once it stops? Does the north arrow turn with the map and bring it back north? Leave the job map still for a minute with the wind on: does the phone stay cool, and do the streaks look smooth?
112. **Addresses on a first visit:** replaced by 130 (D119).
113. **The other pages (speed plan step 8):** in the browser, in a private window on mobile data, open app.sizeup.au: does the first screen come up sooner than before, and do its headings change font a moment later without the page jumping? On a phone with three or four districts downloaded, close Sizeup fully, open it and type an address: do the rows come within about a second? Open a job with signal, then turn on flight mode, close Sizeup and open the same job: do the incidents and hotspots show at once, saying when they were loaded? On the Job page, does Roads fill in before the limit marks show on the map?
114. **The border:** open a map link to Albury (`geo:-36.08,146.916`). Does it say "Outside Victoria. Check it.", and do directions wait for you? Then a made-up job in Echuca or Wodonga: do the closed Fires nearby, Warnings and Roads rows say what may be missing over the border, and is the Roads row still quick to read?
115. **The review's fixes (stage 2):** with mobile data on, five checks.
    - Open a made-up job and leave it on the screen for 10 minutes. On the Job page, does Roads say it loaded within the last 5 or 6 minutes?
    - With only Districts 6 and 7 on the phone, start directions from Colac to a made-up job in Geelong. Does On the way have limits from both?
    - Delete District 6 and do it again. Does it say "Limits not checked in District 6", and can you read that while driving?
    - Download District 6 with the job still open. Does that notice go?
    - Open Map, then open a map link from another app. Does the job come up?
116. **The review's fixes (stage 3):** five checks.
    - With a wind change forecast in the next hour, open a job. Does the change ever say it starts before now?
    - Open a job in a district that isn't on the phone and download it from the map, leaving the map still. Do the hydrants come on the map?
    - On a real drive or a made-up one, press Go around it three or four times. Does the way ever go back down a road it went around before?
    - On a deployment, mark a place and dismiss a message straight after. Is the mark there, and does the message stay away?
    - A made-up job on a dead-end road by the Murray, near Echuca. Does Roads say it only knows Victoria's roads?
117. **Every map opens (X24), first on any new Android build:** open a made-up job, then Directions, Move the pin, Menu, Map, a deployment and a past one. Does each map open and stay open? Then close Sizeup fully and do the first again. Turn on Contours before the map has finished loading: do they show (X25)?
118. **The job details line on the notice:** update a phone that already agreed to the notice. Does the notice show once more, with a point headed "Job details", and can all of it be read on a small phone with large text? After "I understand", does it stay away?
119. **Crash reports (B17), on a build made for this check:** it needs a build that closes on purpose, never one that goes out.
    - Close it on purpose with signal, then open it again. Does an email come within a few minutes, with the phone's model and where in the code it stopped?
    - The same in flight mode: nothing until signal is back and Sizeup is opened again.
    - Switch off Crash reports in Settings and close it on purpose again. No email.
    - Update a phone that already agreed to the notice. Does the notice show again, with Crash reports on it?
120. **Map tidy-up (D109, D110):** five checks.
    - Open Map from the menu, then the layers, then What the icons mean, and use the phone's Back. Does it go back to Map? The same from a job, directions and a deployment.
    - On Map, zoom out to all of Victoria. Are CFA's incidents clear, with no road closures, hazards, limits or fords over them? Zoom in on a town: do closures come back first, then limits and fords, at about the right time?
    - In the layers, switch Warnings off and on. Do the areas and triangles go and come back, and does the wind circle say they are off? Do they come back by themselves for the next job?
    - With the wind over 20 km/h, do the streaks drift smoothly again? Does the phone get warm, or the battery drop faster, over 10 minutes with a map open?
    - Turn on Satellite in District 7, on a phone that downloaded District 7 before 30 December 2026. Is the photo there?
121. **From one district to another:** four checks, on a phone with District 15 but without Directions across districts, in District 7.
    - Drop a pin in Inverleigh. Does it say you need directions for all of Victoria, and does the button open Offline maps? Download them there: do directions come by themselves once they finish?
    - Then Go: are there streets under the truck in District 7, and does the map change to District 15's streets past the border without a jolt or a black patch?
    - Move the pin from Geelong to Inverleigh and on to Dereel, zooming in and out. Is there never black, and do the streets and names come in once the map stops?
    - Remove a district and Directions across districts, then download the district from a job's map. Do the directions come with it, and does the size on mobile data count them?
122. **Wi-Fi and downloads (D111):** three checks.
    - In the browser version on Wi-Fi, in Offline maps, download a district. In Chrome on Android, does it start without asking? In Firefox or on an iPhone, does it say the browser can't tell, and give the size?
    - The same on mobile data: does it always ask first?
    - On a phone with a district but no directions for all of Victoria, is there a Get directions button at the end of Offline maps, and does it go once they are down?
123. **No cream flash:** in the night look, start directions, tap Stop, tap Move the pin and Cancel, and open the map from the menu. Does the map ever flash cream? Then the same with Look set to Day, on a phone set to dark: does it ever flash dark?
124. **Tapping a spot (D112):** five checks.
    - On the map from the menu, on a job map and on a deployment, tap an empty spot. Is the ring right where you tapped, and does the panel give Directions each time?
    - On a job map, does Directions to the spot keep the job, and does Stop bring you back to it?
    - On a deployment, does Mark here save the mark on the ring? Does a long press still go straight to marking?
    - Tap a hydrant, an incident, a hotspot and a warning's triangle on each map. Does each open its own panel, and never the spot's?
    - In a moving truck, as a passenger, drag, pinch and double tap a job map. Does the spot panel stay shut?
125. **Starting from a rough position (D113):** four checks, away from your station.
    - Indoors, on a deployment, tap a spot and Directions. Do directions start from about where you are within a few seconds, and never from the station?
    - Does it say how good the position is, and stay silent? Walk outside: does the message go, and do the turns start being spoken?
    - Standing still indoors for two minutes, does the route stay steady, not jump about?
    - With good GPS, do directions start as fast as before?
126. **Roundabouts, alerts and arrival (D114, D115):** six checks, the first two with the new directions file for all of Victoria on the phone (Offline maps, Update).
    - Drive through three small roundabouts in Geelong, straight on, left and right. Does it say the right exit each time, does the arrow point the way you leave, and does the line go round on the left?
    - Drive north on Mckillop Street, across Garden Street and Swanston Street. Does it never say roundabout?
    - Does an alert's X close it with one tap in a moving truck, and a swipe to each side? Does a drag of the map beside it still move the map?
    - Does the ring run down smoothly, with the map as smooth as before while it does?
    - Tap the wind dot, then anywhere on the map, then the menu. Does the card go each time, with no spot dropped?
    - Is "Arrive about" within a minute or two of when you got there?
127. **Contours and layers after the map changes (X25):** two checks, with contours on.
    - Open a job in a district you haven't downloaded, with signal, and leave the map open while its map downloads. When the sharper map comes in, are the contours still there?
    - Drive from one downloaded district into another. Do the contours stay, and is the route still drawn under closures and warnings, not over them?
128. **A phone on its side (R7):** in a browser tab, not the home screen version. Open a job and turn the phone. Is the map beside the job, with nothing covering anything else? Turn it back: is the job still open?
129. **Keyboard and menu:** on the address screen, with the keyboard up, tap Menu. Does the keyboard go? Then tap New job. Does it come back, ready to type?
130. **No maps on the phone (D119):** a fresh install, then an update over the last build.
    - Fresh: choose your station, then Not now for the maps. Does the address screen say there are no offline maps, and does its button open them?
    - With none downloaded, share an address to Sizeup. Does it say why it can't be found? Download the district from the job's menu: is the address then found by itself?
    - With none downloaded, open Map and its layers. Can you reach every button?
    - Choose Around my area in setup. Is it your district and the ones beside it, and is your area set once the maps arrive?
    - In Offline maps, are the numbers on the map of districts easy to read, 13, 14 and 27 included?
    - Update a phone that never downloaded District 7. It has no maps until you download it: is that clear?
131. **Sources and about (D121):** open it from the menu, with a job open and without. Is it quick to find what you want? Open each row and come back with the phone's Back: does it return to Sources and about each time? With a job open, does Sources and licences say what this job uses? Do Help, Report a problem and What's new open the website?
132. **One-way arrows and route numbers:** zoom in on a one-way street, by night and by day. Can you see which way it goes? Zoom out: do main roads show their numbers, such as A10?
133. **A job from another app:** with Sizeup closed, then with it open behind another app, open a job from a shared map link. Does Finding the way turn into directions within seconds each time? Indoors with no GPS, does it say No GPS yet after about 15 seconds?
134. **Widgets:** put all six on the home screen. Open a job with directions, then go to the home screen: do Active job and Nearest water show it, with the time? Swipe Sizeup out of the recent apps: do both clear, straight away or within about half an hour? Leave the phone for an hour: does Nearby say Not updated since, and does Local conditions still show the time it loaded? Is any text cut off?

## Emulator check

Before a new Android build goes to anyone, open the same commit on an emulator (X29, D118, `docs/crash-alerts.md` (not in the public copy), layer 1). GitHub runs it in the public repository, on each refresh that changes the app, and by hand (`.github/workflows/emulator.yml`, D122). It walks first launch, a made-up job with its map and directions, the Job page and the deployment map, and fails if Sizeup closes or a screen never comes.

```sh
gh api -X POST repos/iwanosyp/sizeup/actions/workflows/emulator.yml/dispatches -f ref=main
```

**It first passed on 1 Jan 2027, on 0.13.2:** first launch, setup, the District 7 download, a job from another app with directions, the Job page and the deployment map. On the way it found that a job from another app could stay on Finding the way for good (fixed in 0.13.2). It needs an Android with Google's services, which the phone's position comes through. A failure now is worth looking into before a build goes out.

A phone gets the `arm64` build, so a fault in that machine code alone can still get past. It says nothing about GPS, speech or speed, and does not replace the phone test.

## Phone test (tablet)

On the truck's own tablet, in its dock, and on an iPad in Safari. As a passenger, never the driver.

1. **Which way up:** open Sizeup with the tablet sideways. Does it open sideways? Turn it with directions going: they should carry on, on the same map, with no turn said twice. Then the same on a phone, which should stay upright.
2. **From the seat:** can you read the distance, the road, the hydrants and the time left without leaning in? Which are too small?
3. **The panel on the left:** can both front seats reach Stop, Menu and Mark?
4. **The keyboard, sideways:** type `12 high st`. How many addresses show above the keyboard? Is Clear in reach?
5. **Something on the way:** a job past the low bridge at Brougham St, Geelong. The warning and Go around it should be in the panel and cover none of the map.
6. **A deployment:** hold the map, pick a mark with gloves on, then tap it in the list. The held spot should be ringed, and the map should move to the mark. Is the distance right?
7. **Beside another app:** split the screen. It should change to the phone's layout and back, with the job still open.
8. **No GPS:** a Wi-Fi only tablet may have none. It should say so, and never show the truck in the wrong place.

## Phone test (water, gates and low bridges)

Download District 7 first, in Offline maps.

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
