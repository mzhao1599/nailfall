# Hosting Nailfall

Nailfall is a static site with no server code, no uploads and no outside requests: the recipe, the check, the clip
and the card are all made in the browser. `node tools/release.mjs` builds `dist/`. Upload `dist/` as is.
`bash tools/deploy.sh` publishes to GitHub Pages (repo `mzhao1599/nailfall`, branch `gh-pages`), served at
https://maxzhao.us/nailfall/.

## Releases

- Bump `VERSION` in `index.html` for every deploy. A VERSION that was already released with other bytes is refused
  (ledger: `tools/releases.json`, commit it with the release).
- `dist/index.html` is the only file that changes between releases. Every module of a release lives in
  `dist/r/<VERSION>/`, so a page opened on an older release keeps loading its own files.
- Build on top of the last deployed `dist/` so older `r/<V>/` folders stay.
- A new module must be added to `MODULES` in `index.html` (test/release.mjs checks).

## Headers

| Path | Header wanted | Why |
|---|---|---|
| `/`, `/index.html` | `Cache-Control: no-cache` | the switch to a new release |
| `/r/*` | `Cache-Control: public, max-age=31536000, immutable` | released files never change |

`release.mjs` writes these as `dist/_headers` and adds `.nojekyll`. Only some hosts read `_headers` (Netlify,
Cloudflare Pages). **GitHub Pages ignores it** and sends `Cache-Control: max-age=600` for every file, so there a new
release reaches a visitor within about 10 minutes, and `r/<VERSION>/` files are re-checked every 10 minutes instead
of cached for a year. They are still never mixed across releases, because each release has its own path.

## Local

- dev: `python3 tools/serve.py 8840` (no-cache on code, the `?v=` import map)
- release check: `node tools/release.mjs --out /tmp/nf-dist --ledger /tmp/nf-ledger.json && python3 tools/serve.py 8841 /tmp/nf-dist --prod`
  (a scratch `--ledger` keeps a test build from recording the VERSION in `tools/releases.json`)
- tests: `node test/kill.mjs k.json && node test/fuzz.mjs f.json && python3 test/verify.py k.json f.json`, `node test/release.mjs`
- `?og` turns the page into the 1200 x 630 social card. og.png: headless Chrome,
  `--window-size=1200,630 --force-device-scale-factor=1 --screenshot=og.png "http://127.0.0.1:8840/?og"`.
