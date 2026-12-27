# District packs

One offline pack per CFA district (roadmap N3 to N5, spike S17, decision D7): the
map, addresses, water points, routing and road access the app needs with no signal.

`closures.json` sits beside the packs but is not built here: the Worker (`../worker`) rewrites it every two minutes from DTP's feed.

```
python build.py 07 out/d07 --pmtiles /path/to/go-pmtiles   # one district
python build.py index ../app/assets                         # the district list the app carries
python build.py testarea BOX OUTDIR                         # water, routing, roads and topo for the app's built-in test area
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
| `dNN-water.<sha12>.sqlite` | Vicmap Hydro hydrants, tanks and dams for the district plus 1 km (format: `water_routing.py`) |
| `dNN-routing.<sha12>.tar` | Valhalla routing tiles from Vicmap Transport roads and DTP Speed Zones, district plus 5 km (as spike S11) |
| `dNN-roads.<sha12>.sqlite` | Vicmap Transport road access for the card (class, sealed, seasonal dates, fords, load and height limits), gates and barriers, district plus 1 km (format: `water_routing.py roads()`) |
| `dNN-topo.<sha12>.pmtiles` | Vector tiles zoom 10 to 14 for the district plus 1 km (`topo.py`): layer `contours`, Vicmap Elevation 10 and 20 m contours (`ele`, `major` every 50 m) and the 1 m LiDAR contours where Vicmap has them (`fine`, `dep` for depressions; mostly towns, so few inside CFA districts); layer `tracks`, Vicmap Transport unsealed minor roads and tracks, 4WD tracks and trails (`kind`, `name`, `seasonal`) |

Upload the data files first and the manifest last. Files are named by their
checksum, so a phone that read the old manifest still downloads the old files whole.
Delete old files a month after a new pack is up.

The app asks `<host>/dNN-manifest.json`, downloads the files that changed to a
temporary name, checks size and SHA-256, swaps them in and writes its own copy of
the manifest last. An interrupted or bad download leaves the old pack in use.

## Hosting

D7 and D32: packs go in the `sizeup-maps` R2 bucket on the Sizeup Cloudflare account,
served at `https://maps.sizeup.au`, the app's default (`PACKS_URL` in `app/src/packs.ts`).
Closures are in a separate bucket, `sizeup-live`, at `https://live.sizeup.au`. The app's
"Pack host" field on Offline maps overrides both, for testing with any static HTTPS host.

To upload one district (the deploy token reaches the Sizeup account only): `bash upload.sh NN`.
It puts every file of `out/dNN/upload/`, the manifest last, retrying when R2 answers 429, then
downloads each file again and checks its size and SHA-256.

## The weekly build

D40: `bash packs/weekly.sh` in a fresh cloud session, started each week by a scheduled task.
For each district it fetches the manifest on `maps.sizeup.au`, keeps that district's basemap and
topo (checked by hash: they change rarely and take hours), rebuilds addresses, water, roads and
routing from Vicmap, and uploads only a district whose files changed, so phones don't fetch the
same thing twice. A district that fails keeps last week's files, since nothing of it is uploaded.
It sets up its own tools in `~/sizeup-weekly` the first time, and writes one line per district to
`~/sizeup-weekly/weekly.log`; it ends with an error if any district failed.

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
district boundaries, water points and roads: Vicmap, © State of Victoria (CC BY 4.0). Speed zones: Department of Transport and Planning (CC BY 4.0). Contours and tracks: Vicmap Elevation and Vicmap Transport, © State of Victoria (CC BY 4.0). The hydrant points are in Vicmap Hydro - Water Structure Point, listed CC BY 4.0 on DataVic (decision D10).
