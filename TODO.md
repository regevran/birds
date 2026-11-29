# TODO

[ ] - in the todo list
[x] - done
[-] - was planned but deffered for a far future 

## Etymology

[-] Audit whole-word etymology coverage - [details](.ai/whole-words.md)

## Worker

[x] Deploy the progress Worker - [details](.ai/learn-cloudflare.md)
[ ] Deploy the v2 Worker, then wipe its leftover remote sessions and upload the v2 `users.json` with `learn-worker-users-deploy` (needs a remote login)
[ ] Card views: add the fixed-head fields (English name, `family_he`, order, status) and English part glosses for C

## Browser - [details](.ai/learn-reference.md#browser-ui-next)

[x] History navigation UI: back/forward over completed cards, return to current, redo (phase 4)
[x] Look-ahead timeline: 3 history + fixed lens + 3 future, collapse to icon
[x] Design the E/R/C/F card faces (thin functional forms exist)
[ ] Implement the designed card faces in the client - L done; E, R, C, F next
[x] Session drawer
[ ] Split the search box result - add elements-parts to the right-bottom area
[ ] Keep Check pressable when the typed answer is incomplete (C scaffold and F line); allow partial submissions
[x] Wire the search actions: Session creation
[-] Card runs from arbitrary search results
[-] Revisit create-or-switch for sessions - [details](.ai/learn-ui.md#open-questions)
[ ] Design color template. Preffered as in ../personal_portfolio
[x] Generate all bird illustrations from [huashu-bird-sticker](https://github.com/alchaincyf/huashu-bird-sticker) (565/565, R2)
[x] Wire the illustrations into the client and add the footer credit
[-] Add reader, a voice that reads the latin name (must), english (potential), hebrew (potential)
[ ] Render the user-guide into the page

## Learner Flow

[-] Reintroduce passing/mastery and review levels - [details](.ai/learn-reference.md#deferred-passing-mastery-and-v-reviews)

## Data

[ ] Decide whether to apply or delete `data/in/overrides/family_hebrew_fixed.json` (candidate family-Hebrew overrides; not wired into the build)
