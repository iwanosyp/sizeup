# Directions for a fire truck (N11)

Status: built and on `main`, 25 Dec 2026; not run on a phone. Asked for by Alex the same day: directions that take in road closures and fires but mostly just flag them, since a fire truck can go where the public can't, and that keep off bridges too light for the truck.

## What changes

1. **The truck, in Settings.** Pick Light tanker, Medium tanker, Heavy tanker or Pumper, or Not set (the default). Each comes with a typical weight and height, marked as typical, which the member can change to what is on the truck's compliance plate. Kept on the phone only.
2. **Kept off by itself:** once the truck is set, a bridge or road with a load limit under the truck's weight, and a structure with a height limit under the truck's height plus 0.2 m. The route goes round it with no tap, and More says what it kept off. If there is no other way, the route stays and the warning says so: "No other way found".
3. **Flagged, not avoided:** closures, fires near the road, fords, gates, barriers, seasonal closures, and any limit that is not under the truck. As now: shown ahead and spoken, with Go around it when tapped.
4. **Fires near the road:** CFA incidents from CFA's public JSON feed, within 2 km of the route ahead, whatever size CFA gives (D82), and washaways within 500 m. Shown as a fact: "Grass fire 400 m off the road in 2 km", with CFA's own type, status and time under it. Not one within 300 m of the end of the route: that is most likely the job itself.

With no truck set, nothing is kept off by itself: every limit is flagged, as it is now.

## Typical trucks

Rough figures for a laden truck, for the member to check against the compliance plate. Estimates, to be checked by Alex against the brigade's own trucks.

| Truck | Weight | Height |
| --- | --- | --- |
| Light tanker | 8 t | 3.0 m |
| Medium tanker | 11 t | 3.2 m |
| Heavy tanker | 15 t | 3.4 m |
| Pumper | 16 t | 3.3 m |

## Fires: the CFA feed

- Source: `https://data.emergency.vic.gov.au/Show?pageId=getIncidentJSON`, CFA incidents across Victoria, about 10 KB, updated every minute. Points only, with type, status, size and time; it has no fire areas. Fire areas need the VicEmergency feed, which waits on terms for the VicEmergency feed.
- Used: incidents whose category is Fire or whose type is a fire (grass, scrub, forest, structure, non-structure), and not Safe. Others, such as medical assists, are left out.
- Asked for when directions start and every 2 minutes while they run, only while Sizeup is on the screen. Kept in memory only. If the last read is over 30 minutes old, no fires are flagged.
- What leaves the phone: one plain request for the whole state's feed. Nothing about the job, the truck or where it is goes with it. Goes on the About screen.
- Terms (D19): CFA's page says personal, non-commercial use, content not changed, with a link back to CFA. data.vic.gov.au lists the same feeds as CC BY. Settled 26 Dec 2026 (D34): the CC BY 4.0 licence CFA publishes on DataVic applies. CFA's own words for type and status are shown as they come, with "CFA" and the time, and More links back to CFA.

## Words

- Kept off, under More, On the way: "Kept off: load limit 10 t, Smith Road (truck 15 t)".
- No way round: "Load limit 10 t in 2 km", then "Too heavy for it (truck 15 t). No other way found."
- A fire: "Grass fire 400 m off the road in 2 km", then "CFA: GRASS, Under Control, 2:39 pm". Spoken: "Grass fire 400 metres off the road in 2 kilometres."
- Settings: "Your truck", with "Typical figures. Check them against the compliance plate."

No advice: it says what is there, never which way to go.

## Not included

- Fire areas and warning areas (VicEmergency feed).
- The truck's width, length or axle loads: Vicmap has load and height limits only.
- Telling the router a fire truck may use roads closed to the public: the pack's routing is for cars, and closures are only flagged anyway.

## Building it

| Step | What | Done when |
| --- | --- | --- |
| 1 | Truck in Settings; limits under it kept off by themselves; More says what was kept off | A route past a known light bridge goes round it on a phone |
| 2 | Fires from the CFA feed flagged on the route, and listed under More with the source | A fire near a test route shows, with CFA's time |

Decided while building:

- A limit the truck can't use is tried once: if no way round is found, the warning stays with "No other way found", and Go around it can still be tapped.
- It isn't spoken while the way round is being found, so a warning isn't said for a road the route is about to leave.
- Washaways (roads washed out) from the same feed are flagged too, the same way, as "Washaway on the road" or "Washaway 300 m off the road" (Alex, 25 Dec 2026).
- Only the directions read the CFA feed, not the job map, so it is read only once directions start.
- "Fires near the route" (since N13, "CFA incidents" in Sources and about) goes under More's sources with the time it was read, and a link to CFA's incidents page.

Only on a real phone and a drive: whether the way round is sensible, and how often limits in the data are wrong or missing.
