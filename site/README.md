# sizeup.au

The website (AR3, N18, N20): the front page, get the app, how it works, privacy, security, report a problem,
help, what's new, who makes it, and sources and licences (at `/data`, where the store listing points). Plain HTML, one stylesheet and two small scripts, for the sample
job and the row of app screens. Nothing loads from other sites, no cookies, no analytics, and Workers Logs off.

- `pages.mjs`: the words. Privacy and sources come from `app/src/policy.ts` and `app/src/sources.ts`,
  so a change there changes the site at the next deploy.
- `whats-new.json`: What's new, by date, and what is waiting for the next release. How it is kept: Releasing in `../web/README.md`.
- `static/screens/`: the app's screens on the front page, made by `app/web/site-screens.mjs` from a browser build. Run it again when
  one of those screens changes. The job is a public hall, the wind is made up, and no real incident is shown.
- `config.mjs`: the contact address, the policy's date and the store links.
- `build.mjs`: writes `dist/`. `--live` refuses while something is unsettled; `--preview` writes one
  file to look at first.
- `index.mjs`, `serve.mjs`: the small Worker that carries the pages. Cloudflare's static-assets
  upload, and Pages, sign each request with their own short key, which the cloud sessions'
  credential proxy overwrites, so those uploads fail with 401 from here (26 Dec 2026).

```sh
cd app && npm ci && cd ../worker && npm ci       # once: the fonts, and wrangler
cd ../site && npm test
npm run deploy                                   # the live build, then the Sizeup account only
```

In a cloud session, set `CLOUDFLARE_API_TOKEN=placeholder` first: Wrangler won't start without one,
and the proxy puts in the real one. `Cache-Control: no-transform` stops Cloudflare adding its
analytics script to the pages; keep it, because the policy says there are no analytics.

Run it from this folder. `wrangler pages project create` in `worker/` deploys the closures
Worker under the new name instead (wrangler 4.177, 26 Dec 2026): don't.
