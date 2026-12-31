# Strike team mode

Status: draft from a brainstorm with Alex, 25 Dec 2026. Mock-up: `docs/mockups/strike-team.html`. Not built. The first version, marks and empty water, is N17: `docs/strike-team-plan.md`, which wins where the two differ. Fill and Last spot are B10. Sharing marks and truck positions is N23, planned: `docs/strike-team-sharing.md` (not in the public copy) (D48). What Alex has decided is D25 to D30. Everything marked **Proposed** still needs a decision.

## The problem

The job card is for one address, for a few minutes, in an area the crew knows. A strike team deployment (typically five tankers and an FCV, not always) lasts a shift or longer in an area the crew may never have seen. It goes to staging, then to a task, then back and forth to fill, often off roads and tracks and with little or no signal. Orders are mostly places, and many have no address.

**Who it is for (decided):** the crew in one tanker, not the strike team leader in the FCV.

**When it is needed (assumed, to test):** in convoy the tanker follows the FCV. The need starts when it is on its own, mostly going to fill and coming back.

## The idea

A **deployment** the crew starts and ends, holding **marks** on the map. Every mark is what this crew saw or was told, with its time. The marks are the crew's own notes, not an official picture of the fire.

## Marks

| Mark | How many | Notes |
| --- | --- | --- |
| Staging | One current | Marked by hand only (D27) |
| Working | One current | Where the crew was, for "Back" |
| Strike team, last known | One current | Marked by hand, never live. "Strike team, last known 2:10 pm" |
| Fire front, fire flank | Many | See "Fire marks" |
| Fill point | Many | One the crew has used or been told about |
| Gate, hazard | Many | |

- **Mark here or mark there (Proposed).** Staging or a fill point is usually where the truck is. A fire front usually isn't. So a mark is either at the truck in one tap, or placed by moving the map under a fixed pin, which the app already does for the job's point. **Changed by D64, 27 Dec 2026:** every mark is placed, starting at the truck, and a long press on the map saves one where it was held.
- **Say what it is, then save (D26).** Two taps at the truck, three for something placed on the map. Every mark has a name.
- **Newer replaces older for the "one current" marks (Proposed).** Any mark can be moved or removed.

## Fire marks

The riskiest part: a fire mark is out of date as soon as it is made, and a neat line on a map looks like an official edge.

- Always "Front seen 2:10 pm", with the age showing on the map, not only when tapped.
- A fire mark shows as old after 10 minutes (D26): a white tag, then an outline. Other marks turn after an hour (Proposed). All stay until removed. A mark that quietly disappeared could read as the fire being gone.
- Never joined up, filled in, moved with the wind or used to predict anything.
- They look different from CFA incidents and satellite hotspots, and are labelled as the crew's own.
- Nothing on the map says or suggests that anywhere is safe, burnt or a way out.
- **Decided (Alex):** points first, lines later. A point is quick and plainly one sighting. A drawn line suggests the crew knows the whole edge.

## Water

- Any water on the map, or any fill point, can be marked **Empty** or **Can't use** (broken, blocked, no truck access), and put back.
- It stays on the map, crossed out and with the time, and drops out of the nearest list. The list says how many were left out: "2 marked empty". Dropping it silently would look like missing data.
- This is the crew's note for this deployment. It doesn't change the pack, go to anyone else or carry to the next deployment.
- It is kept against Vicmap's feature ID (`pfi`, already the ID in the water pack), so a pack update in the middle of a deployment doesn't lose it.
- "Filled here 2:10 pm" is shown the same way. Tanks and dams stay marked Unverified (D8) even after a fill: one good fill doesn't verify them.

## Fill and Back (B10, later)

- **Fill:** the crew's own fill points first, then hydrants, then unverified water, never in one list.
- **Back:** directions along mapped roads as far as they go, then distance and direction in a straight line. It says where the mapped road ends and never draws a route across a paddock.
- It is called "Where you were, 2:10 pm", never "return to task". The fire may have moved, so the time is large.

## Surviving a restart (decided)

- Each mark is saved on the phone as it is made, not when the app closes, so a crash or flat battery loses nothing.
- After a restart, the app opens on the deployment, with each mark's age worked out again.
- This is new: today a job is held in memory only.

## Crew safety

By opsec Alex means the crew's own safety and awareness on the fireground, more than data security. How this draft reads that, to confirm with Alex: the crew can see at a glance where the fire was last seen, what the wind is about to do, where everyone was, and how old each of those is.

- Wind now and any change are always in view on the deployment map.
- Every mark shows its age, and "Last spot" says which fire marks are near it.
- **No safety zone or way out marks (D26).** Someone could trust one after the fire has moved.

## Keeping it private

- **Marks never leave the phone**, except the rounded area for the forecast below. No live positions, no accounts, no server. They are not in "How did it go?". Sharing is a separate backlog item (B11).
- **Phone backup is off (Alex, 25 Dec 2026).** Expo turns Android's backup on unless told not to, which can copy an app's saved files to the member's Google account. `allowBackup` is now `false` in `app/app.json`. It covers the whole app, so settings no longer come back on a new phone either. Moving straight from one phone to another may still copy files on some phones: check before any mark is saved.
- **Only what the crew marks is saved:** the mark, its place and its time. No page text, no trail of where the truck went.
- **Finish deployment** asks first, then moves it to Past deployments, on the phone only, until deleted there (N24, D51, `docs/deployment-history.md`). A deployment left open asks after some time whether it is over; it never deletes by itself.
- **Nothing on the lock screen.**
- **What leaves during a deployment (D30):** the area of the Staging mark, or of the truck, rounded to about 10 km, for the forecast. The incident and hotspot requests cover the whole state. Listed on Sources and about.

## Needed first

1. District maps hosted (Sizeup's Cloudflare account). Without them a crew can't get the map for a remote district.
2. The N10 to N15 phone run, since this sits on the same map.
3. A way to find a grid reference, if that is how tasks are given.

## Left out

- Live truck positions: they need signal, a stale dot could be taken for crew accountability, and it is close to incident command (discovery, section 3).
- Sharing marks with other crews: backlog item B11, once one tanker finds marks useful.
- A recorded trail to follow back out: later. It needs location with the screen off, which the app blocks today, and could be read as an escape route.

## To test before building

| Assumption | Cheapest test |
| --- | --- |
| Tankers often go to fill alone, and lose time finding water or getting back | Walk through Alex's last deployment, then ask four or five members the same |
| Someone in the truck has a hand free to mark things | The same walk-through; then a paper map and a pen on the next deployment |
| Nothing already does this well enough | Try Ember Map and Avenza Maps. Only their descriptions have been read |

## Settled

- Staging is marked by hand only. The assembly point on a strike team page is not saved, so G5 stays as it is (D27).
- Members may record fire locations and other marks on their own phones under CFA's rules (Alex, D27).
