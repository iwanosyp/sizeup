# Sizeup

A free app for CFA members. When a job comes in, one card shows the directions, the conditions,
the nearest water and any road issues. The maps, addresses, water points and routing are kept on
the phone, so it works with no signal. Android first, in Victoria. Site: https://sizeup.au

**Sizeup is unofficial.** It is not from CFA or EMV, and they have not checked it. **It is not a
warning service.** For warnings, use VicEmergency.

## What's here

| Folder | What |
| --- | --- |
| `app/` | The phone app: React Native with Expo, TypeScript (`app/README.md`) |
| `packs/` | Builds the offline district packs from Vicmap and OpenStreetMap (`packs/README.md`) |
| `worker/` | The Cloudflare Worker that writes the statewide road closures file (`worker/README.md`) |
| `site/` | `sizeup.au`: the site and the privacy policy |
| `examples/` | A small example for other map apps |
| `spikes/` | Throwaway experiments the design came from |
| `docs/` | Architecture, the style guide and design specs |

## Checks

```
(cd app && npm ci); (cd worker && npm ci)
(cd app && bash tools/test-maps.sh)   # District 7 for the browser checks, 70 MB; without it they say "not run"
node scripts/check.mjs
```

## Privacy

Job details, page text and where you are stay on the phone, unless you tap to send a job to Google Maps. A short Google Maps link is looked up with Google. No accounts, no ads, no analytics. If Sizeup closes by itself, it sends a short crash report with no job or place in it, unless that is switched off.
The full list of what leaves the phone is at https://sizeup.au/privacy and in `app/src/safety.ts`.
Security reports: support@sizeup.au.

## Licences

Code: MIT (`LICENSE`). Data, as the app credits it: maps © OpenStreetMap contributors (ODbL) and
Protomaps; addresses, water points, roads, contours and districts from Vicmap, © State of Victoria
(CC BY 4.0); speed zones and closures from the Department of Transport and Planning (CC BY 4.0);
weather from Open-Meteo (CC BY 4.0); hotspots from Geoscience Australia (DEA Hotspots). The font
is Gentium Book Plus (SIL Open Font Licence, `app/assets/fonts/GentiumBookPlus-OFL.txt`).

This is a copy of a private working repository, refreshed from time to time; some working notes
are not included, and are marked where the docs mention them.
