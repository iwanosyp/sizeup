# N15: a quieter map, one stack of actions

Changed since by D46 (N22): the menu is three bars on the strip, the stack holds only map layers and controls and isn't on the Job page, Finish job is in the menu and Stop directions is beside the time.

Changed since by D33 (N19): Drive is now Map, the switch is a strip at the bottom, and the Job page has the same stack as the job map.

Status: all three steps built, 25 Dec 2026, on the branch; not on `main` or a phone. From Alex's screen recording of the N13 and N14 test build. Chosen by Alex from `docs/mockups/n15.html`: P1 (D23).

## Who and when

A member in the truck, on the way and on scene, glancing at the map between other things. They need the turn, the route, where they are and any warning on the way. Everything else can wait one tap.

## What changes

1. **Transitions.** The dot never jumps; pages slide; the swap to the job map fades.
2. **The stack.** One button, bottom left, opens the map's actions. One location button, bottom right.
3. **Less on the map.** The small map, the small print and the separate wind change chip go.
4. **A disclaimer on first launch.** The small print's facts are said once, before anything else.

## 1. Transitions

- **The dot.** Today it sits half way down the screen in Overhead and lower in Ahead, and jumps at once while the map takes 0.4 s to follow, so for a moment it is off the route. From now it stays at the same spot on the screen in both, lower than half way so more of the road ahead shows, and only the map moves under it. Re-centre glides the map back to the dot; the dot never moves to the map.
- **Drive and Job.** The pages slide sideways, 0.25 s, the way the switch reads: Job comes in from the right, Drive from the left.
- **The directions map to the job map**, and back: a fade, 0.2 s.
- Nothing slides or fades while a finger is on the map. With the phone's "Remove animations" on, changes are instant.

## 2. The stack and the location button

On the directions map and the job map, the same two round buttons, 56 across, black with a light edge:

- **Bottom left, the stack.** A tap opens a column of round buttons above it, each with its name beside it, over a light shade on the map; the stack button becomes Close in the same spot. A tap on the shade, or Back on Android, closes it too.
  - On the directions map: Menu, Job page, Spoken turns: on or off, Wind arrows: on or off.
  - On the job map: Menu, Wind arrows: on or off. The Drive and Job switch stays at the top of the job map (P1).
  - Spoken turns and Wind arrows change at once and the stack stays open, saying the new state; Menu and Job page close it as they open their page.
- **Bottom right, the location button.** Its icon says what a tap does next:
  - On the directions map, when the map has been moved off you: Re-centre.
  - On the directions map, on you in Ahead: Overhead. On you in Overhead: Ahead.
  - On the job map, once it has been moved: back to the job (it replaces the Back to the job button). Before that it isn't shown.
- **The menu** closes from the same spot it opened, bottom left: Close is a round button there, and the menu's own Close at the top goes. The menu's top says "Unofficial. Not a warning service." under its title.
- **The Job page** has the same round Menu button at the bottom left, over its list.
- Accessibility labels say the action, as now: "Re-centre", "Overhead: flat, north up", "Ahead: tilted, turning with you", "Spoken turns", "Wind arrows", "Menu", "Job page", "Close".

## 3. Less on the map

Directions map:

| Part | |
|---|---|
| Small print under the buttons | Gone. Its facts are in the disclaimer; the wind's age goes into the wind box |
| The small map that opens the job map | Gone. Job page is in the stack |
| Sound button, Job and Menu buttons | Into the stack |
| Ahead / Overhead and Re-centre | The location button |
| Wind box | Top left, with its age ("3 min ago") and, when there is one, the wind change ("SW 40 at 12:12") inside it; the magenta chip beside it goes |
| Turn banner, route, warning strips, time and distance, address | Stay |

Job map: the small print goes; the menu button at the top right goes into the stack; the wind change joins the wind box. The address, the switch, the time and Directions stay.

A warning on the way (a fire, a closure, a low bridge) still shows in its magenta strip, above the stack, and is never put in the stack.

## 4. The disclaimer on first launch

Before the first screen, once per install, and again if its wording changes:

