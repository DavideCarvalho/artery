# blood-docs

Documentation site + landing page for [Blood](https://blood-lang.org/) — *a stupidly fast language for building anything*.

The landing page follows the blood-lang.org look (red/black, Anton + IBM Plex Mono + Instrument Serif) and the "2027 — the year of the blood" reel. The docs cover the language guide cards vendored from the Blood binary (`blood guide`), plus the **built-in framework**: events are the core, and every module ships inside the framework emitting events anyone can read.

Live site: **https://davidecarvalho.github.io/blood-docs/**

## Stack

Zero runtime dependencies. Plain Node (>= 20) static generator, hand-written CSS/JS, self-hosted OFL fonts.

```
sync-content.mjs     sync guide cards + module READMEs from ../adonis-blood into content/
build.mjs            render content/ -> dist/ (landing, docs, search index, sitemap, llms.txt, 404)
serve.mjs            tiny local static server for dist/ (default port 4173)
content/             markdown sources + events-catalog.json (single source for the event explorer)
assets/              styles.css, site.js, fonts, SVG art, generated OG card (img/card.png)
og-card.html         source for the 1200x630 social card; re-render with headless Chrome
.github/workflows/   pages.yml — builds and deploys dist/ to GitHub Pages on push to main
```

## Commands

```sh
node sync-content.mjs   # pull guide cards (/tmp/blood/docs/guide or $BLOOD_SRC) and module READMEs
node build.mjs          # build dist/
node serve.mjs          # preview at http://127.0.0.1:4173/
```

`sync-content.mjs` expects a Blood checkout for the guide cards (default `/tmp/blood`, override with `BLOOD_SRC=/path/to/blood`). If the checkout is missing, the existing `content/guide/*.md` files are kept, so CI only runs `node build.mjs`.

`build.mjs` skips pages whose markdown is missing and warns; every built module page comes from `content/framework/modules/<id>.md`.

## Content model

- `content/guide/*.md` — the 13 language cards (`blood guide`), vendored from upstream Blood docs (CC-BY / Apache-2.0 per upstream).
- `content/framework/index.md`, `events.md`, `modules.md` — how the built-in framework and its event bus work. Markers `{{EVENT_CATALOG}}`, `{{MODULE_INDEX}}`, `{{MODULE_GROUPS}}`, `{{FRAMEWORK_DIAGRAM}}` are expanded at build time.
- `content/framework/modules/*.md` + `index.json` — one page per built-in module, synced from `../adonis-blood/packages/*/README.md`.
- `content/events-catalog.json` — the single source of truth for the event explorer on the landing page and the catalog table in `docs/events/`. Each module has a namespace `agora:<id>:<event>` and an event list with level (`info` / `warn` / `error`).

## Adding a framework module

1. Add an entry to `MODULE_SOURCES` in `sync-content.mjs` (folder, id, title, group, blurb, package name).
2. Add its events to `content/events-catalog.json` and payload/snippet entries to `PAYLOADS` / `SNIPPETS` in `assets/site.js`.
3. Write `packages/<folder>/README.md` in the port workspace and run `node sync-content.mjs && node build.mjs`.

## Social card

```sh
google-chrome --headless=new --no-sandbox --disable-gpu --hide-scrollbars \
  --window-size=1200,630 --screenshot=assets/img/card.png "file://$PWD/og-card.html"
```

## Deploy

Push to `main`. The workflow runs `node build.mjs` and deploys `dist/` with `actions/deploy-pages`. In the repo settings, Pages → Source must be set to **GitHub Actions** (already enabled for this repo). All URLs are relative, so the site works from any sub-path.

## License

Site code and prose: MIT. Guide cards and quoted upstream copy belong to the Blood project and their authors. Fonts are under the SIL Open Font License (see `assets/fonts/`).
