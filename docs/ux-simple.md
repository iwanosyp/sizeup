# Simpler screens: the landing page and the job card

**Retired, 25 Dec 2026.** `docs/directions-first.md` (D15) replaced this, and the app no longer looks like it. Kept for the job type table, which is where B8 starts.

Status: spec, 24 Dec 2026. Layout chosen by Alex (D13); reading the job type agreed (D14). Built as N8, 24 Dec; Go still hands off to Google Maps until N9. Mockups: options A to D on the "Sizeup: simpler job card options" canvas (Alex's claude.ai artifacts). The job and places in them are made up.

## Why

The job card grew one section per phase, and nothing was taken away. It now scrolls through seven parts: four ways to navigate, the point and map, conditions, water, roads, feedback and the disclaimers. Each part answers a fair question, but together they don't read at a glance in a moving truck.

## Who reads it, and when

From Alex, 24 Dec 2026:

- Usually the crew in the back reads the card. The crew leader is in the front only when the truck is 2-up.
- What the back seat looks at, in order:
  1. Directions.
  2. For an alarmed building, the site's pre-incident plan (PIP). This is backlog item B6, not in this spec.
  3. Preparing for the type of job.
  4. The water points, and where the water will come from.

So the card is for someone who isn't driving, reads with one hand on a bumpy road and calls things out to the front. They need big type and few words, with nothing that needs a precise tap.

## The two screens

### Landing page (option D)

This is what you see when you open Sizeup yourself. Until SAS offers an "Other app" choice, copy and paste is the main way a job gets in, so this screen is used on most jobs.

- One large azure button: **Paste the job**. If there's a job on the clipboard, the button shows what it found, such as "Paste: Structure fire, 12 Example St", so it takes one tap and you can see what you're pasting.
- Below it, one field: "Or type an address or place".
- Offline maps and Settings and about become two outline icon buttons in the top corner.
- Footer: your area and whether its maps are ready offline, plus "Unofficial. Not made by CFA or EMV."
- Nothing else. The area picker, test-build notice and "other ways in" move to Settings and about.

### Job card (option A)

One card that changes with the job type. The order never changes:

1. **Job type and where.** The job type is the heading, in Gentium 28, such as "Structure fire". Under it:
   - the address in Atkinson 20
   - a nearby street or landmark
   - the small map, with the job pin and numbered hydrants
2. **Go.** One azure button, at least 72 high, with the distance by road under it. Go starts directions inside Sizeup (see In-app directions below). Waze and "send the address instead" move under More.
3. **PIP**, when B6 exists. Until then there is no space for it.
4. **Prepare.** What matters for this job type (table below). Anything normal says nothing.
5. **Water.** Only for job types where water matters (table below). Unverified water stays in its own list (D8).
6. **More.** One outline button, always there, always one tap. It opens everything the card leaves out, in today's full layout.
7. **Footer.** "Unofficial" and the age of the data, on one line. The full source lines move under More. A part that is out of date still shows a "check it" outline box on the card itself.

The card fits on one phone screen without scrolling for every job type. If it doesn't fit, cut words, not the order.

### What each job type shows

| Job type | Prepare | Water |
| --- | --- | --- |
| Alarm | Wind in one line. Access only if it isn't a sealed street. PIP slot (later) | The two nearest hydrants by road |
| Structure fire | Same as Alarm | The two nearest hydrants by road |
| Grass or scrub fire | Wind as the big reading with its arrow, gusts, temperature and humidity. A wind change as a solid warning. Access: 4WD tracks, seasonal tracks, fords, closures on the way in | The nearest hydrant by road, plus unverified water within 1 km in its own list |
| Rescue (road crash) | The road at the point: its name, class and whether it is sealed. Closures near the point. Later, when the packs carry them: divided or not, the speed limit, which side the point is on, the next turn | Not shown (under More) |
| Incident (the catch-all) and any type not on this list | A short version of everything: one line of wind, access only if it isn't normal | The nearest hydrant by road |

Rules:

- A type Sizeup doesn't know always becomes **Incident**, never a narrower card.
- A warning that changes what the crew does, such as a wind change, a closure or a point outside Victoria, always shows, whatever the job type.
- No tactical advice: Sizeup says what the wind and roads are, not which way to approach (style guide).

### When there is no job type

A typed address, a dropped pin or a link with no event type opens the card as **Incident**. Under Where there's a row of outline buttons: Alarm, Structure, Grass or scrub, Rescue. Tapping one changes the card and fills that button with a tick. There's no separate picker screen: option C of the mockups is folded in here.

## Reading the job type (D14, agreed)

SAS pages carry the event type as a code in the same place on every page (Alex, 24 Dec 2026), with codes for alarms, structure fires, grass fires and the catch-all incident. Reading it changes what G5 promised: "only the location is kept" becomes "the location and the job type are kept".

What stays the same:

- It's read on the phone.
- It's never sent anywhere, and never written to storage beyond the card's own life, the same as the location.
- An automated test checks this, as N6's tests do for the page text.

As built: the codes ALAR, STRU, G&S or GRAS, RESC and INCI (with or without C1 or C3) and a few phrases such as "grass fire" and "road crash". Bare words that can be street names (Rescue Ave, Alarm Ct) are not read. Anything else opens as Incident with the type buttons.

To check before building: a sample of real pages for each code, so the mapping from codes to the table above is tested, and so are codes we haven't seen.

## In-app directions

Go becomes directions inside Sizeup:

- The route comes from the routing already on the phone (S16: Valhalla on Vicmap roads, times x 1.15), drawn with Ferrostar or similar.
- Going to Google Maps or Waze stays under More, and in the "Straight through to navigation" setting (N6).

This is its own piece of work (N9). It needs testing in a moving truck before it replaces the handoff. Until then, Go hands off to Google Maps as it does today.

## Not in this spec

- The PIP (B6).
- The four-tile layout (option B, parked).
- Sentences like "hydrant 100 m before the job, same side". These need checking against real corners and rural roads first, so until then the card says "60 m by road".
- Day mode (D12).

## Checks

- Every job type fits on one 390 x 844 screen in the style guide's sizes, with the longest real addresses in the pack.
- The More button is reachable on every card.
- An unknown code opens Incident.
- The job type never leaves the phone (D14).
- The existing automated checks of the card, rewritten for the new layout.
