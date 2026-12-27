# Pages, wind and map (N13)

Changed since by D33 (N19): Drive is now Map, and the switch at the top is a strip at the bottom of every page of a job.

Status: all five steps built, 25 Dec 2026, on the branch; not on `main` or a phone. Alex chose from the mock-up (`docs/mockups/n13.html`): layout A, wind look W2, map shade M2, topo removed, and Google Maps and Waze removed (D21).

## Why

Alex tested the 25 Dec build:

- More is all over the place. It needs organising into pages, with the sources on their own page, out of the way.
- A switch between the map and directions, and the job: a close map of the job, the conditions card and the hydrants in more detail.
- A page for warnings, and a map of live incidents from the feed.
- The wind arrows need a better look, and a way to turn them off. They jump forward and reset, which looks janky, and they should load further ahead.
- A switch between an overhead view and the tilted view of now.
- Two-finger turning of the map, as on any map app.
- No Google Maps button, on the job screen or under More. No Waze either.
- Topo didn't give a good view. The map is too dark.

## Who, where and how long

The same as `docs/directions-first.md`: a crew member in a moving truck, a second or two at a time. Directions stay one tap away. Anything that isn't needed on the way moves off the two job pages into the menu.

## What goes

| Part | Now | Then |
| --- | --- | --- |
| Google Maps and Waze buttons | Job map, directions, More | Gone (see the one fallback below) |
| Settings, Go: "Straight to Google Maps", "Straight to Waze" | Settings | Gone. A job with exact coordinates goes straight to directions in Sizeup, as Directions in Sizeup does now |
| "Send the address to Google Maps instead" | More | Gone |
| Topo switch and the topo layers | More | Gone. In the backlog as B9 |
| More | One long page | Split into the Job page and the menu's pages |
| Where this comes from | Bottom of More | Its own page, Sources and about |
| Wind chevrons | Job map, directions | Streaks (W2) |

**The one fallback.** When Sizeup can't give directions itself, the crew still needs a way to go. That is: an address that isn't in the data on this phone, a Google short link Sizeup can't read without signal, and a job with no route found. Only then is there a plain **Open in Google Maps** link, under the reason, never as a main button. Without it a member would be slower to directions than they are now, which breaks a principle in `CLAUDE.md` (not in the public copy). Alex can still say to drop it.

## The pages

```
Address screen
   │ a job
   ▼
┌───────────────┐   switch   ┌───────────────┐
│ Drive         │ ◀────────▶ │ Job           │
│ job map, then │            │ close map,    │
│ directions    │            │ conditions,   │
└───────────────┘            │ hydrants      │
        │ ☰                  └───────────────┘
        ▼                            │ ☰
  Menu ◀─────────────────────────────┘
   ├ Incidents map
   ├ Warnings
   ├ This job
   ├ Settings
   ├ Sources and about
   └ How did it go? (test build only)
```

### The switch

Two halves, **Drive** and **Job**, 44 high, under the address on the job map and on the Job page. On the directions screen the turn takes the top, so the switch goes in the bottom row in place of Google Maps and More: **Job** and **☰**. The page shown is kept while the job is open. A new job starts on Drive.

### Drive

The job map before directions and the directions screen once they run, as now, less the Google Maps button. The Directions button takes the whole width.

### Job

Top to bottom:

1. The address and the switch.
2. A close map of the job, 220 high, zoomed so the nearest three hydrants fit, or to zoom 17 if they are closer. It can be panned, zoomed and turned. Unverified water shows on it when switched on. Tapping a hydrant gives its strip, with **Directions to this hydrant**.
3. **Conditions.** Big: "From NW 35 km/h". Then "Gusts 52 · 31°C · humidity 22%". Then the wind change, solid, if there is one. Then the next six hours as now. Then one line on satellite hotspots within 5 km, as under More now. The source and time at the right of the heading.
4. **Hydrants.** The nearest three by road, each with its number, distance and time by road, compass direction, and "Checked Aug 2026 · water corporation" or "Not checked since 2019". Tap one for directions to it. Then the switch **Unverified water** and its line.
5. **On the way**, while directions run: what the directions warn of on the route still ahead, as under More now.
6. **Roads near the job**, as now.

The Job page scrolls. The map stays at the top.

### The menu

A list, rows 60 high, each with a line under it:

| Row | Line under it | Opens |
| --- | --- | --- |
| Incidents map | Live CFA incidents near the job | The incidents map |
| Warnings | Near the job | Warnings |
| This job | Move the point, finish job | This job |
| Settings | Truck, wind arrows, look | Settings |
| Sources and about | Where each thing comes from | Sources and about |
| How did it go? | Test group | The questions, as now (test build only) |

**Close** at the top right goes back to the page it came from.

### Incidents map

A map of every incident in the CFA feed that isn't Safe or a false alarm, opening on the job at a view about 20 km across. It can be panned, zoomed out to the whole state, and turned. The rest of Victoria is drawn from a small map carried in the app (`packs/state.py`, zoom 0 to 9), so away from the downloaded district it is roads and towns only.

