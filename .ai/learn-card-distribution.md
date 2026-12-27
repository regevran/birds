# Card distribution (deferred proposal)

Status: deferred (`[-]` in `TODO.md`), written 2026-12-27; not implemented.
Scope: how a session's `queue` interleaves the card chains of the active
birds. Related model: `learn-reference.md` (Scheduling); implementation:
`learn/cloudflare/src/trainer/scheduler.js`.

## Goal

Keep the learner working on a small group of birds — the user's preference is
3–7 birds at a time — and distribute their cards evenly, especially when the
pool or remaining queue is small.

## Findings about the current scheduler

- `active_cap` (default 7) limits the number of distinct birds represented in
  the unseen queue. It is a rolling window: a new bird enters whenever one
  finishes.
- There is no explicit "no `Ax` followed by `Ay`" rule today.
  `interleaveChains` picks a random non-empty chain each card;
  `insertChain` and `reinsertAhead` use fixed absolute offsets (head 5–12,
  return 30–50, gaps 2–8).
- With small queues those offsets clamp to the queue end. In
  `reinsertAhead`, every later card then lands as `min(queue.length, ...)`,
  producing a contiguous same-bird block at the end.
- Consequence with two birds: random interleaving can produce
  `A:L A:R A:C A:L A:R A:C A:F A:F`, repeating the same bird several times in
  a row.
- Consequence with a small cap and short queue: newly introduced chains are
  often appended as consecutive blocks instead of being mixed into a group.

## Proposed algorithm: rounds over an active group

1. **Active group size**
   - `G = min(active_cap, pool_size)`.
   - Suggest defaulting `active_cap` to 5 (inside 3–7), with valid range 3–7.
   - If the pool has 1–7 birds, the group is the whole pool.
   - A bird leaves when its chain finishes; a pending bird joins at the next
     round boundary (rolling group). A strict fixed-batch variant is possible
     but needs extra redo/pending handling.

2. **Rounds**
   - Each round contains at most one card from each unfinished bird in the
     group, preserving each bird's chain order (`L→E→R→C→F` or
     `L→R→C→F`).
   - Shuffle bird order within each round from the session seed, but enforce:
     - no bird appears twice in the same round;
     - the first bird of a round is not the last bird of the previous round
       whenever another choice exists.
   - Result: even spacing and no `Ax → Ay` adjacency while at least two birds
     have cards.

Example with five birds, all five-card chains:

```text
round 1: B2:L  B0:L  B4:L  B1:L  B3:L
round 2: B0:E  B4:E  B2:E  B3:E  B1:E
round 3: B3:R  B1:R  B0:R  B2:R  B4:R
round 4: B4:C  B2:C  B1:C  B3:C  B0:C
round 5: B1:F  B3:F  B0:F  B4:F  B2:F
```

3. **Small pools / few cards**
   - **1 bird:** consecutive chain is unavoidable:
     `A:L A:R A:C A:F`. Allow it; do not treat it as an error.
   - **2 birds:** strict alternation; e.g. chains 5 and 4:
     `B0:L B1:L B0:E B1:R B0:R B1:C B0:C B1:F B0:F`.
     If chain lengths differ by more than one (after retries), the longer
     bird's remaining tail is consecutive; unavoidable with no other cards.
   - **3–7 birds:** round-robin over all unfinished birds; rounds shrink as
     birds finish.
   - **Short remaining queue:** avoid absolute offsets (30–50, 5–12); place
     new/returned cards relative to the current round (e.g. join the next
     round) so they cannot collapse at the end.

4. **Retries and failures**
   - **First wrong R/C/F:** retry stays at `queue[0]`; the repeated card
     `A:x → A:x` is intentional and exempt from the adjacency rule.
   - **Near miss / second wrong / redo:** reinsert into future rounds rather
     than fixed positions:
     - near miss: retry card returns in the next round (or the round after
       next, configurable), and remaining cards take one slot per later
       round;
     - fallback chain (`L`, failed card, later...): one card per round so the
       bird's cards are separated by other birds when possible;
     - if the bird is alone, remaining cards are necessarily consecutive.

5. **Implementation shape**
   - Mostly a rewrite of `interleaveChains`, `insertChain`, `reinsertAhead`
     and `refill`; the session document shape (`pending`, `queue`,
     `history`, `active_cap`) can stay unchanged if rounds are materialized
     lazily into the queue.
   - Keep deterministic seeded reproducibility, future-window preview and
     wrong-redo truncation.
   - Tests to add: 1-bird, 2-bird, 5-bird, unequal chain lengths, near-miss
     spacing, fallback spacing, small-queue refill.

## Open choices before implementation

1. Default active group size: **5** (recommended) or keep **7**?
2. Group replacement: **rolling** at the next round boundary (recommended,
   fits current redo/pending model) or **fixed batches** (finish all 3–7 birds
   before introducing the next batch)?
