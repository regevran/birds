# Progress Worker

Status: implemented locally; 116 Node tests. The deployed Worker is old: it
predates the v2 `users.json` and the tests-scope removal. Do not upload the new
`users.json` until a v2 Worker is deployed. The Worker provides `/fs` (scoped
files) and `/app` (trainer). The browser uses the window API; the Python CLI
still targets the removed session routes and is intentionally broken until a
later pass. The stateless card API (`/app/cards`, `/app/cards/answer`,
`/app/cards/run`) and the CLI card commands/card runs were removed; `/app/birds`
search remains for session creation. Endpoints: `learn/WORKER-API.md`; trainer
behaviour: `learn-reference.md`.

## Shape

```text
GitHub Pages (planned)              Cloudflare
  static client                     Worker ── R2 binding ──> private bucket
        │                               │                   birds-progress/
        └──── HTTPS + bearer token ─────┘
```

The Worker owns search, card views, grading, scheduling and handle resolution.
Clients render JSON and never duplicate logic.

## Bucket

```text
users.json
users/<username>/profile.json
users/<username>/sessions/<id>.json
media/illustrations/v1/<species>.webp
```

Client paths are relative; every token maps them under `users/<username>/`.
There is one scope, `profile`. The bucket is private. The only public read path
is `GET /media/illustrations/<version>/<species>.webp`, serving generated
images only. Images are not committed; the source is pinned in
`learn/web/illustrations.json`, generated and uploaded by the
`learn-web-illustrations*` targets. Credit: `learn/web/ATTRIBUTION.md`.

## Documents

`profile.json`: schema and app version, id/name, timestamps, `settings`
(`active_cap` default 7), `global_counter`. No mastery table.

`session.json`: identity, `skill`, `status`, `filter` (families, orders,
genera, statuses, search), `created_from`, settings, seed, initial pool,
`pending` (ordered per-bird groups), `queue` (unseen; `queue[0]` is current),
`history` (`{card, result, at}`), `pending_retry` (the one card whose first
attempt was just missed, with its retry feedback, or `null`) and `drafts` (a
map of card uid to the current partial answer). Cards do not store attempts or
drafts. Checking a card clears its draft; checking another card clears the
retry card's draft; redo invalidation and session completion prune drafts.
Restarting a completed session replaces the document with a fresh plan that
keeps its id, name, filter, settings and creation time. Schema v2 only; no
migration.

## Navigation

The session state is `history` (completed, oldest first) plus `queue`; windows
are pure slices of their concatenation. `check` mutates; `advance` reads
unless it checkpoints a changed draft. Shapes and rules are in
`learn/WORKER-API.md`; the browser keeps only the last window plus feedback,
the focus draft and the focus retry record, with no cursor or history pages.

## Accounts and tokens

- `python3 learn/tools/provision_user.py <username>`; no signup, password
  change or OAuth.
- `users.json` v2: `{version: 2, iterations: 1000, users: {name: {salt,
  hash}}}`; PBKDF2-HMAC-SHA256 is implied. Generated; the Worker reads R2.
  Deploy with `learn-worker-users-deploy-local` or
  `learn-worker-users-deploy-remote`. Never hand-edit either copy.
- Tokens are HMAC-SHA256 `{u, s, exp}`; rotating `AUTH_SECRET` invalidates all.
  Login details: `learn/WORKER-API.md#get-a-token`.

## Concurrency

The R2 ETag is the revision (`X-Revision`, `If-Match`). Two clients on one
session see each other's progress. Check classification and `not_current` /
`stale_card` are in `learn/WORKER-API.md`; `advance` is read-only unless it
checkpoints a changed draft. A stale
write is `412`; the client reloads.

## Clients and tests

- Python: `foundation/cloud.py` (`login`, `CloudFiles`, `CloudApp`);
  credentials `~/.birds_trainer.json`; selected session
  `~/.birds_trainer_state.json`. It still targets the removed session routes;
  per-card commands and card runs are gone.
- Browser: `learn/web`, same `/app`; L, search, session creation and drawer,
  Worker-owned window timeline, redo, completed-session restart and the
  designed L/E/R/C/F faces.
- Node tests: `learn-worker-test` (116) with an in-memory R2 binding. Python:
  99 tests; live Worker tests use local `wrangler dev` and skip without
  `BIRDS_TEST_*`.

## Deployment

1. Private bucket `birds-progress`.
2. Set `AUTH_SECRET` (`npx wrangler secret put AUTH_SECRET` in
   `learn/cloudflare/`).
3. Deploy the Worker (`learn-worker-deploy`).
4. Provision, then deploy the v2 `users.json`
   (`learn-worker-users-deploy-remote`).

The static client will be linked from the portfolio; no custom domain is
needed. All development sessions, local and remote, were wiped on 2026-11-30;
`default` is recreated lazily. The deployed Worker is still the old build, so
do not practise remotely until the new Worker is deployed.

## Deferred

Login throttling; event log/analytics.
