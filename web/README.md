# app.sizeup.au

The browser version (S28, L9, D43, D44), for invited testers until one real iPhone passes S28; then the sign-in comes off (D45): delete the Access application "Sizeup in the browser (testers)" in Zero Trust, or ask Claude to.

- **Sign-in:** Cloudflare Access on the Sizeup account, application "Sizeup in the browser (testers)",
  emailed one-time codes, sessions of 30 days. The policy "Invited testers" lists who may sign in; add a
  tester's email there in Zero Trust, Access, Applications. Nobody else gets past the sign-in page.
- **Serving:** the Worker `sizeup-app` (`worker.ts`) serves files from the R2 bucket `sizeup-app`. Pages
  and static-assets uploads don't work through the cloud sessions' proxy, R2 uploads do.
  Any address that isn't a file gets `index.html`; `index.html` and `sw.js` are never cached long.
- **Release first:** see Releasing below. `upload.sh` stops if What's new has no entry for the build.
- **Deploy:** `bash upload.sh DIR` puts a build in the bucket, `index.html` and `sw.js` last, then deletes files the build no longer has;
  `npx --prefix ../worker wrangler deploy` from this folder for the Worker. Sizeup's account only.
- **Now:** the trial build from `app/web/` (`app/web/README.md`), since 26 Dec 2026. Build it with
  `bash app/web/build.sh`, then `bash web/upload.sh app/web/dist`. `placeholder/` was the page before it.
- **Headers:** COOP and COEP, which the browser build's databases need; no long cache for `index.html` and `sw.js`.

## Releasing

Every build that goes out has its own version (D101), and What's new (`sizeup.au/new`) says what is in it. Its words are in `site/whats-new.json`.

1. **With each change:** if a member would notice it, add a line to `waiting`: `what`, a few words, and `text`, a sentence or two to `docs/words.md`. Say so if it is only in the browser, or only covers some districts. Leave out anything built but switched off.
2. **Before a build goes out,** from `main` with everything merged: `node scripts/whats-new.mjs release`. It picks the next version, puts it in the app, raises Android's build number by one, and moves the waiting lines under it. If nothing a member would notice changed, add `--small`. Read the entry through, then commit it all.
   - Something new moves the middle number, 0.2.0 to 0.3.0. Only fixes move the last, 0.2.0 to 0.2.1: start their `what` with "Fixed".
   - To choose the version, give it: `release 1.0.0`. 1.0.0 is for the first public release, when Alex says.
3. **Build and upload the app:** `bash app/web/build.sh`, then `bash web/upload.sh app/web/dist`, and the Worker if `worker.ts` changed.
4. **Deploy the website:** `npm run deploy` in `site/`, so What's new goes live with the app.
5. **An Android test build** from the same commit has the same version and needs no entry of its own. If it goes out before the browser version, do step 2 first. Before it goes to anyone, the Emulator check has to pass on the public copy of that commit (`app/README.md`).
6. **Refresh the public repository** (D42, D122): `node scripts/publish-public.mjs ../sizeup`, where `../sizeup` is an up to date clone of `iwanosyp/sizeup`. Commit there as it says and push `main`. GitHub then runs the full check, and the Emulator check if the app changed. If it stops because something private is named, fix that here first. A note under `docs/` stays private unless it is added to `PUBLIC` in that script.

`node scripts/whats-new.mjs` shows what is waiting. A cloud session has only recent history: `git fetch --unshallow` if it asks.
