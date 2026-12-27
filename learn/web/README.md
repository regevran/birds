# Browser clients

Static HTML/CSS/JS. They talk to the Worker and to nothing else: local or
remote by configuration, no offline mode, no sample data.

## Layout

- `index.html` — entry selector only: sends the browser to `desktop.html` or
  `mobile.html` at load (mobile at ≤ 820 px or a coarse pointer with short
  height; `?view=desktop|mobile` overrides).
- `desktop.html` — desktop client shell (loads `src/desktop/app.js`).
- `mobile.html` — mobile client shell.
- `src/shared/` — DOM-free behaviour used by every browser client: Worker
  API and token, session/window/draft/check logic, E/R/C/F card models,
  search, drawer ordering, formatting and bilingual copy.
- `src/desktop/` — desktop views and controllers.
- `src/mobile/` — mobile views and controllers over the same shared core
  (design in `../../.ai/learn-mobile-ui.md`).
- `assets/css/shared/palette.css` — palette tokens shared by both clients.
- `assets/css/desktop/` — desktop stylesheets; `assets/css/mobile/` — mobile
  stylesheets; `assets/illustrations.json` — illustrations manifest.
- `tests/` — Node tests for the shared core (`node --test`).

## Local run

1. Local Worker: `cmake --build build --target learn-worker-serve` (or
   `cd learn/cloudflare && npx wrangler dev`). It listens on `:8787`, uses the
   local `.dev.vars`, and reads `users.json` from the local R2 emulation; deploy
   it with `cmake --build build --target learn-worker-users-deploy-local`.
2. Sign in with an account from the local `users.json`. The browser shows the
   login screen when no token is stored; the token is kept in
   `localStorage['birds.token']`. The account name and `Sign out` sit in the
   session bar at the percentage end.
   For passwordless local work, `cmake --build build --target learn-web-token`
   signs a token with `.dev.vars` (`AUTH_SECRET`) and writes
   `build/web/dev-login.html`; open `http://localhost:8001/dev-login.html` to
   store it and enter the app. That page is a development credential: never
   deploy it. The manual token flow is in `../WORKER-API.md#get-a-token`.
3. Serve: `cmake --build build --target learn-web-serve`; it stages `build/web`
   and serves `http://localhost:8001` with `Cache-Control: no-store`, so a
   reload always picks up restaged files. The stage also renders
   `build/web/user-guide.html` from `../USER-MANUAL.md` for the Guide modal,
   which opens automatically just after login and closes with Esc.
4. API base: `learn-web-build` sets the `meta[name="birds-api"]` tag from
   `BIRDS_WEB_API` (default `http://localhost:8787`). The local Worker's
   `ALLOWED_ORIGINS` must include `http://localhost:8001` (see
   `.dev.vars.example`).
5. Podcast mark: the link in the dead space left of the card loads the
   `Closing on Birds` circular badge, Hebrew name included, directly from the
   portfolio site
   (`/personal_portfolio/assets/general/closing_on_birds_circle.png`), so the
   image lives in one place. It is never mirrored and shows only on windows
   wide enough to keep it clear of the card.
6. Browser tab icon: `learn-web-build` runs `learn/tools/build_favicon.py` on
   the existing `book/data/assets/logo_circle.png` Closing on Birds badge and
   writes 16/32/48 px transparent favicons plus a 180 px gold-backed
   `apple-touch-icon.png` under `build/web/assets/icons/`. `index.html`,
   `desktop.html` and `mobile.html` link them; no new image binary lives under
   `learn/web/`. The tool needs Pillow (`python3 -m pip install --user Pillow`);
   the Pages workflow installs it.
7. Illustrations: `cmake --build build --target learn-web-illustrations` then
   `cmake --build build --target learn-web-illustrations-deploy-local`. The
   client loads them from `<birds-api>/media/illustrations/<version>/...`; the
   `meta[name="birds-media-version"]` tag must match `asset_version` in
   `illustrations.json`.

## GitHub Pages

The client is published at `https://regevran.github.io/birds/` by
`.github/workflows/pages.yml` on a push to `main` (or a manual dispatch). The
workflow runs `cmake --workflow --preset site`, which configures a separate
`build/site` tree with
`BIRDS_WEB_API=https://birds-progress.regevran.workers.dev`, stages
`build/site/web`, tests the guide renderer, removes any local `dev-login.html`
and uploads the result as the Pages artifact.

Pages must use **GitHub Actions** as its source. The deployed Worker allows the
`https://regevran.github.io` origin. To rehearse the production staging locally:

```sh
cmake --workflow --preset site
# artifact: build/site/web
```

## Tests

```sh
cmake --build build --target learn-web-test
```

Runs `node --test` in `learn/web` over the shared core: scaffold layout and
key handling, near-miss alignment, E/R/F models, formatting, search
highlighting and drawer ordering. Staging keeps `tests/` and `package.json`
out of `build/web`.

## Scope

Desktop client over the shared core: session bar and context, login and
sign-out, designed L/E/R/C/F cards, fixed-centre look-ahead timeline, search
results and selected-bird panel, session creation, drawer, Guide modal and
completed-session restart. Illustrations load from the Worker's public media
route; a persistent footer carries the CC BY credit. The mobile client is a
separate view client over the same core: login, compact session bar, tabs,
mobile L/E/R/C/F faces, search rows with a selected-bird bottom sheet, drawer,
guide and credit.
