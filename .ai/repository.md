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
- The browser client runs from `build/web` on `http://localhost:8001` against
  the local Worker; the token is in `localStorage['birds.token']`.
- `learn-web-serve` uses `learn/tools/serve_web.py` and sends
  `Cache-Control: no-store`.

## Data contract

- `data/out/israel_birds_final.json` — 565 species: `latin`, `genus`,
  `epithet`, `english`, `family`, `family_order`, `family_he`, `order`,
  `status`, `hebrew`, `flags`.
- `data/out/etymology.json` — `elements`, `splits`, `whole_names`, `themes`.
- The pipeline validates coverage and reassembly before installing.

## Build

```sh
cmake --preset default
cmake --build build
cmake --build build --target data-build
cmake --build build --target data-install
cmake --build build --target data-test
cmake --build build --target book-build
cmake --build build --target book-one-file
cmake --build build --target book-install
cmake --build build --target learn-test
cmake --build build --target learn-worker-build
cmake --build build --target learn-worker-test
cmake --build build --target learn-worker-serve
cmake --build build --target learn-worker-deploy
cmake --build build --target learn-worker-users-deploy-local
cmake --build build --target learn-worker-users-deploy-remote
cmake --build build --target learn-run
cmake --build build --target learn-web-build
cmake --build build --target learn-web-test
cmake --build build --target learn-web-illustrations
cmake --build build --target learn-web-illustrations-deploy-local
cmake --build build --target learn-web-illustrations-deploy-remote
cmake --build build --target learn-web-token
cmake --build build --target learn-web-serve
cmake --workflow --preset site        # GitHub Pages artifact: build/site/web
```

Workflows: `cmake --workflow --preset data|book`; help:
`cmake --build --preset help`. CMake is the only build interface.

## Status (2026-12-27)

- **Book:** builds and installs; specification in `book-reference.md`.
- **Worker:** implemented; 116 Node tests. The v2 Worker and the v2
  `users.json` are deployed (2026-12-03); remote logins work.
- **Python CLI:** 107 tests (3 live Worker tests skip unless configured). It
  targets the removed session routes and is intentionally broken until a later
  pass; the per-card commands and card runs are removed.
- **Browser (desktop):** implemented over the shared core in
  `learn/web/src/shared/`: shell, login and sign-out, L/E/R/C/F cards, search
  results/panel, session creation and the session drawer, Worker-owned window
  timeline (check/advance), redo, completed-session restart, per-card drafts
  across E/R/C/F, and the Guide modal rendered from `USER-MANUAL.md`. Shared
  core has 19 Node tests (`learn-web-test`). Root `index.html` selects
  `desktop.html` or `mobile.html` at load.
- **Browser (mobile):** separate view client in `learn/web/src/mobile/` over
  the same shared core: login, compact session bar, Learn/Search tabs, mobile
  L/E/R/C/F faces (top illustration plate, touch C scaffold input), pinned
  foot, drawer, guide, credit, search result rows and the selected-bird
  bottom sheet, touch-target/keyboard/viewport polish. Pending: real-phone
  validation, settings, reader and non-session series
  (`learn-mobile-ui.md`).
- **Illustrations:** 565/565 generated and deployed to local and remote R2;
  the public media route is live in the deployed Worker.
- Work: `TODO.md`.
