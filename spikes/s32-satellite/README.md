# Spike S32: satellite photo test app

A throwaway Android app. What it is for, the phone steps and the results are in `docs/spikes/s32-satellite.md` (not in the public copy).

| File | What it is |
| --- | --- |
| `copy_tiles.py` | Copies the test patch from Vicmap, shrinks it and packs it (`pip install requests pillow pmtiles`) |
| `upload.py` | Puts it on `maps.sizeup.au` under `test/s32/`, or takes it off with `--delete` |
| `browser-check.cjs` | The same map in Chromium with a quick, slow, failing and dead photo host, counting blank ground |
| `app/` | The app (Expo) |

## Build

`app/assets/map/` is not committed: `wide.pmtiles` and `sharp.pmtiles` from `copy_tiles.py`, `state.pmtiles` from `packs/state.py`, District 7's `basemap.pmtiles` from its published pack, and `style.json`, `fonts/` and `sprites/` from the main app's `assets/map/`. Then, with the tools in `app/README.md`:

```sh
cd app && npm ci && npx expo prebuild -p android --no-install
cd android && ./gradlew assembleRelease
```

Imagery: State of Victoria (2026), D87. Map: © OpenStreetMap contributors (ODbL), Protomaps.
