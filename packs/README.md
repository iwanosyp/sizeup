# District packs

One offline pack per CFA district (roadmap N3 to N5, spike S17, decision D7): the
map, addresses, water points, routing and road access the app needs with no signal.

`closures.json` sits beside the packs but is not built here: the Worker (`../worker`) rewrites it every two minutes from DTP's feed.

```
python build.py 07 out/d07 --pmtiles /path/to/go-pmtiles   # one district
python build.py index ../app/assets                         # the district list the app carries
python build.py testarea BOX OUTDIR                         # water, routing, roads and topo for a box (not used by the app)
```

Needs Python 3 with `shapely`, `ijson`, `osmium`, `pyvalhalla`, `numpy`, `Pillow` and `pmtiles`, `go-pmtiles` (`go install github.com/protomaps/go-pmtiles@latest`), `tippecanoe` (`apt install tippecanoe`),
and access to `build.protomaps.com`, `opendata.maps.vic.gov.au`, `elevation-tiles-prod.s3.amazonaws.com` and `opendata.transport.vic.gov.au` (DTP's statewide speed zones, 477 MB, downloaded once; pass `--zones-dir` to share it between districts). A district takes
from a few minutes to over an hour, most of it downloading Vicmap Address.

## What goes on the pack host

`out/dNN/upload/` holds everything for one district, in one flat folder:

| File | What |
| --- | --- |
| `dNN-manifest.json` | District, version, built date, sources; each file's size, SHA-256 and name |
| `dNN-basemap.<sha12>.pmtiles` | Protomaps basemap cut to the district plus 500 m, to zoom 15 |
| `dNN-addresses.<sha12>.sqlite` | Vicmap Address, roads and localities for the district plus 1 km (format: `spikes/s10-locating/build_pack.py`) |
| `dNN-water.<sha12>.sqlite` | Vicmap Hydro hydrants, tanks and dams for the district plus 20 km (D116) (format: `water_routing.py`) |
| `dNN-routing.<sha12>.tar` | Valhalla routing tiles from Vicmap Transport roads and DTP Speed Zones, district plus 25 km, always further than the water (as spike S11; D116). Each roundabout Vicmap marks with only a point becomes a small one-way ring, and a drawn ring counts only with such a point, or when it is as good as a circle (D114) |
| `dNN-roads.<sha12>.sqlite` | Vicmap Transport road access for the card (class, sealed, seasonal dates, fords, load and height limits), gates and barriers, district plus 1 km (format: `water_routing.py roads()`) |
| `dNN-topo.<sha12>.pmtiles` | Vector tiles zoom 10 to 14 for the district plus 1 km (`topo.py`): layer `contours`, Vicmap Elevation 10 and 20 m contours (`ele`, `major` every 50 m) and the 1 m LiDAR contours where Vicmap has them (`fine`, `dep` for depressions; mostly towns, so few inside CFA districts); layer `tracks`, Vicmap Transport unsealed minor roads and tracks, 4WD tracks and trails (`kind`, `name`, `seasonal`) |

Directions across districts (D78) are one more file for all of Victoria, apart from the districts:

| File | What |
| --- | --- |
| `vic-routing-manifest.json` | Version, built date, sources; the file's size, SHA-256 and name |
| `vic-routing.<sha12>.tar` | Valhalla routing tiles for every road in all 21 districts' builds, each once (about 210 MB) |

`python state_routing.py out/vic --zones-dir DIR` builds it from the roads the district builds saved in `out/dNN/work/`, so build the districts first; `bash upload_routing.sh` uploads it, manifest last, and checks it by download. `weekly.sh` rebuilds it after a run of all 21 districts (below). Once it is on a phone, every route and the water list's driving times use it.

Upload the data files first and the manifest last. Files are named by their
checksum, so a phone that read the old manifest still downloads the old files whole.
Delete old files a month after a new pack is up.

The app asks `<host>/dNN-manifest.json`, downloads the files that changed to a
temporary name, checks size and SHA-256, swaps them in and writes its own copy of
the manifest last. An interrupted or bad download leaves the old pack in use.

## Power lines

`python power.py ../app/assets/power.json` writes the power lines of 66 kV and up in and about 20 km round Victoria, about 690 lines, 0.36 MB (D93), from Geoscience Australia's Electricity Infrastructure, Power Lines layer, on its ArcGIS server. Carried in the app and committed, like the places. Run it again now and then: Geoscience Australia changes it as needed. It stops without writing if fewer than 500 lines come back. Credit: © Commonwealth of Australia (Geoscience Australia) (CC BY 4.0).

## Named places

`python places.py ../app/assets/places.json` writes the fire, police, ambulance and SES stations, hospitals, schools, halls and council offices for all of Victoria, about 8,000 places, 0.6 MB (D61). They are carried in the app and committed, so every district has them with nothing downloaded. It reads Vicmap Features of Interest from Vicmap's ArcGIS copy, the same data as the WFS, which is often slow. It stops without writing if fewer than 1,100 fire stations come back.

## Hosting

D7 and D32: packs go in the `sizeup-maps` R2 bucket on the Sizeup Cloudflare account,
served at `https://maps.sizeup.au`, the app's default (`PACKS_URL` in `app/src/packs.ts`).
Closures are in a separate bucket, `sizeup-live`, at `https://live.sizeup.au`. The app's
"Pack host" field on Offline maps overrides both, for testing with any static HTTPS host.

To upload one district (the deploy token reaches the Sizeup account only): `bash upload.sh NN`.
It puts every file of `out/dNN/upload/`, the manifest last, retrying when R2 answers 429, then
downloads each file again and checks its size and SHA-256.

## The aerial photo (N26)

`python aerial.py copy 07 14 15 06` copies Vicmap's photo for Satellite once, shrunk, to `aerial/2026/squares/` on `sizeup-maps`: 427 files of about 15 to 20 MB, zoom 14 to 17. District 7 and the three that border it only, until there is a need for more (D92; all of Victoria is about 4,000 files and 5 days). It asks Vicmap four tiles at a time, stops if Vicmap refuses or slows, and carries on where it stopped (`left` shows what is still to go). Run one copy at a time. `publish 07` then makes the zoom 8 to 13 photo, adds it to the district's pack and names the photo in its manifest; it won't run until every square is up and the photo Worker (`worker/README.md`) answers. Phones ask that Worker for one tile at a time. The weekly build keeps a pack's photo as it is.

## The weekly build

D40: `bash packs/weekly.sh` in a fresh cloud session, started by the scheduled task "Sizeup weekly map build", Sundays at 10:45 pm Melbourne time (D120), first on 3 Jan 2027.
For each district it fetches the manifest on `maps.sizeup.au`, keeps that district's basemap and
topo (checked by hash: they change rarely and take hours), rebuilds addresses, water, roads and
routing from Vicmap, and uploads only a district whose files changed, so phones don't fetch the
same thing twice. Three districts are built at once (`JOBS`), about 4 GB of memory each. What they need
from Vicmap's roads and water is fetched first, once, in squares kept in `~/sizeup-weekly/cells` for
12 hours, so a run that stopped can be started again without asking for it all twice. A district that fails keeps last week's files, since nothing of it is uploaded.
It sets up its own tools in `~/sizeup-weekly` the first time, and writes one line per district to
`~/sizeup-weekly/weekly.log`; it ends with an error if any district failed.

After a run of all 21 it rebuilds the statewide routing file (D78) too. Each district's build leaves a
slim copy of its roads in `~/sizeup-weekly/roads` (about 1 GB for all 21) before the district is
deleted; once all 21 are there, `state_routing.py --roads-dir` merges them and builds the file, about
3 minutes. The manifest's `input` is the hash of the merged roads, the speed zones and the roundabout points: if it matches
the one on `maps.sizeup.au`, nothing is uploaded and phones don't fetch 210 MB again; otherwise
`upload_routing.sh` uploads it. It takes in roads up to 25 km past the border too, about 4% of them (55,000 of 1.28 million, 31 Dec 2026), which is why it went from 216 to about 229 MB with D116. One `vic routing` line goes to the log. A run of only some districts
leaves it as it is, and a district that failed means no statewide build that week.

**If it stops:** a run of all 21 with nothing failed leaves `weekly-ok.json` on `maps.sizeup.au`. A rule on the
bucket, for that name only, deletes it after 8 days, and a Better Stack monitor emails when it isn't there. So a
run that fails, or never starts, is heard about within about two days of when it was due. All 10 free heartbeats are in use, so it isn't one of those.
**Not set up yet:** the rule and the monitor go on after the first full run that uploads, as before that they would only raise a false alarm.

- `bash packs/weekly.sh 07 14`: only those districts.
- `DRY=1`: build and compare, upload nothing, keep the files.
- `python state.py OUT` joins the districts' zoomed-out tiles into the map of the whole state carried in the app (`app/README.md`, Build). After a `FULL=1` run of every district, build it again.
- `FULL=1`: rebuild the basemap and topo too, for a new Protomaps build or new contours.

Every upload leaves the old hashed files in the bucket; deleting the ones no manifest names is by
hand for now. Vicmap's WFS sometimes answers every request with 504 for hours (26 Dec 2026): a
district that fails that way is just tried again the next week.

District 14 (and any district reaching into Melbourne) has hundreds of thousands of 1 m LiDAR contours, and Vicmap's paging gave out on them after two hours (26 Dec 2026). Build those with `--no-fine` (districts 8, 12, 13 and 14 on 26 Dec; `weekly.sh` does it for them). Its address download also takes about an hour, as its box holds 2.5 million addresses.

Cloudflare refuses Python's default user agent (`Python-urllib`) with 403; curl, Android's downloader and no user agent at all are served. To check an upload, download with curl.

## Licences

Map: © OpenStreetMap contributors (ODbL), Protomaps. Addresses, roads, localities and
district boundaries, water points and roads: Vicmap, © State of Victoria (CC BY 4.0). Speed zones: Department of Transport and Planning (CC BY 4.0). Contours and tracks: Vicmap Elevation and Vicmap Transport, © State of Victoria (CC BY 4.0). The hydrant points are in Vicmap Hydro - Water Structure Point, listed CC BY 4.0 on DataVic (decision D10). Named places, carried in the app rather than the packs (`places.py`, D61): Vicmap Features of Interest, © State of Victoria (DEECA) (CC BY 4.0).