- A fire is an orange square (#E8742C), anything else a grey one (#9AA0A6), both with a black edge, 16 across. The job's pin shows.
- Under the map, the incidents in view, nearest the job first: "**Grass fire**, going · small", then "Bellarine Hwy, 4.2 km NW · updated 05:02". Tap one to centre the map on it.
- At the top: "CFA feed · read 2 min ago".
- It reads the feed when the page opens and every 2 minutes while it is open. Nothing about the job is sent (D19).
- Under CFA's CC BY 4.0 licence (D34).

States: not read yet, "Reading the CFA feed..."; no signal, "Can't read the CFA feed. No signal?" with the last read and its time, if any; a read over 30 minutes old, the time in magenta; none, "No incidents in the CFA feed in this view."

### Warnings

Emergency Warning, Watch and Act and Advice come from the VicEmergency feed, which waits on terms for the VicEmergency feed. Until then the page says:

> Warnings come from VicEmergency. Sizeup can't show them yet. Check VicEmergency.

with **Open VicEmergency**. When its terms allow it, this page lists warnings near the job, with VicEmergency's own words, level, time and distance, and nothing else. That is a later step with its own spec.

### This job

**Move the point**, **Put the point back** when moved, the point's coordinates, how it was found and when, and **Finish job**. As in More now, less the map buttons.

### Settings

As now, less Go and Topo, plus **Wind arrows** (below). The sources leave Settings for Sources and about.

### Sources and about

Every source with its date and licence, as Where this comes from and Settings' sources are now, merged into one list. Then the unofficial wording in full, what leaves the phone, and the version. Reached from the menu, and from Settings by a link.

### Back

Android's Back closes a menu page, then the menu, then swaps Job to Drive, then asks "Finish this job?" as now.

## Wind (W2)

- **Streaks.** Thin lines, 2.5 wide and 26 long, with a fading tail, white by night and black by day. About one for every 1,500 square points, more than the chevrons, since each is lighter.
- **One way, never reset.** Each streak lives about 2.6 seconds on its own clock: it fades in, drifts with the wind and fades out, then starts again somewhere else. The clocks are spread, so there is never a moment when they all jump. The map's own fade between values (its paint transition) is turned off for them, which is what made the old reset slide back.
- **Further ahead.** They cover twice the screen around the view, so none pop in as the map moves or turns. On the tilted directions map they cover further up the screen.
- **Moving them.** The streaks are moved by updating their positions, about 12 times a second, not by sliding the whole layer, so there is no step to snap back from. If that is too heavy on a mid-range phone, it drops to 8 a second.
- Speed steps, the wind box, the light-wind, old-forecast, no-forecast and reduce-motion states all stay as in `docs/directions-first.md`.

**Turning them off.** A switch in the wind box: tapping the box toggles "Arrows on" and "Arrows off" (the box stays). The same setting is in Settings, **Wind on the map**, "Wind arrows", on to start with, kept on the phone. Under it: "The wind box always shows. The arrows show the forecast for the area, not the wind at the fire." Tapping the box today opens More; that moves to the conditions on the Job page.

## A lighter night map (M2)

The night style in `app/tools/map-styles.mjs`, lifted:

| Part | Now | M2 |
| --- | --- | --- |
| Land | near black | #2E3134 |
| Buildings | | #383B3F |
| Minor roads | #4A4A4A to #5A5A5A | #6D7177 (built as #777B81 to #7F848A, see step 3) |
| Major roads | #737373 | #A7ABB1 |
| Highways | #858585 | #BFC3C8 |
| Road edges | #121212 | #1F2123 |
| Labels | #C4C4C4 to #E6E6E6 | #EEEEEE |
| Water | | #1D4A5E (built as #2F6F8C) |

The day style stays. White streaks, the turquoise hydrants and the azure route are checked for contrast against the new land (3:1 at least). Packs don't change: the style is in the app.

## Overhead or ahead, and turning

- **On the directions map**, a round button at the top right says what tapping it gives: **Overhead** while ahead, **Ahead** while overhead.
  - **Ahead**: tilted 50°, turning with the truck, the truck low on the screen. As now.
  - **Overhead**: flat, north up, following the truck, with the arrow turning on the map.
  - The choice is kept on the phone for the next job.
- **Two fingers turn** the job map, the Job page's map, the incidents map and the directions map. Tilting by hand stays off.
- Once a map is turned, a **compass** button shows at the top right (under Overhead on directions). It points north; tapping it puts north back up. On the directions map in Ahead, turning by hand stops following, and **Back to you** puts both back, as panning does now.
- The wind streaks and the hotspots turn with the map, as the arrows do now.

## What leaves the phone

Nothing new. The incidents map reads the CFA feed at a new time (while that page is open, not only during directions), with the same request and nothing about the job. The About wording changes to say so. Google Maps is only reached through the fallback link, when tapped.

## Building it

One step at a time on the branch, each with tests, the check, and a look in the browser stand-in.

1. **Plain changes.** Google Maps and Waze out, with the fallback link. Go and Topo out of Settings (an old setting is read back as Directions in Sizeup and no topo). Two-finger turning and the compass. Overhead or ahead.
2. **Wind.** Streaks, moving one way without a reset, covering further, the switch in the wind box and Settings.
3. **Lighter map.** The M2 night style, and the contrast checks.
4. **Pages.** The switch, the Job page, the menu, This job, Sources and about, Back. More goes.
5. **Incidents map and Warnings.** The map and list from the CFA feed, and the Warnings page that waits on terms for the VicEmergency feed.

## Decided while building step 1

- The fallback link sits under the buttons, smaller than a button. Without location allowed there is no link: Google Maps would need the location too.
- Settings has **The directions map**, Ahead or Overhead, beside You on the map. The button on the directions map sets the same thing.
- Back to the job on the job map also puts north back up.
- Labels for hydrants, and which hydrants are in view, now work on a turned map, not only one with north up.
- The packs still carry the topo files, unused, so no pack rebuild is needed for this. They go when B9 is settled.
- Older settings with Go or Topo in them are read back without them.

## Decided while building step 2

- The streaks sit on a grid lined up with the wind and tied to the job, about one every 39 by 39 points. Each has its own clock: it lives 2.6 seconds and starts its next life at a new spot in its square. No more than 700 show at once; on a big tilted map they spread out past that.
- They cover the same reach as the arrows did: half the screen's diagonal plus 120 points on the job map, more on the tilted directions map. The grid reaches back up-wind as far as a streak drifts, so none appear out of nothing at the edge.
- The streak's length on the screen stays the same when zooming, where the old arrows' gap grew.
- The wind box is a switch. With the arrows off it adds "Arrows off". Tapping it no longer opens More; More is still one tap away by its own button.

## Decided while building step 3

- Measured against the land (#2E3134), the spec's colours left minor roads at 2.9 to 1 and water at 1.4 to 1, too close to the land to pick out. Minor roads went to #7F848A and service roads to #777B81 (3.1 to 1 at least), and water to #2F6F8C, a clearer blue.
- The azure route on its own is 2.1 to 1 on the new land; it has always had a white edge, which is 13 to 1, so it still stands out.
- The hotspot squares' black edge doesn't show on grey, so at night the edge is white. By day it stays black.
- Parks and bush are a dark green-grey, other land uses a shade off the land, so they stay quiet.
- `app/test/mapStyle.test.ts` measures all of this from the style file, so a later colour change can't quietly break it.

## Decided while building step 4

- The Job page and the menu go over the Drive page rather than in place of it, so directions keep going, and speaking, under them. Drive brings back the same map, as it was.
- The menu button is three bars drawn on the screen, not a character, so every phone shows it. It is at the top right of both pages, where More was, and in the directions' bottom row beside **Job**.
- The close map numbers the nearest three hydrants with a round badge, not a label with the distance: labels didn't fit 220 points high. The list under it has each one's distance, time and checked date, and tapping a badge gives the strip as on the job map. There are no wind streaks or hotspots on it: the conditions and hotspot lines under it say them.
- A warning box on the job map now opens the Job page, where On the way and Roads near the job are.
- In a job, Settings can't change your area, since that closes the job; it says "Change it once this job is finished."
- Sources and about from Settings goes back to Settings; from the menu, to the menu.
- The Incidents map and Warnings rows come in step 5, with their pages.
- The conditions, hydrants and roads are as they were under More, word for word, so none of them changed in this step.

## Decided while building step 5

- The feed is now read for every incident, not only fires and washaways, since the map shows them all. On the way, only fires and washaways are flagged, as before: a medical call or a rescue is no reason to slow down.
- Each row says CFA's road and locality, from the feed's own fields, then the distance and direction from the job and CFA's time: "Bellarine Hwy, Drysdale, 2.0 km SW · updated 07:29". Anything other than a fire is named from CFA's type: "Assist other agency", or "Other incident".
- An old read (over 30 minutes) is in a warning box, not magenta text: the style guide keeps magenta off text.
- The list shows the 30 nearest in view; past that it says how many more and to zoom in. The map shows all of them.
- With no point for the job yet, the menu has no Incidents map row: there is nowhere for it to open on.
- The feed is read while the map is open, as well as while directions run; What leaves this phone says so.
- It reads CFA's feed in testing only, as D19 says. The page says so under the list.

## Checks

- Screen tests: no Google Maps or Waze button anywhere but the three fallbacks; the switch keeps its page; Back in the order above; the wind switch hides the layer and is kept; the compass shows only once turned; Overhead and Ahead swap and are kept; the incidents list order and states; Warnings says it can't show them yet.
- Logic tests: streak positions and fade over time, never all at once; coverage past the edge; incidents near the job sorted and filtered.
- Contrast measured for the M2 colours.
- Only a phone can show: how smooth the streaks are, whether M2 holds up in full sun and at night, and whether two-finger turning fights with pinch zoom. New phone tests 18 to 20 in `app/README.md`.

## Not in this

- Warnings themselves, until the VicEmergency feed's terms are known.
- Fire areas (polygons), until the VicEmergency feed's terms are known.
- Topo in any form (B9: contours or a satellite layer, with a source and its licence checked first).
- Tilting by hand.
