# N14: map icons, and a smaller marker on scene

Status: all three steps built, 25 Dec 2026, on the branch; not on `main` or a phone. Chosen by Alex from `docs/mockups/n14.html` (D22).

## Who and when

- **On the incidents map**, at the station or in the truck before leaving: what else is going on nearby, and is it a fire. A few seconds' look.
- **On the job map**, on the way and on scene: is anything burning near the job, and where is the water. A glance between other things.
- **On scene**, the marker for where the phone is sits on top of the pin, the nearest hydrant and its label. It has to get out of the way.

What they need, in order: where each incident is; whether it's a fire; whether it's still going; what kind; then CFA's own words.

## What changes

1. Incidents get icons instead of plain squares (I2), on the incidents map and in its list.
2. Incidents in view also show on the job map and the directions map, with the same icons.
3. The marker is smaller on the job maps (S2).
4. Unverified tanks and dams get their own icons inside the dashed ring.

Nothing else on these maps changes. Hydrants keep their turquoise dots and numbered labels. Satellite hotspots stay magenta squares with no icon: they are estimates, and a flame would read as a confirmed fire.

## 1. Incident icons (I2)

Six icons, all drawn for Sizeup. None is CFA's or VicEmergency's (G3).

| Icon | For CFA types | Colour |
|---|---|---|
| Flame | GRASS, SCRUB, FOREST, OTHER and NON STRUCTURE fires, and any other fire | Orange #E8742C |
| House with a flame | STRUCTURE | Orange |
| Car | CAR, VEHICLE | Orange |
| Cross | MEDICAL, ASSIST OTHER AGENCY | Grey #9AA0A6 |
| Washaway (a split road over water) | Anything Sizeup already reads as a washaway | Grey |
| Dot | Anything else: RESCUE, INCIDENT, OTHER outside fires | Grey |

- A type Sizeup doesn't know falls back to the flame if CFA files it under Fire, else the dot. Never to no icon.
- **Going** (Going, Responding, Not Yet Under Control, or no status): a filled tile in the colour, black glyph, black edge 2 across.
- **Under control or contained**: a black tile with an edge 2.5 across in the colour, glyph in the colour.
- **Size**: a tile is 26 across, or 32 when CFA says LARGE.
- The icons are drawn once, in `app/src/MapIcons.tsx`, with `react-native-svg` (already in the app). The map, the list and the Sources key all use that one file.
- The same icon, at 26, stands beside each row in the list. The row keeps CFA's words, so the icon is never the only place the kind or status is said. Its accessibility label stays as it is.
- Sources and about gets a short key: the six icons with their names, and "Filled while going, an outline once under control or contained."

## 2. Incidents on the job map and the directions map

- Incidents within the map's view show with the same icons, drawn under the pin, hydrants and labels and over the roads. Off-screen ones aren't shown or pointed to.
- Tapping one shows the same strip a hydrant does, with the incidents map's row words: "**Grass fire**, going · small" then "Bellarine Hwy, Drysdale, 2.0 km SW · updated 07:29", and "CFA feed · read 2 min ago".
- On the way, fires near the route are flagged as they are now (D19). The icons don't add any flags or words.
- **The feed is read while a job is open**, every 2 minutes, not only while directions run or the incidents map is open. This is a new reason for data to leave the phone, and Alex said yes (D22). What leaves is the same single request for the whole state. Nothing about the job, the truck or where the phone is is sent. What leaves this phone and Sources say so.
- No signal: the last read stays on the map with its time in the strip. Never read: no icons, and nothing says so on the map (the incidents map does).
- Under CFA's CC BY 4.0 licence (D34).

## 3. The marker on scene (S2)

- On the job map and the Job page's close map: the arrow is 26 across and the dot 16, always.
- On the directions map it stays 52 and 30: there it is the thing to follow.
- Arriving already opens the job map, so on scene it is small without any new rule.
- The white circle and black edge stay, scaled, so it still shows on the grey night map and the day map.
- It's drawn under the pin, the hydrants and their labels, so it never hides them.
- Settings shows the marker at full size, as it does now.

## 4. Unverified tanks and dams

- The dashed ring and the word Unverified under it stay (D8).
- Inside, a tank or two waves (a dam) replaces the question mark. Both are drawn in `MapIcons.tsx`.
- The accessibility label stays "Unverified tank" or "Unverified dam".
- The badge in the Job page's water list changes the same way.

## Contrast, measured

| Pair | Ratio | Need |
|---|---|---|
| Orange tile on the night map #2E3134 | 4.34 | 3 (a shape) |
| Grey tile on the night map | 4.95 | 3 |
| Black glyph on orange | 6.68 | 3 |
| Black glyph on grey | 7.63 | 3 |
| The black edge on the day map | well over 3 | 3 |

Orange on the day map is only 2.62, so a filled tile always keeps its black edge, and an outline tile's black fill carries it.

## Not included

- Icons for hydrants.
- CFA's or VicEmergency's own symbols.
- Fire areas, until the VicEmergency feed's terms are known.
- A key on the map itself.
- Pointers to incidents off the edge of the map.

## Build steps

1. `MapIcons.tsx` with the six incident icons and two water icons, the type-to-icon rule in `incidents.ts` (tested), the incidents map and list, the Sources key.
2. The feed read while a job is open; incidents on the job map and directions map with the tap strip; What leaves this phone.
3. The smaller marker on the job maps, and the water icons.

## Decided while building step 1

- "Not Yet Under Control" is going, though it contains "under control". A test holds it.
- Washaways are grey, as the table says, though on the way they are still flagged like a fire (D19).
- A type Sizeup doesn't know, under CFA's Fire, is a flame; under anything else, the dot. Checked against every type in the feed on 25 Dec 2026.

## Decided while building step 2

- On the job maps the icons are map images, not views, so the map draws them under the hydrant dots, the pin and the labels, as the spec says. They are made from the same shapes as the screens' icons (`iconPaths.ts`) by `app/tools/incident-icons.mjs`, run by hand; a test checks every image a point can ask for is there.
- Only the job map and the Job page's close map can be tapped. The directions map shows the icons but isn't tapped, as with hotspots: on the way, fires are flagged in the strip already.
- The whole feed goes to the map, which draws only what is in view.
- The feed is read while a job has a point. With only a suburb, nothing is read.

## Decided while building step 3

- The marker is a view over the map, so it can't go under the hydrant dots, which the map draws itself. It stays under the pin, the hydrant labels and the numbered badges, which is what covered them before.
- The small dot's white edge is 2 across rather than 4, so its blue still shows at 16.

## Checks

- Logic: every CFA type in the real feed maps to an icon, and an unknown one falls back. Status maps to filled or outline.
- Screens: each icon on the incidents map and in the list; tap strip on the job map; feed read with a job open and not without; marker size per map; unverified icons and labels.
- Phone only: whether 26 is big enough to tell the icons apart at arm's length in a moving truck, in sun and at night; whether the small marker is still easy to find on scene.
