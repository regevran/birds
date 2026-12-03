# Learn — interactive bird-name trainer

This directory is the trainer project, parallel to `book/` and `data/`.
The Worker owns the dataset and trainer logic; the Python text client renders
its JSON and stores credentials. Progress is stored in private Cloudflare R2
through the Worker in `cloudflare/`. The design is in
`../.ai/learn-reference.md`; the storage/Worker design is in
`../.ai/learn-cloudflare.md`; the endpoint reference is in
[`WORKER-API.md`](WORKER-API.md); command-line explanations are in
[`CLI-USAGE.md`](CLI-USAGE.md); the user manual is
[`USER-MANUAL.md`](USER-MANUAL.md); work items are in `../TODO.md`.

## Layout

- `src/trainer/` — Python package:
  - `foundation/` — errors, Worker HTTP client, passwords.
  - `cards/` — card models, Worker JSON decoding and the text renderer.
  - `cli.py`, `__main__.py` at the package root.
- `src/tests/` — Python tests.
- `cloudflare/` — Worker (`/fs` file API, `/app` sessions and search), its
  Node tests, JS trainer modules and wrangler config.
- `WORKER-API.md` — endpoint reference with request/response examples and a
  local quickstart.
- `CLI-USAGE.md` — full text-client usage, commands, practice flow and keys.
- `tools/provision_user.py` — adds an account to the Worker's `users.json`.
- `tools/build_web_illustrations.py` and `deploy_web_illustrations.py` —
  generate and deploy the pinned CC BY 4.0 bird images
  (`web/illustrations.json`, `web/ATTRIBUTION.md`).

There is no `learn/build` or `learn/out`: all build artifacts go to the
top-level disposable `build/`, and the trainer runs from `learn/src`. There is
no local progress store or local bird data; the Worker is the source of truth.

## Status

The Worker implements the dataset, L/E/R/C/F card views, grading, search,
session handle resolution, sessions and the scheduler. Cards are practised
only inside sessions; the former stateless card API and card runs are removed.
`src/trainer/cli.py` is a thin client: it parses commands, collects answers,
renders Worker JSON and stores credentials. Search matches names and taxonomy
plus the meanings of a bird's etymology parts; results show the matching
element and text and list the matching element entries. Search and sessions
require a stored login and a reachable Worker. The CLI session flow still
targets the removed session routes and is out of date until its window-API
pass. The browser client has login, the designed L/E/R/C/F cards, search,
session creation and drawer, the Worker-owned window timeline, redo,
per-card drafts and the Guide modal; settings and the reader remain. V cards,
hints and non-session series are deferred. There are 107 Python tests (three
live Worker tests skip unless configured) and 116 Worker tests.

## Progress Worker

The Worker is an authenticated store over R2 with a raw file API and the
`/app` trainer API that owns search, sessions, card views, grading and the
scheduler. The bucket is private; every token maps to one user's prefix
(`users/<username>/`).
See `cloudflare/README.md` for setup and `WORKER-API.md` for the endpoint
contract.

```sh
cmake --build build --target learn-worker-build
cmake --build build --target learn-worker-test
cmake --build build --target learn-worker-serve
cmake --build build --target learn-worker-deploy
```

The Worker is deployed at `https://birds-progress.regevran.workers.dev`; that
deployment predates the v2 session model and users.json format, so it is only
updated together with a client release. Provision accounts with a generated
`users.json`:

```sh
python3 learn/tools/provision_user.py <username>
```

Sign in from the text client:

```sh
cd learn/src
python3 -m trainer login --server https://birds-progress.regevran.workers.dev
python3 -m trainer whoami
python3 -m trainer logout
```

The token is stored in `~/.birds_trainer.json` with mode 0600. Search and
sessions go through the Worker:

```sh
python3 -m trainer search paddyfield
```

Saved sessions are driven from the same prompt. Sessions live in the Worker
with no active one; each client selects the session it works on. The protected
`default` session contains every eligible bird:

```sh
python3 -m trainer session new --search paddyfield --status accidental
python3 -m trainer session new passers --search passer
python3 -m trainer session list
python3 -m trainer session run
python3 -m trainer session run passers
python3 -m trainer session status
python3 -m trainer session open default
python3 -m trainer session rename passers evening
python3 -m trainer session rename evening --clear
python3 -m trainer session delete <id|name>
```

`session new` takes an optional name as `X` or `--name X`, selects the new
session for this client and prints one row; it does not start practising.
`session list` marks this client's selected session with `*`. The choice is
stored locally per server and account, so other clients keep their own.
`session open X` selects a session without practising. The other commands
accept `X` as an exact name, a full id or an unambiguous id prefix, or
`--name X` for an exact name. The Worker resolves handles case-insensitively.
`session rename OLD [NEW]` changes or clears a name without changing the id,
queue or progress. `session new` accepts `--search`, `--status`, `--family`,
`--order`, `--genus`, `--active-cap` and `--seed`. Filters AND between
different options and OR within one option's comma/space-separated list; by
default only `regular` and `introduced` birds are eligible. See `python3 -m
trainer session new --help`. Every session except `default` can be deleted;
deleting the selected session falls back to `default`. Live Worker tests run
against a local `wrangler dev` and a local account; they write under a random
`probe/` prefix in that account's own space:

```sh
cmake --build build --target learn-worker-serve   # in another terminal

BIRDS_TEST_SERVER=http://127.0.0.1:8787 \
BIRDS_TEST_USER=ran BIRDS_TEST_PASSWORD=... \
cmake --build build --target learn-test-live
```

## Running the text client

```sh
cmake --build build --target learn-run
# or
cd learn/src && python3 -m trainer
```

Use `python3 -m trainer --help` for the terse usage and command list, and
`python3 -m trainer <command> --help` (or `help <command>`) for one command.
The longer explanations are in [`CLI-USAGE.md`](CLI-USAGE.md). Inside the
client:

```text
/paddyfield
/acro
search paddyfield
help
quit
```

`/<text>` searches species_id, Latin, English, Hebrew, family, order and the
meanings of the name's etymology parts. Every word must match; `list`, `find`,
`birds` and `search` are aliases. The list shows species_id, Latin, English,
Hebrew, family and Hebrew family, plus a `matched` column when an element
caused the match; matching elements are listed after the table.

In the interactive client, a search opens `search>` mode. Type text there to
search again; `?` shows help. A bare `/` opens search mode without listing
every bird. `exit`, `quit`, Ctrl-D and Esc (press Esc, then Enter) go one
prompt up. Ctrl-C leaves the client. Search and session commands require a
stored login and a reachable Worker; up and down arrows scroll the command
history, kept in `~/.birds_trainer_history`.

The former per-card commands (`card L`, `card E`, `card R`, `card C`, `card F`
and their aliases) and card runs have been removed. Practice now belongs to
sessions. The CLI session flow still targets the removed session routes, so it
is out of date until its window-API pass.

## Testing

```sh
cmake --build build --target learn-test
# or
cd learn/src && python3 -m unittest discover -s tests -v
```
