# Browser UI

Status (2026-12-27): desktop implemented over the shared client core — shell,
login and sign-out, L/E/R/C/F cards, search results and panel, Worker-owned
window navigation over completed/current cards, session creation from the
search, session drawer (switch/rename/delete), completed-session restart.
E/R/C/F face design is complete in `learn/design/`. The mobile client is
separate (`learn-mobile-ui.md`); its design is agreed and not yet
implemented. Settings, reader and non-session series remain.

## Client structure

- `learn/web/src/shared/` is the DOM-free behaviour core used by every
  browser client: Worker API and token handling, session/window navigation,
  drafts, check submissions and retries (`session.js`, `state.js`,
  `hooks.js`), E/R/C/F card models (`cards/`), search (`search.js`), drawer
  ordering (`drawer.js`), formatting, spelling alignment and bilingual copy.
  Views install hooks; shared code never touches the DOM.
- `learn/web/src/desktop/` is the desktop view client: markup, event wiring,
  timeline, search table and panel, resizable drawer, login bird frame and
  guide modal, served by `learn/web/desktop.html` with its stylesheets under
  `assets/css/desktop/`.
- `learn/web/src/mobile/` is the separate mobile view client with its own
  HTML (`mobile.html`), CSS (`assets/css/mobile/`) and controller; it reuses
  only the shared core and the palette tokens in
  `assets/css/shared/palette.css`. No desktop CSS media-query switch cases.
  Shell, drawer, guide, login, the L/E/R/C/F faces and the Search tab with
  its bottom sheet are implemented (`learn-mobile-ui.md`).
- `learn/web/index.html` is the selector: at load it sends the visitor to
  `desktop.html` or `mobile.html` (mobile at ≤ 820 px, or a coarse pointer
  with a viewport height ≤ 500 px; `?view=desktop|mobile` overrides for
  testing). Switching clients reloads rather than re-laying out in place; the
  stored token and selected session carry over because both pages share an
  origin.
- `set_web_api.py` rewrites the `birds-api` meta tag in both `desktop.html`
  and `mobile.html`; the selector has no Worker meta and is not rewritten.
- All three pages link the Closing on Birds logo as the browser-tab and Apple
  touch icon. `learn-web-build` runs `learn/tools/build_favicon.py` on the
  existing `book/data/assets/logo_circle.png` badge and stages
  `assets/icons/favicon-{16,32,48}.png` and `apple-touch-icon.png` under
  `build/web/`.
- `learn-web-test` runs the Node tests for the shared core in `learn/web`
  (`node --test`); currently 19 tests over card models, alignment, formatting
  and drawer ordering. Staging excludes tests and `package.json`.

Visual direction B (specimen sheet); palette in `learn/design/palette.css`;
mocks in `learn/design/`. Type colours are provisional.

## Principles

- Related controls stay close.
- Search is permanent; results stay on screen.
- The illustration is always visible. The Latin name is the target; Hebrew and
  the picture are accepted prompts.

## Navigation

- The browser renders the Worker window and stores only the last window plus
  the last feedback, the focus draft and the focus retry record. It has no
  cursor, history map or local position rules. A check leaves the checked card
  in place; Next, Previous and the strip are advances. Partial answers are
  sent as drafts with advance and restored from the returned focus. E's
  feedback and the post-check future both come from the returned window.
- The window labels each card's origin and the live card. The strip dims
  history and highlights the live card directly; it never infers either from
  array position or counts.

## Shell

- Learning area and search region; one draggable split, direction and ratio
  browser-local. The learning area is self-contained. The search region is
  340px on tall windows and shrinks to a 160px floor on shorter ones so the
  fixed card frame (540px) keeps its foot margin.
- Session bar: the session switcher at the start and the context source plus
  progress at the end. There is no separate context row; the card starts at
  the top of the learning area directly under the bar.
- The dead space left of the card carries the `Closing on Birds` podcast badge
  (robin on a microphone with the Hebrew name צרים על ציפורים), a link to
  `https://regevran.github.io/personal_portfolio/podcast/`. It is centred in
  the gutter, never mirrored so the Hebrew reads, hidden below a 1500 px
  window, and scaled to the free space.
