# Browser client

Static HTML/CSS/JS. It talks to the Worker and to nothing else: local or remote
by configuration, no offline mode, no sample data.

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
6. Illustrations: `cmake --build build --target learn-web-illustrations` then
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

## Scope

Now: session bar and context, the L card, the fixed-centre look-ahead timeline
(three completed cards, the focused card largest, three planned cards, text
and box sizes stepping down with distance at 20 · 15 · 11 · 9 px; fixed step
arrows; collapse to the monocular icon), search results (empty until typed;
the × button or Esc clears them), the selected-row panel, and thin functional
E/R/C/F answer forms that submit the real Worker answer shapes (unstyled,
design pass pending).
Illustrations load from the Worker's public media route; a persistent footer
carries the CC BY credit. The timeline chevrons browse completed cards and
return to the live frontier; history pages in on demand, and the main card
follows the lens. Redo answers work through the same thin faces. The create
buttons and the session actions are displayed but inert. The drawer, face
design and client tests follow.
