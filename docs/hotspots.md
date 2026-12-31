# Satellite hotspots (N12)

Status: both steps built and on `main`, 25 Dec 2026, at Alex's word; not run on a phone. Asked for by Alex the same day, as another way to see where fires are while the fire areas wait on terms for the VicEmergency feed.

## What it is, and isn't

A hotspot is a spot a satellite saw as hot. Many together show roughly where a fire is burning. It is not a fire area or a warning area, it can be out of date, and it can be wrong: a hot roof, a flare or a planned burn shows the same way. Geoscience Australia says hotspots should not be used for safety-of-life decisions. So in Sizeup a hotspot is always shown as an estimate, with its age and the satellite, under the same "not a warning service" wording, and is never gone around by itself.

## Source

- **DEA Hotspots**, Geoscience Australia. Australia-wide, from Himawari-9 (every 10 minutes, about 2 km across), VIIRS on NOAA-20 and NOAA-21 (a few times a day, about 375 m) and MODIS (about 1 km). The service updates every 10 minutes; Himawari's are not published in real time.
- **Licence:** CC BY 4.0 on Geoscience Australia's product page, catalogue record and product description. The data.gov.au copy of the service says "not specified". Credit: "DEA Hotspots, Geoscience Australia (CC BY 4.0)". To confirm before the test group.
- **How it's read** (checked 25 Dec 2026): the WFS at `hotspots.dea.ga.gov.au/geoserver/wfs`, layer `public:hotspots_three_days`, as GeoJSON, with only the fields Sizeup uses: `latitude`, `longitude`, `satellite`, `sensor`, `product`, `start_dt` (UTC) and `accuracy` (such as "± 2km"). Filtered on the server to a box around Victoria with a margin into NSW and SA (latitude -39.3 to -33.8, longitude 140.8 to 150.1) and `hours_since_hotspot` under 12, at most 5,000.
- **Size:** on 25 Dec 2026, 12 hours over that box was 19 hotspots and 4.5 KB; three days was 1,842. A bad day could be thousands, so the cap and the 12 hours matter.
- **How late it is** (measured 25 Dec 2026 with `scripts/hotspot-delay.mjs`, over the 1,831 hotspots over Victoria in the feed's last three days): from the satellite seeing it to the feed having it, Himawari-9 about 20 minutes, Aqua (MODIS) about 25, NOAA-20 and NOAA-21 (VIIRS) 50 to 75. Earlier that day the newest over Victoria was 6 hours old only because none had been seen since: the feed was still loading hotspots elsewhere every few minutes. So an empty map can mean nothing seen, or a feed that has stopped.
- **Is the feed working:** with each read, one more small request (about 300 bytes) for the newest hotspot loaded anywhere in Australia. If that is over an hour old, Sizeup says the feed may have stopped, with the time, and flags nothing.

## What changes

1. **On the job map and the directions map:** each hotspot from the last 12 hours as a small magenta square under the pin, hydrant labels and boxes. Solid under 3 hours old, an outline from 3 to 12 hours. None on the small map.
   Closer in than zoom 11 (F45, 28 Dec 2026, `docs/mockups/f45-hotspots.html` (not in the public copy)), each is drawn instead as the square of ground its satellite pixel covered, see-through: VIIRS 375 m (the AFMOD product 750 m, though DEA labels it ± 0.375 km), MODIS 1 km, Himawari 2 km, from `sensor`, `product` and `accuracy`. Biggest underneath, so the sharper squares show on top. Tapped, it says which satellite saw heat in a square how big, and that the fire can be anywhere in it and smaller. Never a merged shape and never a brown fill, so it can't be taken for a fire's mapped area. With no size in the feed, it keeps the small square.
   Repeats are taken out when read: the same pass often comes from NASA's processing and Landgate's. One satellite and sensor, within 10 minutes, centres inside each other's pixel: one hotspot, the sharper pixel kept. This also lowers the counts on the Job page and the route warnings, which now count what was seen, not how many times it was sent.
2. **Flagged on the route,** like the CFA fires: hotspots within 1 km of the route ahead, near each other, make one warning, not one each. "Satellite hotspots 600 m off the road in 3 km", then "Estimate. Himawari-9, 40 min ago". Spoken once far out and once near. Go around it only on a tap. None within 300 m of the end of the route, which is most likely the job.
3. **Tapping one on the map** says what it is (step 2).
4. **Under More:** "Satellite hotspots near the job": how many within 5 km, the nearest with its distance and age, and the source with the time it was read and Geoscience Australia's words that hotspots are not for safety-of-life decisions.

## When it's read, and what leaves the phone

- Read every 10 minutes while a job, a deployment or Map is open and Sizeup is on the screen, one read for every screen. The last read is kept on the phone for 24 hours (D103), so opening a job shows it at once with its read time. If the last read is over 30 minutes old, nothing is flagged and More says how old it is.
- One request for the whole of Victoria: nothing about the job, the truck or where it is goes with it. Goes on the About screen.

## Words

- Route: "Satellite hotspots 600 m off the road in 3 km", "Estimate. Himawari-9, 40 min ago". One alone: "Satellite hotspot".
- Spoken: "Satellite hotspots 600 metres off the road in 3 kilometres."
- Tapped on the map: "Satellite hotspot. Estimate, within about 2 km. Himawari-9, 40 min ago."
- No advice: it says what the satellite saw, never what to do.

## Decided while building step 1

- The squares are 14 points across, a little smaller than the hydrant dots. Whether that reads at arm's length is for the phone run.
- More says "None seen within 5 km in the last 12 hours" when there are none, so an empty map is never mistaken for a feed that is down. A feed that has stopped gets its own warning, with the time it last loaded anything, and no squares.
- `scripts/hotspot-delay.mjs` measures the delay again, for a bad day.

## Decided while building step 2

- Hotspots within 1 km of each other along the route are one warning; its line under says the newest one's satellite and age.
- Go around it keeps off the route's nearest points to up to 10 hotspots in the group.
- A tap says what a hotspot is only on the job map. The directions map is for driving, and a tap there would be a distraction. A tapped hotspot has no Directions button: somewhere hot is not somewhere to go.

## Not included

- Fire edges or warning areas (VicEmergency feed).
- Hotspots older than 12 hours, or a history.
- Joining hotspots into a drawn area: that would look like a fire edge, which this is not.

## Building it

| Step | What | Done when |
| --- | --- | --- |
| 1 | Read the feed, with the check that it is working; hotspots on the job map and directions map; More | On a day with fires, the hotspots near a test point match the DEA Hotspots website |
| 2 | Flagged on the route, grouped, spoken | A route past hotspots says it once far out and once near, as one warning |

Only on a real phone: how many marks the map can draw smoothly on a bad day, and whether the marks read as estimates.
