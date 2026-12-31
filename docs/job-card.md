# N16 The job card and one rule for every screen

Changed since by D95 (N28 step 4): This job is gone. Move the pin opens the move map straight away, from the menu or the job map. The job map has one layout, before directions and after Stop: the address, time and Directions in the bar under it, nothing at the top. The coordinates and how the point was found are at the foot of the Job page.

Changed since by D46 (N22): the menu is three bars on the strip, the stack holds only map layers and controls and isn't on the Job page, Finish job is in the menu and Stop directions is beside the time.

Changed since by D33 (N19): the switch is a strip at the bottom, the time and Directions show on the Job page too, its close map is 240 high (was 300) to make room for them, and its bottom left button is the same stack as on the job map.

Spec for N16 (D24). Mock-up: `docs/mockups/n16.html`, and the claude.ai canvas "Sizeup N16 job card mock-up" (pages Job card and Navigation). Made-up job and data throughout.

## Who and when

A member in the cab, on the way or just pulling up. They glance for a few seconds, often one-handed or gloved. Alex's order (25 Dec 2026): water first, then conditions, then what has happened at or near the address before (within 50 m). Alex then moved roads above conditions.

Alex also asked for:
- a way to stop directions and go back to the address screen;
- the Sizeup icon with the app name on the address screen;
- moving between screens to be easier, with buttons in the same places on every screen.

## What changes, in three steps

1. **Navigation** (no new data). The one rule, Stop directions, Finish job in the job map's stack, and the address screen's top and menu.
2. **The job card** (no new data). The Job page becomes a glance list under a map with labelled hydrants.
3. **Here before** (new data, gated). A spike on how CFA places its points, then Sizeup's worker keeps a log of CFA's public incidents, and the phone filters it to 50 m.

Steps 1 and 2 can go to Alex's phone together. What it shows is settled (D35). Step 3 waits on the check of how close CFA's points are. The feed's terms are settled (D34).

## Step 1: one rule for every screen

| Place | What sits there | Screens |
|---|---|---|
| Bottom left | One round button: the map actions stack on a map, Menu on a page with no map, Close in the menu and its pages | All |
| Bottom right | The main thing to do there: the location button on a map, Paste the job on the address screen | Maps, address |
| Top left | Back, one step, on every page under the menu (as now) | Menu pages |
| Android Back | One step back, closing the stack first, then a menu page, the menu, the Job page, directions, then Finish this job? (as now) | All |

