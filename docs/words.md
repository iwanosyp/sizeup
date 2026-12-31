# Words: the standard

How Sizeup writes, on every screen, spoken direction, web page and store listing. Agreed by Alex, 30 Dec 2026. `node scripts/words-check.mjs` checks what a script can.

**Who reads it:** a crew member in a moving truck, a second or two at a time. On the website and the privacy page, a member at home. Neither should have to read a sentence twice.

## The rules

1. **Say the thing first, then the detail.** "Road closed in 500 m, High Street", not "On High Street there is a closure".
2. **One idea to a sentence.** Aim for 15 words or fewer. The most is 20 on a screen, and 25 on the website, the privacy page and Sources.
3. **Use a whole sentence when explaining.** Short labels are fine on a row ("Hydrant, 650 m by road"). A paragraph of clipped phrases isn't.
4. **Use everyday words.** If a member wouldn't say it in the truck, find another word. How Sizeup is built never shows: no packs, hosts, feeds or checksums.
5. **Say who does what.** "Sizeup keeps your marks on this phone", not "Marks are kept".
6. **One name for one thing**, everywhere. The list is below.
7. **Say an abbreviation in full the first time** on a page: "Department of Transport and Planning (DTP)". CFA, VicEmergency, GPS and km/h are fine alone.
8. **When something fails, say what failed, then what to do.** Never show a code or the phone's own error.
9. **Never let missing look like none.** "Couldn't load warnings", not "No warnings". "No hydrants in the data", not "No hydrants".
10. **Facts, not advice.** No tactics, and nothing that suggests a place is safe.

Shorter never means leaving out a fact in "What has to stay". If a sentence is too long, split it.

## One name for one thing

| Write | Not | Why |
| --- | --- | --- |
| map, offline map, district map | pack, district pack | "Pack" is our word for the file |
| the map server, or just "Check your signal" | pack host | |
| suburb, or suburb or town | locality | |
| pager message | page text, page details | "Page" also means a web page and a screen in the app |
| loading, couldn't load, loaded 14:02 | not read, last read, read 14:02 | "Read" looks like something the crew did (N28) |
| VicEmergency, CFA | the feed | Name who it is from |
| from. Use "through" when one passes on another's: "CFA, through VicEmergency" | via, by way of | |
| directions for all of Victoria | routing file | |
| wind dot | wind box | It changed (D75) |
| Contours and tracks | Topo | The same name in the app and on the website (W26) |
| avoid. On a limit the route went round: "Route avoids: load limit 10 t, Creek Road" | keep off, kept off | "Kept off" reads as if the crew was |
| finish a job, finish a deployment | end | "Delete" when nothing is kept |
| move the pin, place the pin | edit job, move the point, nudge, place the job, place it | N28, U10. "Pick on the map" stays for choosing a place before there is a pin |
| in a straight line, by road | straight line, as the crow flies | |
| couldn't, can't, doesn't | could not, cannot, does not | One voice. The store listing's legal line is the exception |

## Set forms

| For | Write |
| --- | --- |
| Loading | Loading hydrants |
| Couldn't load | Couldn't load the forecast. Check your signal. |
| Old | Forecast is 4 h old |
| None found | No hydrants in the data within 30 km |
| An estimate | Estimated point. Check it on the map. |
| Asking before something is lost | Delete this deployment? Its map and timeline are deleted from this phone. This can't be undone. |
| A button | A verb and its thing: Finish job, Download District 7. The safe one first |
| Source and time | Forecast, 14:48, 6 min ago |

## Spelling, numbers and marks

- Australian spelling. Sentence case. 24-hour time.
- A space before the unit: 650 m, 1.4 km, 35 km/h, 5 t. Metres under 1 km.
- No em dashes, exclamation marks, emoji or slogans. Three full stops for "...".
- One pair of brackets in a sentence at most. No semicolons on a screen.

## What has to stay

These can be reworded only with care, and never dropped. The check fails if one goes (`MUST` in `scripts/words-check.mjs`).

- "For warnings, check VicEmergency.", and that warnings can be late or missing (D68).
- Check before you rely on it, and what directions don't know: traffic, turn bans, every closed road.
- "Unverified", and that nobody has checked it, for every tank and dam (D8).
- Council closures may be missing (D81).
- Geoscience Australia's limit on using hotspots for safety-of-life decisions.
- Each licence credit, in its owner's form: OpenStreetMap, Vicmap, DTP, Open-Meteo, Geoscience Australia, CFA, VicEmergency.
- What leaves the phone, to whom, and that the area is rounded to about 10 km (G5).
- Not from CFA or EMV, and doesn't represent a government, on the website and the store listing (G3).

VicEmergency's, CFA's and DTP's own words are never changed. These rules are for ours.

## The check

`node scripts/words-check.mjs` is part of `node scripts/check.mjs`. It reads the app, the website, the store listing and the location question, and looks for long sentences, the words above, dashes, exclamation marks, emoji, raw errors and American spelling. It also looks for what has to stay.

What broke a rule before the rules came in was kept in `scripts/words-known.json`. All of it is fixed (31 Dec 2026), so the list is empty and should stay that way:

- A new sentence that breaks a rule fails.
- A sentence on the list that is edited has to follow the rules.
- One that is fixed has to come off: `node scripts/words-check.mjs --tidy`.
- Adding a line by hand needs a reason in the commit.

A script can't tell whether a sentence is clear, or true. Before new words go in, read them aloud once. Then check they still match what the app does: most of the serious finds in the first review were true when written.

The sentence limits follow the Australian Government Style Manual: [15 words on average, 25 at most](https://www.stylemanual.gov.au/writing-and-designing-content/clear-language-and-writing-style/sentences), for a [year 7 reader](https://www.stylemanual.gov.au/accessible-and-inclusive-content/literacy-and-access). The 20 for a screen is ours.
