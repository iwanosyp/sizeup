# The browser build (S28, D44)

The same app as on the phone, built with Expo for the web and served at `app.sizeup.au` (`../../web/`).
`metro.config.js` swaps the parts that only exist on a phone for the ones here, for the web build only:

| On the phone | In the browser | File |
| --- | --- | --- |
| `@maplibre/maplibre-react-native` | maplibre-gl 6, with the same Map, Camera, GeoJSONSource, Layer, Marker and Images | `maplibre.tsx` |
| `expo-file-system` | Files as Blobs in IndexedDB; the list of files kept in memory so the sync calls work | `fileSystem.ts` |
| `expo-sqlite` files | expo-sqlite's web version, each database read into memory (the app only reads them) | `sqlite.ts` |
| `expo-location` | The browser's own location. A position that came through counts as allowed, since some browsers go on answering "prompt"; asks for the GPS, not a rough position; remembers that it was allowed, never where | `geolocation.ts` |
| `modules/sizeup-routing` | Valhalla 3.9.3 in WebAssembly (`../modules/sizeup-routing/web/`), one call at a time | `routing.ts` |
| The Back button (`BackHandler`) | The browser's Back, through one spare history entry: it closes what is open and asks before finishing a job, as on Android. A reload still loses the job, which is only ever in memory | `back.ts` |
| `modules/sizeup-intent` | A link such as `app.sizeup.au/?text=…`, read once | `intent.ts` |
| `modules/sizeup-crash` | The browser's name and version. The page's own errors, and a page the browser stopped, are noted in `../src/crashStore.ts` | `crash.ts` |

- **Start:** `App.tsx` opens storage and loads maplibre-gl, then starts the app. maplibre-gl and the routing
  engine are files of their own beside the app (`/maplibre/`, `/routing/`), not in the bundle.
- **Offline:** `sw.template.js` becomes `sw.js`, a service worker that keeps every file of the build. The rough
  map of the state is copied into storage the first time it is used, as on the phone. Districts download
  into storage from `maps.sizeup.au`, which allows `app.sizeup.au` to read it (R2 CORS, 26 Dec 2026).
- **Cross-origin isolated:** expo-sqlite's web version needs it, so `app.sizeup.au` sends COOP and COEP headers.
  Every outside service the app reads must allow it: maps, live and Open-Meteo do. CFA's feed doesn't, so the
  browser version reads the Worker's copy, `live.sizeup.au/incidents.json` (`incidentsStore.ts`, `../../worker/README.md`).
- **expo-sqlite fix:** its browser worker returned BLOBs as views that the next row overwrote, which put
  street-only addresses in the wrong place. `patch-expo-sqlite.mjs` copies them, on install and in the build.
- **More than one tab:** the same worker locked storage files that only one tab can hold, so a second Sizeup
  tab had no addresses, water or roads. The patch stops it opening them; the databases are in memory anyway.
- **Wi-Fi:** a browser can't tell Wi-Fi from mobile data, so a download always asks first, and the daily
  update on Wi-Fi doesn't run.

Home screen: `home-screen.py` adds the web app manifest, the 180, 192 and 512 px icons from
`assets/icon.png` and the iPhone's home-screen tags to the built `index.html`. On the home screen Safari
keeps the maps; in a tab it can clear them after about 7 days unused, so Offline maps says so in a tab.

Map updates: a browser can't say whether it is on Wi-Fi, so the daily check only looks, and the address
screen says "Map update ready: District 7 (52 MB). Get it in Offline maps." (`packStore.ts`).

Build: `bash web/build.sh [OUT]` from `app/` (default `web/dist`). Check: `node web/check.mjs` builds it and
runs made-up jobs in Chromium, on a District 7 it downloads through setup (`tools/test-maps.sh` first), online and offline, including a street-only address. It is part of
`node scripts/check.mjs`, and says "not run" where there is no Playwright, as on GitHub.
Deploy: `bash ../web/upload.sh web/dist` (`../web/README.md`).

Speed: `node web/speed.mjs [DIST] [slow]` times the maps as the speed review did (`../../`docs/speed-review-2026-12-30.md` (not in the public copy)`): stored, with the network off and the processor slowed 4 times, and with `slow` a first visit at 10 and 4 Mbps through one shared link. It also counts the maps built per job. For looking at, not a pass or fail, so it isn't in the check. `maplibre.tsx` records each map's times only when the speed check asks.

Tablets: `node web/tablets.mjs OUT` saves a picture of 36 screens at tablet sizes and lists controls that are
off the screen or small (N27, `docs/tablets.md` (not in the public copy)). It is for looking at, not a pass or fail, so it isn't in the check.

Not checked here: Safari, an iPhone, the home screen, two weeks unused, and location and voice while driving.
Those are S28's questions (`docs/site-and-browser-plan.md`).