Changes:
- **Directions stack** gains **Stop directions** (square icon), last before Close. It ends directions and spoken turns and shows the job map. The job stays. Android Back on directions does the same (as now).
- **Job map stack** gains **Finish job** (flag icon), after Wind arrows. It opens the prompt that exists now, "Finish this job?" with Keep the job and Finish job. Finishing goes to the address screen. The words match This job in the menu, which keeps its Finish job row.
- **Address screen:**
  - The top becomes the Sizeup icon (44 px, the app icon's mark on its own dark square) with "Sizeup" in the heading font and, under it, "Unofficial. Not a warning service." (SHORT, D23).
  - Maps and Settings leave the top. A round **Menu** button bottom left opens Offline maps, Settings, and Sources and about.
  - **Paste the job** moves to a button bottom right. It shows what it would paste in its label, as now, and rides above the keyboard while it is up.

Decided while writing (check on the phone): "Finish job", not "New job", because the prompt and the This job page already say it. The icon is drawn from `app/assets/icon.svg` in react-native-svg, not a PNG.

## Step 2: the job card (Job page)

Order, top to bottom:
1. **The Drive and Job switch**, as now.
2. **The map**, about 300 px tall: the job pin, and the nearest three hydrants each labelled with its number and distance by road ("1  40 m"). Tanks and dams only with Unverified water on, dashed and never numbered (D8). Tapping a hydrant gives directions to it, as now.
3. **Glance rows.** Each row has a small label, one big line and one small line, and opens in place when tapped. Every row's open part ends with its source and date.

| Row | Big line | Small line | Opens to |
|---|---|---|---|
| Water | ① 40 m by road, 1 min | 3 hydrants within 150 m · tank 220 m, unverified | The three hydrants one line each (distance by road and time, then "Hydrant · 40 m NNE"), the Unverified water switch, one line of source: "Vicmap Hydro, checked Aug 2026. Check a hydrant is there and working before you rely on it." |
| Roads | High Street, sealed | None reported to DTP within 15 km | Access road, closures, washaways and low bridges near the job, with their sources |
| Wind | ↘ NW 35 km/h, gusts 52 | Change 13:47 to SW 40, gusts 66 · 31°C, 22% | The hourly strip, "Area forecast, about 10 km. Wind on the fireground can differ.", Get a new forecast, Fire danger on CFA's site |
| Here before, within 50 m | 3 since Jan 2027 | Structure fire 14 Mar · false alarm 2 Feb · grass fire 9 Jan | Each one with its type, date, time and distance; the caveat (step 3) |
| Fires nearby now | Grass fire 2.1 km NW | 5 hotspots within 5 km (estimates) | CFA incidents within 5 km, then hotspots with their age and "Not for safety-of-life decisions." |

- A wind change in the next 6 hours puts its small line in magenta with white text, as on the map's wind box.
- Rows start closed. Water opens by itself the first time the Job page opens for a job.
- Credits for Open-Meteo and the water pack move to Sources and about. Each open row still says where it is from and how old it is.
- **Stale:** a row whose data is past its age limit says so in its small line ("Forecast 3 h ago"), never hides it.
- **Missing:** "No hydrants within 1 km in the pack", "No forecast yet: Get a new forecast", "No fires within 5 km in CFA's feed, read 4 min ago".
- **Offline:** what was last read, with its age, as now.
- **Long text:** a long street or incident name wraps to two lines, never cut.

Not in this step: job type (backlog), tabs, a second map.

## Decided while building (steps 1 and 2)

- **The stack stays put on the job map.** On both maps it sits bottom left of the map, just above the bar, so it is already in the same spot; Directions stays in the bar.
- **Paste the job is not hidden with the keyboard up.** Android shrinks the screen above the keyboard, so the button rides on top of it; hiding it would hide the main thing to do, since the field opens with the keyboard up.
- **Sources from the address screen** goes back to the address screen, with Back, not "Back to Settings".
- **Every row starts closed** (D95, U6), each with an icon, its answer and its source or date, so water and the wind are on the first screen. Water used to start open. The order is: on the way, a warning the job is inside, water, wind, fire danger, roads, other warnings, fires. An icon never stands without its words: no member has been asked to name them yet.
- **On the way** is its own row, first, while directions are running, closed so water is higher up the page (U1, 30 Dec 2026), with a magenta bar when something on the route is flagged. Its line is the first thing that can stop the truck, with its road; two or more power lines are one count (U2).
- **Credits stay at the foot of each open row**, not moved to Sources: each item still shows where it is from. The water ones are one line now. Open-Meteo's link stays in Conditions, beside the forecast it credits (its data is CC BY).
- **Here before is not on the page yet.** It comes with step 3; until then there is no row for it rather than an empty one.
- **The close map's labels** are the job map's chips (number and distance), placed so they don't cover each other or the pin.

## Step 3: Here before (gated)

**Spike first.** Log CFA's feed for two weeks on Alex's own machine or in a test worker, then compare the points against jobs Alex knows. The question: how far are CFA's points from the real address? If most are within 50 m, keep 50 m. If not, Alex chooses a wider ring or drops the row.

**The log** (Sizeup's own worker, once the account exists):
- A scheduled job reads `data.emergency.vic.gov.au` about every 5 minutes. It keeps, per incident: number, type, status, size, latitude and longitude, first and last seen.
- It writes one history file per fire district, like the packs. The phone downloads the file for its area on Wi-Fi with the packs, and filters to 50 m on the phone. **The job's point never leaves the phone.** No new way for data to leave the phone, so the About screen only gains the source.
- Kept for five years for now (D35), then dropped.

**On the card:**
- Rows: type, date and time, distance ("at the address" under 10 m).
- Caveat under them: "From CFA's public incidents, logged by Sizeup since 1 Jan 2027. CFA's points can be some way off the address, so this is a guide."
- Empty: "None logged within 50 m since 1 Jan 2027".
- No file yet: the row reads "Not logged in this area yet".
- File old: "Log last updated 9 days ago".

**Gates:** Sizeup's Cloudflare account (never another), the check of how close CFA's points are. What it shows is settled (D35). The feed's licence is settled (D34).

## Checks

- Screen tests:
  - the stack contents on each screen;
  - Stop directions keeps the job;
  - Finish job asks first;
  - the address screen menu;
  - the glance order;
  - Water open first;
  - each empty and stale state;
  - Here before filtered to 50 m from a made-up file.
- Contrast: every new text colour on #070707, measured.
- On a phone (`app/README.md`, Phone test):
  - one thumb reaches the stack and the location button;
  - Paste the job when the keyboard is up and down;
  - the hydrant labels read at arm's length and don't cover each other;
  - the rows open with a gloved finger.
