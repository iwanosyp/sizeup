# Google Play listing

Draft, 26 Dec 2026, for Alex to paste into Play Console. Not submitted. A test checks the lengths. Change the words here first, then in Play.

## App name (30 characters at most)

```text
Sizeup: directions and water
```

## Short description (80 at most)

```text
Directions, hydrants, wind and road issues for CFA members.
```

## Full description (4,000 at most)

```text
Sizeup is a free app for CFA members on the way to a job in Victoria. Put in the address and one screen shows the way there, the nearest hydrants, the wind and the road issues. It keeps working without signal.

Sizeup is not from CFA or EMV, and they have not checked it. It does not represent any government or emergency service. For warnings, check VicEmergency. In an emergency, call 000.

WHAT IT SHOWS

- Directions: turn by turn, spoken, and worked out on your phone. Set your truck, and they avoid roads and bridges with a posted limit it is over.
- Water: the nearest hydrants by driving distance, with the date each was checked. Mapped tanks and dams are always marked Unverified.
- Wind: speed, gusts and direction, and any change forecast in the next 12 hours.
- Roads: closures, gates, low bridges, unsealed roads and seasonal closures near the job.
- Fires nearby: CFA's public incidents, with their time, and satellite hotspots shown as estimates.
- Contours and tracks, if you want them on the map.

WITHOUT SIGNAL

Download your CFA district on Wi-Fi first. The map, addresses, hydrants and directions then work with no signal. Wind, closures and incidents need signal, and Sizeup shows how old they are.

YOUR PRIVACY

The address, pager message and where you are stay on your phone, apart from a few things. No accounts, no ads, no tracking. For the forecast, the job's area is sent rounded to about 10 km. The full list of what leaves the phone is in the app and at sizeup.au/privacy.

CHECK BEFORE YOU RELY ON IT

The information can be wrong or out of date. A hydrant may be missing or not working. Directions don't know traffic, turn bans or every closed road. Sizeup gives information, not advice: the crew decides.

WHERE THE INFORMATION COMES FROM

- Addresses, hydrants, roads and contours: Vicmap, State of Victoria, https://www.data.vic.gov.au
- Road closures and speed zones: Department of Transport and Planning, https://opendata.transport.vic.gov.au
- Incidents: Country Fire Authority, https://www.cfa.vic.gov.au
- Satellite hotspots: Geoscience Australia, https://hotspots.dea.ga.gov.au
- Weather: Open-Meteo, https://open-meteo.com
- Map: OpenStreetMap contributors, https://www.openstreetmap.org/copyright

Each item in the app says its source and date. Licences are at sizeup.au/data.
```

## Settings

| Field | Answer |
| --- | --- |
| Developer name | Sizeup. Google can also show a personal account's legal name and country |
| Category | Maps and navigation |
| Contact email | `support@sizeup.au`, once it works |
| Website | `https://sizeup.au` |
| Privacy policy | `https://sizeup.au/privacy`, once live |
| Free or paid | Free. Play doesn't let a free app become paid later |
| Ads, purchases | None |
| Countries | Australia only |
| Audience | 18 and over |
| Sign-in for reviewers | None needed. Reviewers download a district in setup, such as District 7, then type an address in it, such as 12 High St, Drysdale |
| Government app | No. It uses public government data and says it doesn't represent a government: Play asks for that and the source links above |

## Data safety form (check each against Play's own wording)

| Question | Suggested answer | Why |
| --- | --- | --- |
| Location, approximate | Declare it: sent, for the app to work, not for ads | An area rounded to about 10 km goes to Open-Meteo. With a job open it is the job's area. On a deployment or on Map it can be the area the member is in. With Satellite on, the photo asked for can show roughly where the map is looking |
| Location, precise | Not collected | Used on the phone only |
| Personal details, messages, contacts | Not collected | The pager message is read on the phone. Google gets what was typed, or the job's address, only if the member taps to send it |
| App activity | Not collected | No analytics |
| Crash logs, and other app performance data | Collected, optional, for fixing faults. Not linked to the member, not shared | A short report after Sizeup closes by itself, with the phone's model (D107). It can be switched off in Settings |
| Encrypted on the way | Yes | Every request is HTTPS |
| Deleting data | Crash reports go from Sizeup's server after 90 days. Alert copies in Better Stack, Proton Mail and Slack can stay longer. Nothing in them says whose they are. Emails can be deleted on request | No accounts |

If a member taps Open in Google Maps, that hands the job's point or address to Google because they asked it to. Try Google Maps hands over what they typed. A Google Maps short link is read from Google too. All three are in the privacy policy (`app/src/policy.ts`).

## Pictures

| Picture | State |
| --- | --- |
| Icon, 512 square | `docs/store/icon-512.png` |
| Feature graphic, 1024 by 500 | `docs/store/feature.png` |
| Phone screenshots, at least 2 | **From a real phone, still to take.** Made-up jobs only, never a real one. Suggested: directions, the job map with hydrants, the Job page, the address list, Offline maps. No CFA or EMV logos in shot |
