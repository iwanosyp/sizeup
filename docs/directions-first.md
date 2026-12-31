# Directions first: the overhaul

Status: built, 25 Dec 2026. All six steps are on `main`. Run on Alex's phone 26 Dec, then used on a real deployment; done 30 Dec 2026 (Alex). Layout C, chosen by Alex from three mockups (D15). Roadmap step N10, which takes in N9. When it is built it replaces `docs/ux-simple.md`.

Since N13 (`docs/pages-wind-map.md`, D21): More is gone, split into the Job page and the menu; Google Maps, Waze and topo are gone; the wind is streaks. Where this spec says More, read the Job page or the menu. Since D95 (N28 step 4) This job is gone too: Move the pin is in the menu and on the job map, and how the point was found is at the foot of the Job page.

![The five screens](img/directions-first.png)

The job is made up, and the fire truck has since been taken out (D17). The map, hydrant points and route are real data, and the wind is a sample.

## Why

Alex used the app on a phone on 25 Dec 2026:

- There were no directions inside the app.
- The map was too small, and couldn't be moved to look around the job.
- Hydrants weren't clear.
- There were too many blocks of text. There is no time to read, so information has to be visual, such as wind moving on the map.
- Looking up an address should come before pasting. SAS on Android doesn't let you copy the job text easily.

## Who, where and how long

A crew member in a moving truck, usually in the back, looking for a second or two at a time. They need, in order: which way to go, where the job is, the wind, the water.

## The flow

1. Open Sizeup. The keyboard is already up.
2. Type part of the address and tap it in the list.
3. Directions start, with the job in a small map.

That is one tap after typing. An address that isn't exact adds one more tap, on purpose (Check the point).

## What goes

| Now | Then |
| --- | --- |
| Paste button as the main action | A small button, only when there is a job on the clipboard |
| Job type heading, type buttons and a card per type | Gone for now (D16). The code stops reading the type from the page. Backlog B8 brings it back |
| Prepare and Water sections, Conditions, Roads | On the map. The full lists are under More |
| Small fixed map, "Nudge the point" | A full map you can drag and zoom. Moving the point is under More |
| Go to Google Maps | Directions in Sizeup. Google Maps and Waze are under More |
| Feedback on the card | Under More, and offered after Finish job |
| Café, shop and other place labels | Gone from the map. Road names, parks, schools and hospitals stay if they read clearly on a phone |

## 1. Address

- Heading: **Where's the job?** Then the field, 68 high, text 26, with the cursor in it.
- Results from the second character, from the address packs on the phone, so it works with no signal. Nothing typed leaves the phone.
- Each row is 76 high: street in bold, **suburb** under it, distance by road or straight line on the right. Same street in two suburbs always shows as two rows.
- Order: exact number matches first, then whole street names before half-typed ones, then nearest to the truck, or to Your area when there is no position. Four rows at most above the keyboard, and the list scrolls.
- Understands short forms ("st", "rd", "cnr"), a missing street type, a unit number, and two roads as a corner.
- Last row, always: **Pick on the map**.
- **Paste** shows beside the field only when the clipboard has something Sizeup reads as a job.
- Maps and Settings are two small buttons at the top right.
- Small print: "Unofficial. Not a warning service."

| When | It says |
| --- | --- |
| The number isn't in the data | "45 Collins St, estimated" as a row. It opens Check the point |
| Nothing matches | "Not in the maps on this phone." Then Pick on the map, and Try Google Maps, which sends the typed address to Google only when tapped |
| The number is in the data in places over 150 m apart (350 numbers in the test area, up to 2.5 km) | "465 Loutitt Bay Road, more than one place". It opens Check the point |
| No map pack for the area | "No offline map here. Download District 7." |

## When directions start by themselves

Since D76 (`docs/feedback-2026-12-29.md` (not in the public copy)), when both are true:

- the point was found in Victoria: an exact address or link, and also an estimate (the middle of the street, a corner, a nearby number, a named place, an address read from the job text, a pasted or typed point)
- there is a route from where the phone is that ends within 1 km of the point (`END_MAX_M` in `nav/routing.ts`)

The check still shows ("Middle of the street. Check it.") on the job map and on the way. It does not start by itself for a point outside Victoria, a suburb only, a street that is in several places, or a point the crew placed or moved: those open **Check the point** first.