- Drawer: overlay with scrim starting under the session bar, so the Sessions
  switch stays visible and toggles the drawer open and closed; the X and the
  scrim also close it. Resizable 360–880 px; sort by name or last visited; one
  row open, the current row on opening. The open row shows
  `created from` (the Worker's `created_from`), created, last visited and
  active cap, plus `Switch to` (not on the current row), inline Rename and
  inline-confirmed Delete. `default` is protected. Deleting the selected
  session falls back to `default` and says so. Unnamed rows show the last four
  id characters; the session bar keeps the full id.

## Login

- Accounts are owner-provisioned; there is no signup, OAuth or password
  recovery. With no stored token the login screen covers the app before the
  client module runs; username and password post to `/login`, the token goes
  to `localStorage['birds.token']`, and the session loads. Passwords are never
  stored or logged.
- A `401` from any Worker call clears the token, closes the drawer and returns
  to the login screen with "Your session expired. Sign in again."; the
  selected session is kept. The session bar shows the account name and a
  `Sign out` action at the end beside the percentage; the drawer footer
  repeats Sign out. Signing out clears the selected session too. The name is
  decoded from the token for display only.
- The login card is LTR and separate from the Hebrew-major card surface. A
  frame of fourteen illustrations surrounds it: four above, four below and
  three on each side, each with its Latin name above it. Seven of them are
  mirrored horizontally for the composition (CSS only; the credit says
  "some mirrored"). The bottom row sits above
  the page edge, close under the card. The CC BY credit is repeated on the
  login card, since the app footer is hidden.

## Guide

- `Guide` at the end of the user block, after Sign out, opens a centred,
  scrollable modal with the user manual. The X, the scrim and Escape close it;
  focus returns to `Guide`. Opening it closes the session drawer.
- The guide also opens automatically immediately after a successful login.
  It does not reopen on a reload with a stored token or on a session switch.
  Closing an auto-opened guide returns focus to Next when it is enabled,
  otherwise to `Guide`; a guide opened from the button returns to the button.
- The manual is the single source: `learn-web-build` renders
  `learn/USER-MANUAL.md` to `build/web/user-guide.html`, and the client fetches
  that fragment the first time the guide is opened. The renderer covers
  headings, lists, tables, code, `**`/`_` emphasis and a small raw-tag
  allowlist that includes `<mark>`.

## Card face

- One face: bilingual title, family row, body, feedback, answer surface.
- Every face is bilingual, Hebrew-major and English-minor.
- L and E share one identity block: Latin 40 px, Hebrew and English 23 px, at
  the same position and size. The speaker is absolute at the inline end, so
  the Latin never shifts.
- R, C and F share one prompt block: Hebrew 46 px, English 16 px.
- F's answer area reserves three 54 px rows with a real text input in the
  middle; an unoccupied row is not drawn. Check accepts any non-empty text,
  including an incomplete answer, and carries the attempt; an empty input
  leaves Check disabled. The first wrong slides up into the top row and clears
  the input; a near miss keeps the typed line and slides the spelling down
  below; the second wrong keeps both attempts and slides the correct name
  down. Near-miss letters are aligned with a longest-common-subsequence diff,
  so one missing or extra letter marks that letter only, not the shifted tail.
  The typed answer is a Worker draft; the first wrong line is the retry
  feedback. A test does not show the Latin answer before the check.
- The card frame is fixed by the shell; no non-card element moves. Between
  states only the card content changes. The card foot is pinned to the bottom,
  so Next stays in place as the content changes; the family row sits directly
  under the card title.
- The card foot has three slots: Previous at the inline start, Check/Clear in
  the centre for E/R/C/F, and Next at the inline end. Previous and Next are
  pure navigation; Next calls the same `advanceFocus(1)` as the timeline
  forward arrow and is disabled at the live card until that card is checked.
  Check never navigates. On L there is no centre action: a live L's Next still
  checks and advances, while a completed L's Next only moves. An L card puts
  keyboard focus on Next, since it has no answer surface. At the last card
  of a completed session, Next (and the timeline forward arrow) opens the
  completed-session view — the same focus-null window a reload shows.
- After a final E/R/C/F check the centre action becomes Clear. Clear drops the
  client feedback, answer surface, first-wrong line and attempt display and
  returns the card to a clean checkable state. The history result is unchanged,
  so the next Check is a normal Worker redo. During a retry the centre remains
  Check with the second attempt. Previous and Next stay available. After a
  final check, focus moves to Next when it is enabled.
- The timeline's forward arrow and the card's Next use the same advance.
- C and F reserve three answer rows with the input in the middle row. A first
  wrong moves up, the second turns the input row into a wrong line and puts
  the correct answer below; a near miss stays in the input row with the
  correct answer below. C and F reserve a status line; R reserves its hint
  line.
- C's scaffold is the input: the caret sits before each slot's letter,
  including hinted letters; any key is accepted and the caret advances,
  Backspace steps back without deleting hints, and the arrows move the caret.
  All letters use the ink colour; a near miss marks only the wrong and correct
  letters, with an ochre or green patch and glow. The first wrong line and the
  current partial answer are Worker state; navigating away and back restores
  both. Checking another card clears the retry and its draft. The caret
  returns to the first empty slot.
- Every answerable card keeps a per-card draft: E's selected options, R's
  selected name, C's scaffold and F's text. A draft is saved when the reviewer
  navigates away and is cleared by that card's check. A draft is never shown
  in the timeline.
- E shows one row per element with bilingual gloss chips. A repeated element
  (genus and epithet) is one row with one form; the part/theme pair wraps
  rather than hiding under the first chip. Check is enabled only when every
  row has a choice. Feedback marks the chosen and correct chips and keeps a
  single bilingual score line (`correct 1/2 נכונים`) above the centre Clear
  button. The Worker returns a window centred on the checked E, so the
  feedback stays on the card until Clear or Next; a correct redo of a
  completed E records only and leaves the future unchanged.
- R shows the Hebrew name as the 46 px prompt, English as the 16 px aid, and
  five Latin options. Check is disabled until one is selected and carries the
  attempt (`Check (1/2)`, then `Check (2/2)`). The attempt is Worker-owned:
  any visited card starts at 1/2, and only the first wrong makes it 2/2. The
  first wrong marks the chosen option and keeps the correct one hidden; the
  second wrong or a correct answer marks the correct option and turns Check
  into Clear. A reserved bilingual hint line keeps the height fixed across
  states.
- F is מבחן / Test; its instruction is "Type the Latin name".
- Illustration on the right on every card, F included, in one fixed 285×300
  plate. Source stickers have different aspect ratios (the build keeps the
  longest side at 512), so the plate uses `object-fit: contain`: tall or wide
  birds are centred and shrink, never changing the card layout. One linked
  CC BY line in the page footer.
- Full card names in the UI; L/E/R/C/F is internal and CLI shorthand.
- L is the decomposition: one column per Latin word (fragment, English
  meaning, Hebrew gloss, theme). The CLI bridge is not drawn.
- A future series will reuse the same card surface; only the context line and
  ending will differ.

## Look-ahead timeline

- Fixed-centre timeline: three cards before the focus and three after it.
  Cards show `(type) Hebrew`; never Latin, English, family or ids.
- Completed cards dim text and border only; boxes stay opaque so the
  connector line never reads as a strike-through.
- The focused card is largest; text and boxes size 20 · 15 · 11 · 9 px with
  distance. The centre slot is fixed at 210 px, so the step arrows never move;
  the few longest Hebrew names ellipsize in the centre.
- Arrows are pinned to the connector line; cards paint above them, the focused
  card topmost. Cards do not capture clicks.
- Clicking the centre collapses the timeline to a monocular icon. Chevrons
  step through completed cards and up to the live card; future cards stay
  covered.
- Completion slides the row one place under the centre; 300 ms; reduced-motion
  jumps. The main card follows the focus.
- A history card is redoable. A correct/advance redo leaves the future; a wrong
  redo follows two attempts: the first retries in place, the second resets the
  cards after it.

## Progress

- Context line percentage: session birds with no pending or queued cards. No
  lifetime counters.

## Sessions

- Created from a search scope; the `Session` action at the search level creates
  an unnamed session, selects it and loads it. The panel's `Session` action
  uses the selected part. Names are unique; duplicate criteria are allowed.
- `default` always exists and is protected. An unnamed session shows its id.
- The selected session is browser-local; switching goes to the current card.
- Active cap comes from the session (default 7); shown, not editable.
- Drawer sort: name and last visited, each toggling direction; `default` first.
- A completed session replaces the card with a centred `Session complete.`
  line and one `Restart` action. Restart rebuilds the same session in place:
  the id, name, filter and settings stay, and the card plan starts again from
  the current catalog. The line is LTR, so its full stop stays at the end in
  the RTL page.
- Completed panel (pending): name, 100%, birds learned, completed cards, last
  visited; switch, delete, new search.

## Search

- One input; only the Session action is shown. Series/card-run actions return
  with the future non-session series.
- Results table: Latin, Order, Family, English, Hebrew; held left; column
  order movable and browser-local.
- The selected row fills a 380–460 px panel: names, part chips, the create
  action pinned at the bottom, full-height illustration at the right. Parts wrap;
  when the panel is short the parts chip row scrolls internally so the create
  block stays visible. At the 160px floor the selected panel itself scrolls
  instead of clipping.
- Query actions bind to the executed query; token actions bind to the selected
  token. Only `Session` is present. Session filters are identity-only; a
  meaning-only search cannot create a session.
- Non-session series (including one-off card runs) are future work.

## Landing

Valid token → the selected session's current card. No token, or a token the
Worker rejects, → the login screen. Non-session series will not be restored
after reload or tab close.

The public client is `https://regevran.github.io/birds/`, published from
`build/site/web` by `.github/workflows/pages.yml`; its API base is the deployed
Worker.

## Open

- Non-session series from search results; create-or-switch; settings; error
  surfaces; reader; manual list building; live search vs Enter.
