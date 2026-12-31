# N17: strike team marks, the plan

Status: planned 25 Dec 2026. All five steps built 26 and 27 Dec 2026: 1 (saving), 2 (the deployment map), 3 (marks), 4 (empty water) and 5 (grid references). Water is marked from the deployment map; a job's water list shows the count left out but has no Empty button. Steps 1 to 4 can go to Alex's phone before step 5. Find a place is the address screen, titled Find a place, with grid references read only while a deployment is open; outside one, six digits are searched as an address as before. Idea and reasons: `docs/strike-team.md`. Mock-up: `docs/mockups/strike-team.html`. Decisions: D25 to D30.

## Goal

A tanker crew on a deployment can mark what they see and are told on one map, mark water as empty, and find a place they are given, with no signal and through a restart.

## In and out

| In (N17) | Out, for later (B10) |
| --- | --- |
| Start and end a deployment | Fill: the water list with your own fill points first |
| Marks: working, staging, fill point, gate, hazard, fire front, fire flank, strike team | Last spot: directions back to where you were |
| Water marked Empty or Can't use | "Filled here" on water |
| Find a place: address, coordinates or grid reference, then directions or a mark | Sharing marks (B11), lines, trails, live positions, safety zones |

## Before it starts

- The N10 to N16 phone run, with its fixes done (D28). N17 sits on the same map.
- For a real deployment, the map for that district has to be on the phone. Until packs are hosted, that means loading it by hand.

No new dependency, data source or outside host is needed.

## How it behaves

**One deployment at a time.** Start it from the address screen's Menu. While one is open, Sizeup opens on its map. Finish deployment is last in the menu, which is three bars on the strip along the bottom as on a job (D46), asks first, then moves it to Past deployments on the phone (N24, D51, `docs/deployment-history.md`). One with nothing marked isn't kept.

**A job opens on top.** A page, a link or directions to a place opens as a normal job. Finish job goes back to the deployment. The deployment is never closed or changed by a job. Page data still isn't saved (G5, D27).

**Topo (D36).** Always on, on the deployment map, with no switch. A job opened on top follows the member's own Topo switch.

**Location.** Used while a deployment or a job is open and Sizeup is on the screen, and once on the address screen as now (D29), never in the background or logged. It is never sent, except the rounded area for the forecast below. What is saved is where a mark is, only when the crew makes one.

**Closures, hazards, limits and fords (D47).** Drawn as on a job, with the closed length along its road, a count near the truck with Show, and the same two switches in the layers button. They are DTP's and Vicmap's, never the crew's own marks, so they keep their own signs and always say their source. When closures are over 3 hours old, or there is no road data for the place, the map says they are not loaded.

**Wind, incidents and hotspots (D30).** All three show on the deployment map, as on a job's. For the forecast, Open-Meteo is sent the area of the Staging mark, or of the truck if there is none, rounded to about 10 km. This is a new way for data to leave the phone, and goes on Sources and about in the same step. CFA's incidents and the hotspots are asked for the whole state, with nothing about the crew. With no signal, each shows what was last read, with its age.

**Mark at the truck** saves in one tap only with a good fix: under 15 seconds old and within 30 m (starting figures, to check on a phone). Otherwise it opens Place it, centred on the last known position, and says why. A mark in the wrong place is worse than one more tap.

**Place it** shows distance and direction from the truck, or leaves them out if there is no fix.

**Working, Staging, Meeting point and Strike team have one current mark.** A new one replaces the old, and Place it says so first. Undo puts the old one back.

**Your own marks and notes (N30, D98).** Other asks what it is: a name used before on this deployment, a common one, or up to 20 letters. Any mark can have a note of up to 120 letters, and its tag then has a dot. The Notes page keeps general notes of up to 300 letters, newest first. The crew types all of them; nothing from a page is ever put in one.

**Age.** A mark is lilac while recent, paler from a third of the way to old, then an outline: fire marks at 10 minutes, others at an hour (D99). Ages are worked out from the phone's clock when shown. If the clock has gone backwards, only the time shows, never a made-up age.

**Crowding.** When tags would overlap, the newest keeps its words and the others show their icon only. One right behind another's tag goes in that tag as an icon (three, then "+2"); tapping the tag lists each under "Also here". Every mark can be opened for its full words, Move and Remove. None is ever hidden, by another mark or by the water on the map.

**Water.** Empty and Can't use are kept against the water point's Vicmap ID. The point is crossed out on every map, and left out of the nearest lists on any job opened during the deployment, which say "2 you marked empty, not listed". Marks end with the deployment.

**Left open.** If nothing has been marked for 24 hours, opening the app asks "Still on this deployment?". It never ends by itself.