## 2. Directions

Top to bottom:

1. **Next turn.** A picture of the turn, the distance at 40, and the road at 22. Two turns close together show the second one small beside it.
2. **The map**, tilted, turned the way the truck is going, with the route in azure and the job pin. Dragging it stops it following, and a Re-centre button appears.
Since N22 (D46) the menu is on the strip, Stop is beside the time, and closures, hazards, limits and fords are marked on the map.

Since N15 (D23, `docs/quiet-map.md`) the map has, instead of items 3 to 6 below: the wind box top left, with its age and any wind change in it; the stack of actions bottom left (Menu, Job page, Job map, Spoken turns, Wind arrows); and the location button bottom right (Re-centre, or Ahead / Overhead when on you). There is no small map, sound button, view switch, Job or More button. A warning on the way still shows in its strip, above the stack.

3. **The wind**, bottom left (see Wind). A wind change sits on top of it as a solid warning.
4. **The job in a small map** (removed in N15), bottom right, 148 x 212, north up, with a white edge. It shows the pin and the two nearest hydrants as numbers. No wind arrows: they show once it swaps to the big job map (Alex, 25 Dec 2026). The whole thing is one button that swaps to the job map. It can't be dragged.
5. **Bottom bar.** Time and distance left, "Arrive about 16:52" (D115; not off the route, with GPS lost or once there), then the full address and suburb, and **More**. The address is always on this screen because nobody was made to check it.
6. Small print, with the age of the forecast.

A closure, height limit, ford or gate on the route takes the place of the wind change until it is passed, as a solid warning: "Low bridge 2.7 m in 800 m". The wind change goes back when it's gone. (Since D95 it folds away between: see Messages that fold, below.) If the route itself has one, **Go around it** is offered. Sizeup never changes the route for it by itself.

Voice follows the old branch: the turn far out, then near, then warnings. A sound button sits on the map's right edge, under the turn.

| When | What happens |
| --- | --- |
| Finding the route | The job map shows at once, with "Finding the way..." in the bar. The screen never waits blank |
| Off the route | "Off the route. Finding a new way..." |
| GPS lost for 10 seconds | An outlined warning: "GPS lost. Showing your last position." The marker stops |
| No route, or roads not on the phone | The job map, with "No directions from here" and a Google Maps button as the main action |
| Only a rough position, 75 m to 500 m out | Directions, from there: "Your position is only good to about 100 m. The first turns may be wrong." Not spoken. The way is found again when there is a better position (D113) |
| No position for 15 seconds, or one more than 500 m out | The job map, with **Choose a start**: Your station, an address or a spot on the map, for this job. Then the way from there, "From your station, not where you are" or "From the start you chose, not where you are", its time and distance, the first thing on the way, **Change start** and **Show the route**. Not spoken, and no truck shown. Directions take over when there is a position (D54, D113) |
| Location not allowed | The job map, with "Sizeup needs your location for directions" and an Allow button. Google Maps is beside it. **Choose a start** is here too (D54, D113) |
| Phone locked or app left | Directions pause. They pick up where the truck is on return |
| Arrived | The job map opens by itself, once |

Location is asked for when the app is first set up, with the notice, not on the way to a job.

Decided while building step 3:

