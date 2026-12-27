# Progress Worker

The Worker provides `/fs` (scoped files) and `/app` (the trainer). Endpoints:
`learn/WORKER-API.md`; trainer behaviour: `learn-reference.md`; status:
`repository.md`; deployment and setup: `learn/cloudflare/README.md`.

## Shape

```text
GitHub Pages                        Cloudflare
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
There is one scope, `profile`. The bucket is private; the only public read path
is `GET /media/illustrations/<version>/<species>.webp`, serving generated
images only. Images are built from the pinned manifest and uploaded by the
`learn-web-illustrations*` targets; credit: `learn/web/ATTRIBUTION.md`.

## Documents

`profile.json`: schema and app version, id/name, timestamps, `settings`
(`active_cap` default 7), `global_counter`. No mastery table.

`session.json`: identity, `skill`, `status`, `filter` (families, orders,
genera, statuses, search), `created_from` (also the default name when created
without one), settings, seed, initial pool, `pending` (ordered per-bird
groups), `queue` (unseen; `queue[0]` is current), `history` (`{card, result,
at}`), `pending_retry` and `drafts` (card uid to partial answer). Schema v2
only; no migration. Field semantics and transitions are in
`learn-reference.md`; restarting a completed session replaces the document
with a fresh plan keeping id, name, filter, settings and creation time.

## Navigation and concurrency

The session state is `history` (completed, oldest first) plus `queue`; windows
are pure slices of their concatenation (shapes and check/advance rules:
`learn/WORKER-API.md`; client window state: `learn-ui.md`).

The R2 ETag is the revision (`X-Revision`, `If-Match`). Two clients on one
session see each other's progress; a stale write is `412` and the client
reloads.

## Accounts and tokens

- `python3 learn/tools/provision_user.py <username>`; no signup, password
  change or OAuth.
- `users.json` v2: `{version: 2, iterations: 1000, users: {name: {salt,
  hash}}}`; PBKDF2-HMAC-SHA256 is implied. It is generated, deployed through
  `learn-worker-users-deploy-local` or `learn-worker-users-deploy-remote` (the
  procedure is in `learn/cloudflare/README.md`), and never hand-edited.
- Tokens are HMAC-SHA256 `{u, s, exp}`; rotating `AUTH_SECRET` invalidates all.
  Details: `learn/WORKER-API.md#get-a-token`.

## Clients and tests

- Python: `foundation/cloud.py` (`login`, `CloudFiles`, `CloudApp`);
  credentials `~/.birds_trainer.json`; selected session
  `~/.birds_trainer_state.json`. It still targets the removed session routes.
- Browser: `learn/web`, same `/app`; see `learn-ui.md` and
  `learn-mobile-ui.md`.
- Node tests (`learn-worker-test`) use an in-memory R2 binding; Python live
  Worker tests use local `wrangler dev` and skip without `BIRDS_TEST_*`.
  Current counts: `repository.md`.