> **Before you use Sizeup**
>
> (The first two lines and "Unofficial. Not a warning service." were replaced on 29 Dec 2026, D68.)
>
> **Sizeup is unofficial.** It is not from CFA or EMV, and they have not checked it.
>
> **It is not a warning service.** For warnings, use VicEmergency.
>
> Directions don't know traffic, turn bans or every closed road. Water, roads and fires come from public data that can be out of date: each item says where it is from and how old it is.
>
> Page text stays on this phone.
>
> [I understand]

- Kept on the phone: the version of the wording last agreed to. Nothing leaves the phone.
- A job shared to Sizeup before the disclaimer is agreed waits behind it, then opens.
- After it, "Unofficial. Not a warning service." shows on the address screen and at the top of the menu, and in full in Sources and about. No map screen carries small print.
- This changes the G3 rule in `CLAUDE.md` (not in the public copy) from "every card says" to the disclaimer, the address screen, the menu and Sources and about (Alex, D23).

## States

- No forecast: the wind box says "No wind forecast" as now, with no age.
- No GPS: the warning stays top centre; the location button shows Re-centre and does nothing until there is a fix.
- Stack open when directions start or the job is finished: it closes.
- Long names: the labels beside the stack's buttons are one line; they don't wrap at the largest text size used now.

## Not included

- Changes to the turn banner, the warning strips, the Job page's lists or the incidents map.
- A setting to bring the small print back.

## Build steps

1. Transitions: the dot fixed on the screen, the pages sliding, the fade.
2. The stack and the location button on both maps, the menu's Close at the bottom left, the wind box with age and change; the small map gone.
3. The disclaimer, the small print gone, "Unofficial" on the address screen and the menu.

## Decided while building step 1

- The dot sits 72% of the way down the map in both Ahead and Overhead, where Ahead had it; Overhead had it in the middle.
- The arrow takes its angle from the map's own angle as the map turns, frame by frame, not from where the map is going, so it never points the wrong way during a swap.
- Drive slides back in only after the Job page; the Job page goes at once as Drive comes in, so nothing waits for the animation.
- The fade runs only when the screen swaps between the directions map and the job map, not when it first opens.

## Decided while building step 2

- The directions stack also has **Job map**, third, between Job page and Spoken turns: with the small map gone it is the only way from the directions map to the job map (the mock-up's take-away table said so, its phone drawing missed it). Five buttons in all.
- The stack button has three stacked layers, so it isn't confused with the menu's three bars.
- The shade is the page black at half strength. On a short phone the open directions stack reaches over the wind box; the shade covers the box, so it reads as an overlay.
- The map's credit button (the "i") moves just right of the stack button, where MapLibre would otherwise put it under it.
- The address screen and the finding screen keep the Menu button at the top: there is no map there to hold a stack.
- The job map's wind change note is gone; the change is in the wind box. The Job page's Conditions still says it in full.
- The small print stays in this step; step 3 takes it away with the disclaimer.

## Decided while building step 3

- The disclaimer replaces the first-run notice that was on the address screen, and sits in front of every screen, so a job shared before it is agreed waits behind it (notice version 3). Agreeing still asks for the phone's location, as before, so it keeps the line on what location is used for.
- Its wording lives in `safety.ts` with the rest of the G3 words; the limits and the page text line are also in Sources and about, under What Sizeup is.
- The job screen's small print goes too, not only the directions map's.
- **The map credit (Alex, 25 Dec 2026):** MapLibre's own credit is off on every map. In its place Sizeup's: "© OpenStreetMap contributors, Protomaps" in see-through small text when a map opens, shrinking to a small "i" dot after 5 seconds or the first touch of the map. The dot shows it again; the words open OpenStreetMap's copyright page in the browser. Beside the stack on the two job maps, bottom left on the incidents map, top left where the point is placed (a bar covers that map's foot). OpenStreetMap's attribution guidelines could not be read from here: showing it in full first, then collapsing, is the cautious reading, and should be checked against the guidelines before any release outside Alex's testing.

## Checks

- Screens: what is in each stack; each stack button does what it says; the location button's three states; the menu closes from the bottom left; the disclaimer shows once and again after a wording change; no small print on the map screens; "Unofficial" on the address screen and the menu.
- Logic: the dot's screen spot is the same in Ahead and Overhead.
- Phone only: whether the transitions look smooth, whether the stack can be used with one thumb in a moving truck, and whether the map now feels quiet enough.