- **Warnings say what the data says.** Vicmap gives a height limit, not whether it is a bridge, so it reads "Height limit 2.7 m in 800 m". Load limits, barriers and tracks closed for the season are treated the same way. When a second one is further on, it is in the small line: "then road closed in 3.2 km".
- A limit belongs to the road it is on, so driving over a low underpass on another road says nothing.
- The warning box keeps to the left of the truck and grows upwards. Where that would cover the wind and its change (a small phone, or a browser's bars), it goes in a band above the map instead. The layers list opens in two columns when one doesn't fit.
- **Messages that fold (D95, N28 step 3):** a road message, a warning the job is inside and a wind change each show for 10 seconds, then fold into the wind dot, which becomes a round folder about 62 across: wind on top, an icon for each below, a count on the corner for data that couldn't load. A tap on the folder or on a message opens one card with everything. The rules are in `app/src/messages.ts`.
  - A road message opens again within 1 km and stays until the truck is past, goes around or dismisses it. Spoken at 5 km and 1 km, as before.
  - **Show me** puts a second map over the drive, north up: the closed length, the route, and the way round as a dashed line with how much longer it takes. Under it, everything the source gives, with DTP's own words in quotes, and when it was updated and read. The turn stays above it and is still spoken. It goes back by itself 300 m before the next turn. Opened closer than that, it waits for the turn after.
  - **Closing one early (D115):** each alert has an X, and a swipe to either side does the same. A ring round the X runs down over its 10 seconds (5 for data that couldn't load). Closed early, it folds as it would have. Within 1 km a road message has no ring, and its X is Dismiss. A level crossing or a warning area ahead has only the X, which dismisses it for the drive. Power lines are not an alert: they are on the Job page and the maps.
  - The card from the wind dot closes with the next tap anywhere, and the map doesn't take that tap as a spot. Its own buttons still work.
  - **Dismiss** takes away the icon and the voice for that drive, with Undo for 5 seconds. The marks on the map, the Job page and the lists keep it. It comes back if a warning's level or area changes, or DTP updates the closure, not for a new time alone. Stop, or another job, brings everything back.
- **Roundabouts (D114):** "Roundabout, exit 2", with an arrow that leaves the ring the way the route does. Spoken: "at the roundabout, take the second exit into High Street". The line goes round the ring. Exits count from where you come in, clockwise, and only roads you can drive out of.
- **Go around it** shows on every warning. If there is no other way, it says "No other way found" and keeps the route. A new route that still goes along the same bit of road counts as no other way.
- A truck parked well off the road (a yard, a paddock) is shown where the phone is, and told the first turn once. A new way is found once it drives off the route, not while it hasn't reached it.
- Going to the job map doesn't stop directions: they keep following and speaking until Finish job.
- On arrival the turn says "At the job", or how far off the road the job is.
- **Directions to the hydrant** go there in Sizeup. Directions on the job map then goes back to the job.
- "Approximate" location is out by up to 2 km, so it counts as not allowed, and the words ask for the exact location.
- With no position after 15 seconds: "No GPS yet. Directions start when there is one."
- With only a rough one (over 75 m): "The phone only knows where it is to about 1.8 km. Directions start when it is closer." In a browser that stays silent, Sizeup asks again every few seconds, by Wi-Fi and phone towers when the GPS has nothing.
- A route comes from the one district pack that holds the job. A truck more than 1 km outside it gets "No directions from here".
- The voice is one that works on the phone, Australian first. The sound button is remembered.
- Closures are asked for again every 5 minutes while directions are on. It is the one statewide file, so it says nothing about the job.
- The small print adds "Doesn't know traffic, turn bans or every closed road."

Decided while building step 4:

- **Starts by itself** uses the same rule as Check the point: a job that needs no check starts, once. A job sent straight to Google Maps or Waze (Settings) doesn't start here too. Moving the point, undoing the move or picking another suburb stops directions until Go.
- If the crew moves the job map or opens a hydrant while the way is being found, the job map stays up. Directions are spoken, and one tap away.
- **The small map** shows the job even on the way to a hydrant. It opens about 370 m across and widens to take in both hydrants, up to 3 km. A hydrant further away than that is left out, never drawn at the edge. A number that would cover the pin moves aside and leaves a dot on the hydrant. The route shows on it.
- It gets smaller on a small phone, to stay clear of the truck and the sound button.
- **Google Maps** stays in the bar beside More, until a drive says it can go under More.
- **Arriving** opens the job map once. From then the truck shows where the phone is, not the end of the route. Directions, tapped again, finds the way from there.
- On the job map the truck is drawn under the pin and the hydrant labels.

## 3. Job map

- Address at 28, suburb at 19.
- The map, north up, about 370 m across to start with, or wider when hydrant 1 is further away. Drag, pinch and double tap all work. After dragging, **Back to the job** appears.
- The marker for the truck shows when it is in view.
- **Hydrants.** The two nearest by road are turquoise labels with a number and the distance: "1  12 m". A dotted line follows the road from each to the job when it is over 30 m. Every other hydrant in view is a plain dot with a black edge.
- When a numbered hydrant is off the screen, its label sits at the edge it is past, with an arrow.
- Tapping a label or dot opens one strip above the bar: "Hydrant 1. 12 m by road. Vicmap, checked Mar 2025. Check it works." Directions to the hydrant is a button on the strip.
- No hydrant in the data within 30 km: a label in the bar says so.
- **Unverified water** is not on the map until it is switched on under More. Then it is a dashed ring with a question mark and the word Unverified, never numbered, never turquoise (D8).
- Bar: time and distance left, and **Directions**.

Decided while building step 2:

- **More** is a button at the top right, beside the address, on both the job map and Check the point.
- The wind is a still box at the top left until step 5. Warnings sit beside it, three at most, then "2 more". A tap on any of them opens More. If they reach the middle of the map, the job opens lower down so the pin is never covered.
- Routing starts at the nearest road. For a job well off the road, "by road" can come out shorter than the straight line. The label, the strip and the Job page then give the straight line, and say so. Hydrants within the same 10 seconds of driving are ranked nearest first.
- With more than 600 hydrants in view, none are drawn and it says "Zoom in to see every hydrant".
- Built in step 3: the bar shows time and distance once the phone knows where it is, with Google Maps beside the main button.

## 4. Check the point

The job map with the two choices in the bar: **Move it** and **Go**, Go being the main action with the time beside it. Above them, an outlined warning that says why:

- "Estimated point. Check it."
- "Only the suburb was found. Place the pin."  Go stays off until the point is placed.
- "This street is in 3 places. Check it." The suburbs show as buttons.
- "Outside Victoria. Check it." (solid)

The others follow the same pattern: "Middle of the street", "Corner", "Pasted point", "You placed this pin", "Pin moved 120 m by you", "Address read from the job text". How the point was found shows under it in small print.

Move it keeps today's way: the map moves under a fixed pin, then Done or Cancel.

## Wind

- White arrows with a black edge move across the map the way the wind is blowing. They turn with the map, so they are right in both views.
- The box says the speed at 34, then "km/h NW" and "gusts 52". Its arrow points the same way as the ones on the map. NW is where the wind comes from, and the arrow shows where it is going.
- Arrows move faster in stronger wind, in four steps: under 20, 20 to 39, 40 to 59, 60 and over. The number stays the reading; the movement is only a feel for it.
- Arrows go under the pin, hydrant labels and truck, and never over words in a box.
- It is one forecast for an area about 10 km across, the same everywhere on the map. It isn't smoke, fire spread or an approach, and the arrows start from nowhere in particular so they can't read as a plume from the job.
- The change is "SW 40 at 17:00", solid.

| When | What it shows |
| --- | --- |
| Wind under 5 km/h | "Light wind". No arrows |
| Forecast over 3 hours old | The box turns outline and says "4 h old". The arrows stop |
| No forecast | "No wind forecast". No arrows |
| Phone set to reduce motion | Still arrows |

Decided while building step 5:

- The map draws the arrows itself, so they go under the pin, the hydrant labels, the marker, every box and the map's own words, and over the roads and the route.
- About one arrow every 120 by 84 points, set out along the wind with each row shifted, and tied to the job so they don't jump when the map moves. On the tilted map they get smaller towards the top.
- The four speeds are 12, 22, 34 and 48 points a second. They step 12 times a second, and stop when Sizeup isn't on the screen.
- The small map has none (Alex, 25 Dec 2026): it is too small for them and they got in the way of the numbers. Tapping it swaps to the job map, which has them.

## 5. You on the map

Settings, **You on the map**: Arrow (to start with) or Dot. Each has its picture beside it. It applies at once and is kept on the phone.

- **Arrow:** azure on a white disc, 52 across. It turns the way the truck is going.
- **Dot:** azure with a white edge, 30 across. It doesn't turn.
- A fire truck was built and taken out: it got in the way of the map (D17).
- When the direction isn't known, the arrow keeps the last one. Before there is one, a dot shows.

## More

One list, in this order. Rows 60 high.

1. Google Maps, Waze
2. Finish job
3. Move the point
4. Unverified water, on or off
5. Topo, on or off
6. Hydrants: the nearest three in full
7. Wind: the next hours, temperature, humidity, fire danger link
8. Roads near the job and on the way
9. How did it go?
10. Where this comes from: every source with its date, the map credits, and the full unofficial wording

**Finish job** clears the job from memory and goes back to the address screen. Android's Back button closes More, then swaps to the job map, then asks before finishing.

Decided while building step 6:

- Back on the job map brings up "Finish this job?" along the bottom, with Keep the job and Finish job. Back again keeps the job. The browser's Back does the same. Reloading the page still loses the job, which is only ever in memory.
- After Finish job, the address screen has a link, "How did that job go? (test group)", until the next job. It opens the same questions as under More. Only in the test build.
- A hydrant under More gives "Directions to this hydrant", in Sizeup, in place of handing it to Google Maps.
- "On the way" under More lists what the directions screen warns of on the route still ahead, only while directions run.
- Where this comes from names the pack and its date for the map, directions, water and roads, and the time of the closures and the forecast.
- `docs/ux-simple.md` is retired, kept for the job type table that B8 starts from.

## What leaves the phone

Nothing new. The truck's position is used on the phone for directions and is never sent or saved. The forecast still goes out for the job's area rounded to about 10 km. The About screen gains a line on location. With the job type gone, only the location is kept, so G5 is simpler than under D14.

## Style guide changes

Made in the step that builds each one:

- New block: hydrant label, 48 high, turquoise with black text, number in a black disc.
- New sizes: turn distance 40, wind 34, address 28 in Atkinson.
- Azure may be a route line when it is at least 7 wide with a white edge.

Measured contrast: turquoise on the night map 8.6, white on azure 6.3, white edge on the map 16.5. Day mode still has to be measured, above all the white arrows on a light map: there they swap to black with a white edge.

## Building it

Bring code across from `claude/upbeat-knuth-0gcc5z` in pieces: `nav/follow`, `nav/route`, `nav/routing`, `nav/gps`, `nav/ahead`, `useDrive`, `TurnIcon` and their tests. Don't merge the branch. The three fixes the routes and hydrants depend on have been on `main` since 25 Dec 2026.

New libraries, all from that branch and agreed by Alex on 25 Dec 2026: `expo-location` (position), `expo-keep-awake` (screen stays on), `expo-speech` (voice) and `react-native-svg` (turn pictures and the arrow). Location is only used while the app is open, so no background permission.

| Step | What | Done when |
| --- | --- | --- |
| 1 | Address screen with results as you type; job type taken out | Alex finds ten real addresses on a phone without pasting |
| 2 | Job map: full screen, draggable, hydrant labels, Check the point | Hydrants read at arm's length on a phone |
| 3 | Directions full screen, with voice and the marker choices | A drive as a passenger with no wrong turns that the data could have avoided |
| 4 | The small map, the swap, arriving, and starting by itself | The whole flow, address to arrival, in one drive |
| 5 | Moving wind | It turns correctly in both views, and the map stays smooth |
| 6 | More, the leftovers removed, style guide and docs | Nothing from the old card is left unused |

Not built: distances on the address rows, nearest to the truck first, and "No offline map here". They need the phone's position before a job is open, and the app says it only uses it while one is. Until Alex decides, the order uses Your area.

Google Maps stays one tap away until step 3 has been driven. It is the fallback after that too.

## Checks

Automated: results order and suburbs; which jobs start by themselves and which don't; the wind's direction on screen at eight headings; stale, light and missing wind; hydrant labels, edges and D8; the marker setting; every row of the tables above; no job text, address or position sent or stored.

Only on a real phone: reading it at arm's length in sun and at night; two maps at once with moving arrows on the big one (smooth, heat, battery over 30 minutes, on Alex's phone and one older one); GPS in a truck; voice over a loud cab; tapping the small map on a bumpy road. If two live maps are too heavy, the small one becomes a still picture that redraws when something changes.

Also check that map icons show on a high-density phone: the app carries only one size of them.

**Try it with two or three members (five minutes).** "You're in the back. The job is 45 Collins St, Drysdale. Get us going." Then, one at a time: "Where's the nearest hydrant?" "Which way is the wind blowing?" "Show me around the job." "What suburb are we going to?" Note the taps, the time and anything they get wrong. Don't help.

## Not in this

The job type (B8), pre-incident plans (B6), traffic, lanes, speed limits, a landscape layout, iPhone, Android Auto, "Pulling up" from the old branch, and any advice on which way to approach.
