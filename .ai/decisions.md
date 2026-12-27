# Decisions

Current choices and the reasons that still matter. Mechanics and schemas live
in the canonical files named below; superseded drafts are in git history.

## Book

- Personal aid for bird ringing. Ringers write genus + species as initials;
  the documented ringing name is the genus. Learn Latin names; genus is the
  learning unit, family the grouping level.
- A5 96-page third edition (2026), perfect bound, K-only interior,
  full-colour cover, 5.28 mm spine, one-file PDF mandatory.
- RTL book: higher folios lie left. Latin-script indexes are assigned pages in
  reverse so a left-to-right scan reads A→Z; edge tabs alternate.
- Reads only the installed `data/out` contract; families follow
  `family_order`. Details: `book-reference.md`.

## Trainer

- Browser trainer over the same dataset; v1 skill is Hebrew → Latin; no timer;
  progress online only in the Worker.
- The Worker owns data, card views, grading, search and scheduling; clients
  render JSON and store credentials.
- Chain with parts L→E→R→C→F; without parts L→R→C→F. L is display-only;
  F is terminal. E checks elements, R chooses taxonomically proximate names,
  C types with a scaffold, F types unaided; shared Hebrew prompts accept every
  species. R/C/F wrong gets one retry then a reveal; near miss reveals and
  soft-returns. Details: `learn-reference.md`.
- Sessions are independent Worker documents; each client selects one locally.
  `default` always exists, has no filters and is protected. Names are unique
  and optional; an omitted name defaults to `created_from` (numbered on
  collision), explicit `null` stays unnamed. `created_from` and `active_cap`
  are shown read-only. Details: `learn-reference.md`, `learn-cloudflare.md`.
- History is linear. A correct redo records only; a wrong redo follows the
  same two attempts as a live card and only the final wrong truncates the
  future. Attempt state and drafts are session-owned; `advance` may checkpoint
  a draft. Details: `learn-reference.md`.
- Navigation is Worker-owned: the client holds only the last window, not a
  cursor. Details: `learn/WORKER-API.md`, `learn-cloudflare.md`.
- No passing/mastery table and no review levels; a correct F completes a
  bird's chain. Progress counts initial birds with no pending/queued cards;
  `global_counter` is the shared scheduling seed.
- Sessions save progress; filters match identity only. Stateless card views,
  grading and card runs were removed in November 2026.
- Cards are independent; sessions are the current series instance and the
  chain is their order. Other orders and non-session series are future work,
  not different card types. Repetition is whole-session `Restart`, which keeps
  id, name, filter and settings and rebuilds the plan; an active session keeps
  its work.
- UI: book-like paper, Hebrew RTL with Latin/English LTR. The look-ahead is a
  fixed-centre window; completed cards dim, the live card is marked, the main
  card follows the focus and future cards stay covered. Details:
  `learn-ui.md`.
- The illustration is always visible, F included, so picture→Latin is
  accepted. A reader speaks visible names (Latin required; English/Hebrew
  later).
- Mobile (implemented, pending real-phone validation): phone layout at
  ≤ 820 px; top `Learn | Search` tabs with both panes mounted; no timeline;
  top illustration plate; search detail in a bottom sheet. Details:
  `learn-mobile-ui.md`.
- Browser clients share one DOM-free behaviour core
  (`learn/web/src/shared/`); desktop and mobile are separate view clients with
  their own HTML, CSS and controllers, not desktop media-query switches. A
  root entry selects the client; shared logic has Node tests
  (`learn-web-test`). Details: `learn-ui.md`.
- Browser media: no image binaries added in git. Illustrations are generated
  from the pinned CC BY 4.0 source into public Worker media, with one linked
  credit line. The podcast badge loads from the portfolio site; the existing
  Closing on Birds badge in `book/data/assets/logo_circle.png` is the
  browser-tab/app icon, generated into `build/web` at build time.
- Scope: L, search, session creation, drawer, Worker-owned window timeline,
  redo and designed L/E/R/C/F faces. Non-session series and the Python CLI
  window-API pass are future work.
- Card faces are bilingual (Hebrew-major, English-minor), share L/E identity
  and R/C/F prompt blocks, and keep a fixed frame and illustration plate. The
  card foot separates navigation from answering; after a final check, Clear
  redos in place without changing history. Details: `learn-ui.md`. The palette
  stays provisional.
- Client and Worker share one version; deploy together.

## Build

- The browser guide is generated from `learn/USER-MANUAL.md` during
  `learn-web-build`; the manual stays the single source.
- GitHub Pages publishes `build/site/web` via `cmake --workflow --preset
  site`, a separate tree with the deployed Worker URL; local builds keep the
  localhost API.
- CMake verbs: `build` produces an artifact, `serve` runs locally and `deploy`
  publishes; `local`/`remote` distinguish emulated and deployed R2. Worker
  code has no local deploy. Details: `repository.md`.

## Storage and accounts

- Progress lives in private Cloudflare R2 behind the Worker; the static client
  lives on GitHub Pages. The Worker is the single source of truth.
- Accounts are owner-provisioned in a generated `users.json`; no signup or
  OAuth. Passwords are a speed bump over a private bucket.
- The browser posts username/password to `/login` and keeps only the token in
  `localStorage`; a `401` returns to login. Local development can bypass the
  form with the generated `dev-login.html` token.
- Tokens are HMAC-signed; every account has one `profile` scope mapping to
  `users/<username>/`; there is no test scope. `users.json` reaches the Worker
  only through the upload targets and is never hand-edited.
- Details: `learn-cloudflare.md`; endpoints: `learn/WORKER-API.md`.

## Deferred

- V cards, due reviews, hints and the passing/mastery lifecycle.
- Event log/analytics, OAuth/login throttling, global search, English
  directions.
