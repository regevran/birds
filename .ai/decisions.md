# Decisions

Current choices and the reasons that still matter. Mechanics and schemas live
in the canonical files; superseded drafts are in git history.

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
- The Worker owns data, card views, grading, search and scheduling. Python and
  browser clients render JSON and store credentials.
- Card chain with parts L→E→R→C→F; without parts L→R→C→F. L is display-only;
  F is terminal.
- E checks elements; R chooses from taxonomically proximate names; C types
  with a scaffold; F types unaided. A wrong R/C/F gets one retry, then a
  reveal; a near miss reveals and moves on. Shared Hebrew prompts accept every
  species.
- Sessions are independent Worker documents; there is no active session. Each
  client selects one locally. `default` always exists, has no filters and is
  protected. Documents and scheduling: `learn-reference.md`; Worker state and
  storage: `learn-cloudflare.md`.
- History is linear. A correct redo records only; a wrong redo follows the
  same two attempts as a live card and only the second wrong truncates the
  future. Attempt state is one session-owned `pending_retry` and partial
  answers a per-card `drafts` map; `advance` may checkpoint a draft. Details:
  `learn-reference.md`.
- Navigation is Worker-owned: the client holds only the last window, not a
  cursor. Details: `learn/WORKER-API.md`, `learn-cloudflare.md`.
- No passing/mastery table and no review levels. A correct F completes a
  bird's chain. Progress is the share of the session's birds with no pending
  or queued cards; `global_counter` is the shared scheduling seed.
- A session stores the Worker-formatted `created_from` and `active_cap`; both
  are shown read-only. A session created without a name defaults to its
  `created_from` text (numbered on collision); explicit `null` stays unnamed.
- Sessions save progress; session filters match identity only. Stateless card
  views, grading and card runs were removed in November 2026.
- Cards are independent; sessions are the current series instance. The chain
  is the session's order; other orderings and non-session series are future
  work, not different card types. Repetition is always a whole-session
  restart, never an endless queue or a mid-pass re-pull: `Restart` keeps the
  id, name, filter and settings, rebuilds the plan with a fresh seed and
  returns to the first card, so completed birds come back. An active session
  keeps its work.
- UI: book-like paper, Hebrew RTL with Latin/English LTR. The look-ahead is a
  fixed-centre window; completed cards dim, the live card is marked, and the
  main card follows the focus. The browser stops its arrows at the live card,
  so future cards stay covered. Details: `learn-ui.md`.
- The illustration is always visible, F included, so picture→Latin is
  accepted. A reader speaks visible names (Latin required; English/Hebrew
  later).
- Mobile (implemented 2026-12-27, pending real-phone validation): phone
  layout at ≤ 820 px; top `Learn | Search` tabs with both panes kept mounted;
  no timeline strip; the illustration sits at the top of the card; search
  detail opens in a bottom sheet. Details: `learn-mobile-ui.md`.
- Browser clients share one DOM-free behaviour core
  (`learn/web/src/shared/`: Worker API, session/window/draft/check logic,
  card models, search, drawer actions); desktop and mobile are separate view
  clients with their own HTML, CSS and controllers, not desktop media-query
  switch cases. A root entry selects the client at load. Shared logic has
  Node tests (`learn-web-test`). Details: `learn-ui.md`.
- Browser media: no image binaries in git. The set is generated from the
  pinned CC BY 4.0 source, resized to 512 px WebP and served by a public
  Worker route. The footer carries one linked credit line. The podcast mark is
  loaded from the portfolio site, not copied here. The existing Closing on
  Birds badge (`book/data/assets/logo_circle.png`) is the browser-tab/app
  icon; `learn-web-build` generates the small favicon and touch PNGs from it
  under `build/web/assets/icons/`.
- Scope: L, search, session creation and drawer, the Worker-owned window
  timeline, redo and the designed L/E/R/C/F faces. On F, Check accepts
  non-empty incomplete text; an empty input leaves it disabled. Non-session
  series and the Python CLI window-API pass are future work.
- Card faces are bilingual (Hebrew-major, English-minor), share the L/E
  identity block and the R/C/F prompt block, and keep a fixed frame and
  illustration plate; F is מבחן / Test. The card foot separates navigation
  from answering: Previous, Check/Clear, Next; Next is the same advance as the
  timeline arrow, and after a final check Clear resets the card in place for a
  redo without changing the history result. Details: `learn-ui.md`. The
  palette stays provisional.
- Client and Worker share one version; deploy together.

## Build

- The browser guide is generated from `learn/USER-MANUAL.md` by
  `learn/tools/build_user_guide.py` during `learn-web-build`; the manual stays
  the single source and the client fetches the fragment on first open.
- GitHub Pages publishes `build/site/web` from `.github/workflows/pages.yml`
  via `cmake --workflow --preset site`; that preset builds a separate
  `build/site` tree with `BIRDS_WEB_API` set to the deployed Worker. Local
  builds keep the localhost API and are unaffected.
- CMake verbs: `build` produces an artifact, `serve` runs a local server and
  `deploy` publishes. `deploy-local` / `deploy-remote` distinguish the local
  R2 emulation from the deployed bucket. Worker code has no local deploy:
  `learn-worker-serve` is the local runtime and `learn-worker-deploy` is
  remote-only. `learn-worker-build` writes the Worker bundle to `build/worker`.

## Storage and accounts

- Progress lives in private Cloudflare R2 behind the Worker; the static client
  will live on GitHub Pages. The Worker is the single source of truth.
- Accounts are owner-provisioned in a generated `users.json`; no signup or
  OAuth. Passwords are a speed bump over a private bucket.
- The browser signs in by posting username/password to `/login`; the token is
  kept in `localStorage`, never the password. A `401` returns to the login
  screen. The session bar shows the account name and signs out beside the
  percentage; the drawer footer offers the same action. Local development can
  still bypass the form with the generated `dev-login.html` token.
- Tokens are HMAC-signed; every account has one `profile` scope mapping to
  `users/<username>/`.
- No test scope; local fixtures live in the developer's local R2.
- `users.json` is generated and reaches the Worker only through the upload
  targets; neither copy is hand-edited.
- Details: `learn-cloudflare.md`; endpoints: `learn/WORKER-API.md`.

## Deferred

- V cards, due reviews, hints and the passing/mastery lifecycle.
- Event log/analytics, OAuth/login throttling, global search, English
  directions.
