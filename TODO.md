# TODO

[ ] - in the todo list
[x] - done
[-] - was planned but deffered for a far future 
[c] - cancelled

## Etymology

[-] Audit whole-word etymology coverage - [details](.ai/whole-words.md)

## Learning Aid

### Worker

[x] Deploy the progress Worker - [details](.ai/learn-cloudflare.md)
[x] Deploy the v2 Worker and deploy the v2 `users.json` with `learn-worker-users-deploy-remote` (needs a remote login; remote sessions were wiped on 2026-11-30)
[x] C card view: fixed-head fields and English part glosses (E and R already carried them)
[x] F card view: fixed-head fields and English prompt (C and E/R carry them too)
[x] Remove the stateless card API (`/app/cards*`) and the CLI per-card commands and card runs
[x] Worker-owned attempt mechanics: one session `pending_retry` record, fresh history retries, no client-sent attempt
[x] Persist partial answers as per-card drafts; send them with `advance`, restore on return, clear on `check`

### CLI

[-] Migrate the Python CLI from the removed session routes to the `check`/`advance` window API

### Browser - [details](.ai/learn-ui.md)

[x] History navigation UI: back/forward over completed cards, return to current, redo (phase 4)
[x] Worker-owned window navigation: `check` keeps the checked card as the centre; `advance` slides the window; no client cursor
[x] Look-ahead timeline: 3 before + fixed lens + 3 after, collapse to icon
[x] Design the E/R/C/F card faces (thin functional forms exist)
[x] Implement the designed card faces in the client - L, E, R, C, F done
[x] Session drawer
[ ] Split the search box result - add elements-parts to the right-bottom area
[x] Keep Check pressable when the typed answer is incomplete (C scaffold; F now accepts non-empty incomplete text)
[x] Wire the search actions: Session creation
[-] Non-session series from search results (single card through the whole list; replaces card runs)
[-] Revisit create-or-switch for sessions - [details](.ai/learn-ui.md#open)
[x] Design color template. Preffered as in ../personal_portfolio
[x] Generate all bird illustrations from [huashu-bird-sticker](https://github.com/alchaincyf/huashu-bird-sticker) (565/565, R2)
[x] Wire the illustrations into the client and add the footer credit
[-] Add reader, a voice that reads the latin name (must), english (potential), hebrew (potential)
[x] Render the user-guide into the page
[x] Login page
[x] Give new session a default name after the search pattern - the same text that is used by "CREATED FROM" today.
[-] Check cards distribution - reconsider not allowing Ax followed by Ay when A is the bird and x,y are card types - [details](.ai/learn-card-distribution.md)
[x] make closing-on-birds logo to be used on the browser tab. 
[ ] make the learning aid mobile freindly

## Learner Flow

[c] Reintroduce passing/mastery and review levels - [details](.ai/learn-reference.md#deferred)

## Data

[ ] Decide whether to apply or delete `data/in/overrides/family_hebrew_fixed.json` (candidate family-Hebrew overrides; not wired into the build)
