# Repository

## Layout

```text
birds/
  .ai/                 current context (start at README.md)
  TODO.md              actionable work
  CMakeLists.txt       build entry point
  CMakePresets.json    Ninja presets and workflows
  build/               disposable artifacts
  data/src, in, out    pipeline, sources, committed contract
  book/src, data, out  builders, text/assets, PDFs (ignored)
  learn/
    src/trainer/       Python CLI: foundation/, cards/, cli.py
    src/tests/         Python tests
    cloudflare/        Worker: core, /app, trainer modules, Node tests
    design/            browser UI mocks
    web/               browser clients: src/shared core, src/desktop view, assets, tests
    tools/             provisioning, dev token, illustrations, user guide, favicon, dev server
    USER-MANUAL.md     user-facing manual
```

- `data/out` is the committed consumer contract; `book/` and `learn/` read only
  it. `build/` is disposable. `learn/` has no out directory.
- Progress lives in private R2 behind the Worker; there is no local store.
- The local browser runs from `build/web` on `http://localhost:8001` against
  the local Worker; the token is in `localStorage['birds.token']`.
  `learn-web-serve` sends `Cache-Control: no-store`.

## Data contract

- `data/out/israel_birds_final.json` — 565 species: `latin`, `genus`,
  `epithet`, `english`, `family`, `family_order`, `family_he`, `order`,
  `status`, `hebrew`, `flags`.
- `data/out/etymology.json` — `elements`, `splits`, `whole_names`, `themes`.
- The pipeline validates coverage and reassembly before installing.

## Build

CMake is the only build interface. Configure once with `cmake --preset
default`, build with `cmake --build build`, and use
`cmake --build build --target <target>` or
`cmake --build --preset help` for the target list.

- Data/book targets: `data-build`, `data-install`, `data-test`, `book-build`,
  `book-one-file`, `book-install`; workflows `data`, `book`.
- Learn/Worker: `learn-test`, `learn-run`, `learn-worker-build`,
  `learn-worker-test`, `learn-worker-serve`, `learn-worker-deploy`,
  `learn-worker-users-deploy-local`, `learn-worker-users-deploy-remote`.
- Browser: `learn-web-build`, `learn-web-test`, `learn-web-serve`,
  `learn-web-token`, `learn-web-illustrations`,
  `learn-web-illustrations-deploy-local`,
  `learn-web-illustrations-deploy-remote`.
- GitHub Pages: `cmake --workflow --preset site` builds `build/site/web` with
  the deployed Worker URL; local builds keep `http://localhost:8787`.
- `learn-web-build` stages `build/web`, rewrites the `birds-api` meta tag in
  `desktop.html` and `mobile.html` (not the root selector), renders
  `USER-MANUAL.md` to `user-guide.html`, and generates
  `assets/icons/favicon-{16,32,48}.png` plus `apple-touch-icon.png` from
  `book/data/assets/logo_circle.png` via `learn/tools/build_favicon.py`
  (requires Pillow; installed in the Pages workflow).

## Status (2026-12-27)

- **Book:** builds and installs; specification in `book-reference.md`.
- **Worker:** implemented; 117 Node tests. The v2 Worker and v2 `users.json`
  are deployed (2026-12-03) at `https://birds-progress.regevran.workers.dev`;
  remote logins work. Design: `learn-cloudflare.md`; endpoints:
  `learn/WORKER-API.md`.
- **Python tests / CLI:** `learn-test` has 110 tests (3 live Worker tests skip
  unless configured). The CLI still targets removed session routes and is
  intentionally broken until a later pass.
- **Browser (desktop):** implemented over the shared core: shell, login/sign-
  out, L/E/R/C/F cards, search results/panel, session creation, drawer,
  Worker-owned window timeline, redo, restart, drafts and the Guide modal.
  Shared core has 20 Node tests (`learn-web-test`); root `index.html` selects
  desktop or mobile.
- **Browser (mobile):** separate view client over the same core: compact
  session bar, Learn/Search tabs, mobile faces, pinned foot, drawer, guide,
  credit, search rows and selected-bird bottom sheet, touch/keyboard polish.
  Pending: real-phone validation, settings, reader and non-session series
  (`learn-mobile-ui.md`).
- **Deployed client:** `https://regevran.github.io/birds/`.
- **Illustrations:** 565/565 generated and deployed to local and remote R2;
  the public media route is live in the deployed Worker.
- **Deferred proposal:** card distribution in `learn-card-distribution.md`.
- Work: `TODO.md`.