## Finding a place

One field takes all three, and says how it read what was typed.

| Typed | Read as | Shown as |
| --- | --- | --- |
| An address | As now, from the packs on the phone | A point, or "Estimated" as now |
| Coordinates | As now (`location.ts`) | A point |
| Six digits, `123 456` | Map grid (MGA): three east, three north | A 100 m square |
| Eight digits, `1234 5678` | The same, finer | A 10 m square |
| Full easting and northing, with or without a zone | The same, no guessing | A point |

- **A short grid reference repeats every 100 km**, and Victoria is in two map zones that meet at 144 degrees east. So the same six digits fit several places.
- Sizeup lists the ones in Victoria, nearest to the truck first, each with its distance, direction and nearest locality. With no fix it measures from the Staging mark, then from the member's area. With none of those, it lists them with no order implied and says so.
- **It never picks one by itself, and never starts directions from a grid reference.** The crew taps one, sees the square on the map, then chooses Directions or Mark.
- Directions go to the middle of the square, and say "within 100 m".
- The conversion is written in the app and tested against figures worked out separately. MGA94 and MGA2020 differ by under 2 m, which is far less than the square.

## What is saved

One file on the phone, `deployment.json`: a version number, when it started, the marks (kind, point, time, at the truck or placed) and the water notes (Vicmap ID, point, state, time). Since N24 step 1 it also keeps each mark and note as it was before it was moved, replaced or removed, with when and why. Undo leaves none. Since N30 it also keeps the name and note on a mark, and the general notes (text and time). A note taken off, or a general note deleted, leaves no copy in the file's history. Older files still open. Nothing else.

- Written after every change, to a second file that then replaces the first, so a flat battery mid-write can't leave half a file. The one before is kept.
- **If the file can't be read, Sizeup says so and uses the one before.** It never quietly starts again, as settings do now.
- If a save fails, the mark is not shown as saved: "Not saved. Is the phone full?"

## Steps

Each leaves the app working. The riskiest comes first.

| Step | What | Done when |
| --- | --- | --- |
| 1 | **Saving.** `deployment.ts` (marks, ages, replace, undo; pure) and `deploymentStore.ts` (the file) | Tests: every change survives a reload; a half-written or broken file falls back to the one before; a failed write is reported; ending deletes both files |
| 2 | **The deployment map.** Start, end, opens on it after a restart, a job on top and back, with topo, wind, incidents and hotspots. New wording for location and the forecast in the disclaimer (so it is agreed again), the permission text and Sources and about | Tests: restart opens the deployment; a page opens a job and finishing returns; ending asks first; with nothing open, location is read only as D29 allows. Open-Meteo is only ever sent the rounded area. The three wordings match what the app does |
| 3 | **Marks.** The Mark screen, at the truck, Place it, tags with ages, tap to move or remove, undo | Tests: a poor or old fix never saves by itself; outlines at 10 minutes and an hour; crowded tags keep every mark visible |
| 4 | **Empty water.** Empty and Can't use from any water point, crossed out on every map, left out of the lists with a count | Tests: hydrants, tanks and dams; the count is right; it lasts through a restart and a pack update; gone after the deployment ends |
| 5 | **Grid references.** Find a place, the square on the map, Directions or Mark | Tests: against separately worked out points in both zones and either side of 144 degrees; several matches always listed; none starts directions |

After each step: `node scripts/check.mjs`. Steps 1 to 4 can go to Alex's phone before step 5 is built.

## Exit gate

On Alex's phone, with a test build:

1. Make ten marks, force-stop Sizeup, restart the phone: all ten are there with the right times.
2. Flight mode on, everything still works except the wind, incidents and hotspots.
3. Mark at the truck lands within 30 m of a place Alex knows, five times out of five.
4. A gloved hand makes a mark in the cab, on a rough road, as a passenger.
5. Five grid references for places Alex knows land in the right square. Use public places, never one from a page.
6. Ages and tags read at arm's length, by day and at night.
7. The phone's Google backup holds nothing from Sizeup.
8. An hour with the deployment map open: note the battery used.

Then a training day or a deployment. The question to answer: did the crew mark anything after the first hour?

## Risks

| Risk | What the plan does |
| --- | --- |
| Someone trusts an old fire mark | Always its time and age, outlined at 10 minutes, never joined or filled in |
| A grid reference read as the wrong place, up to 100 km away | Every match listed with distance and direction, the crew picks, nothing starts by itself |
| A mark in the wrong place from poor GPS | No one-tap save without a good fix |
| It gets taken for an official picture | "Your marks" in the wording, a different shape and colour from CFA incidents |
| Nobody has a hand free to mark | Exit gate 4, and the question after a training day |
