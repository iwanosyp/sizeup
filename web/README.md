# app.sizeup.au

The browser version (S28, L9, D43, D44), for invited testers until one real iPhone passes S28; then the sign-in comes off (D45): delete the Access application "Sizeup in the browser (testers)" in Zero Trust, or ask Claude to.

- **Sign-in:** Cloudflare Access on the Sizeup account, application "Sizeup in the browser (testers)",
  emailed one-time codes, sessions of 30 days. The policy "Invited testers" lists who may sign in; add a
  tester's email there in Zero Trust, Access, Applications. Nobody else gets past the sign-in page.
- **Serving:** the Worker `sizeup-app` (`worker.ts`) serves files from the R2 bucket `sizeup-app`. Pages
  and static-assets uploads don't work through the cloud sessions' proxy, R2 uploads do.
  Any address that isn't a file gets `index.html`; `index.html` and `sw.js` are never cached long.
- **Deploy:** `bash upload.sh DIR` puts a build in the bucket, `index.html` and `sw.js` last, then deletes files the build no longer has;
  `npx --prefix ../worker wrangler deploy` from this folder for the Worker. Sizeup's account only.
- **Now:** the trial build from `app/web/` (`app/web/README.md`), since 26 Dec 2026. Build it with
  `bash app/web/build.sh`, then `bash web/upload.sh app/web/dist`. `placeholder/` was the page before it.
- **Headers:** COOP and COEP, which the browser build's databases need; no long cache for `index.html` and `sw.js`.
