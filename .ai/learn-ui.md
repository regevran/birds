# Browser UI

Status (2026-11-29): implemented — shell, L card, search results and panel,
fixed-centre look-ahead timeline, history/redo, thin E/R/C/F forms, session
creation from the search, session drawer (switch/rename/delete). E/R/C/F face
design is complete in `learn/design/`; the faces are being implemented in the
client (L done). Pending — E/R/C/F implementation, card runs, settings, help,
reader. Desktop only.

Visual direction B (specimen sheet); palette in `learn/design/palette.css`;
mocks in `learn/design/`. Type colours are provisional.

## Principles

- Related controls stay close.
- Search is permanent; results stay on screen.
- The illustration is always visible. The Latin name is the target; Hebrew and
  the picture are accepted prompts.

## Shell

- Learning area and search region; one draggable split, direction and ratio
  browser-local. The learning area is self-contained. The search region is
  340px on tall windows and shrinks to a 200px floor on shorter ones, so the
  fixed card frame keeps its foot margin.
- Session bar: the session switcher at the start and the context source plus
  progress at the end. There is no separate context row; the card starts at
  the top of the learning area directly under the bar.
- Drawer: overlay with scrim; resizable 360–880 px; sort by name or last
  visited; one row open, the current row on opening. The open row shows
  `created from` (the Worker's `created_from`), created, last visited and
  active cap, plus `Switch to` (not on the current row), inline Rename and
  inline-confirmed Delete. `default` is protected. Deleting the selected
  session falls back to `default` and says so. Unnamed rows show the last four
  id characters; the session bar keeps the full id.

## Card face

- One face: bilingual title, family row, body, feedback, answer surface.
- Every face is bilingual, Hebrew-major and English-minor.
- L and E share one identity block: Latin 40 px, Hebrew and English 23 px, at
  the same position and size. The speaker is absolute at the inline end, so
  the Latin never shifts.
- R, C and F share one prompt block: Hebrew 46 px, English 16 px.
- The card frame is fixed by the shell; no non-card element moves. Between
  states only the card content changes. The card foot is pinned to the bottom,
  so Next stays in place as the content changes; the family row sits directly
  under the card title.
- The L card foot has Previous at the inline start and Next at the inline end.
  Previous steps the focus back through completed cards, like the timeline's
  back arrow, and is disabled at the oldest card. Next is the same forward
  action as the timeline's next arrow: while reviewing history it moves the
  focus forward; on the live L card it advances the session. The timeline
  arrow is disabled at the live card, where only the card Next advances.
- C and F reserve three answer rows with the input in the middle row. A first
  wrong moves up, the second turns the input row into a wrong line and puts
  the correct answer below; a near miss stays in the input row with the
  correct answer below. C and F reserve a status line; R reserves its hint
  line.
- C's scaffold is the input: the caret visits hinted letters, any key is
  accepted and the caret advances, Backspace steps back without deleting
  hints, and the arrows move the caret. All letters use the ink colour; a
  near miss marks only the wrong and correct letters, with an ochre or green
  patch and glow.
- F is מבחן / Test.
- Illustration on the right on every card, F included, in one fixed 285×300
  plate. Source stickers have different aspect ratios (the build keeps the
  longest side at 512), so the plate uses `object-fit: contain`: tall or wide
  birds are centred and shrink, never changing the card layout. One linked
  CC BY line in the page footer.
- Full card names in the UI; L/E/R/C/F is internal and CLI shorthand.
- L is the decomposition: one column per Latin word (fragment, English
  meaning, Hebrew gloss, theme). The CLI bridge is not drawn.
- A session and a card run look the same; only the context line and ending
  differ.

## Look-ahead timeline

- Fixed-centre timeline: three completed cards left, three planned cards
  right. Cards show `(type) Hebrew`; never Latin, English, family or ids.
- Completed cards dim text and border only; boxes stay opaque so the
  connector line never reads as a strike-through.
- The focused card is largest; text and boxes size 20 · 15 · 11 · 9 px with
  distance. The centre slot is fixed at 210 px, so the step arrows never move;
  the few longest Hebrew names ellipsize in the centre.
- Arrows are pinned to the connector line; cards paint above them, the focused
  card topmost. Cards do not capture clicks.
- Clicking the centre collapses the timeline to a monocular icon. Chevrons
  step through history and up to the live frontier; cards are not clickable.
- History pages in on demand. Completion slides the row one place under the
  centre; 300 ms; reduced-motion jumps. The main card follows the focus.
- A history card is redoable. A correct/advance redo leaves the future; a wrong
  redo resets the cards after it.

## Progress

- Context line percentage: session birds with no pending or queued cards; a
  card run's share of its matches. No lifetime counters.

## Sessions

- Created from a search scope; the `Session` action at the search level creates
  an unnamed session, selects it and loads it. The panel's `Session` action
  uses the selected part. Names are unique; duplicate criteria are allowed.
- `default` always exists and is protected. An unnamed session shows its id.
- The selected session is browser-local; switching goes to the current card.
- Active cap comes from the session (default 7); shown, not editable.
- Drawer sort: name and last visited, each toggling direction; `default` first.
- Completed panel (pending): name, 100%, birds learned, completed cards, last
  visited; switch, delete, new search.

## Search

- One input; six actions by full name: Learn, Elements, Recognize, Construct,
  Produce, Session.
- Results table: Latin, Order, Family, English, Hebrew; held left; column
  order movable and browser-local.
- The selected row fills a 380–460 px panel: names, part chips, the 3×2 create
  grid pinned at the bottom, full-height illustration at the right. No panel
  scroll; parts wrap.
- Query actions bind to the executed query; token actions bind to the selected
  token. Only `Session` is wired; the card actions await card runs. Session
  filters are identity-only; a meaning-only search can run cards but not
  create a session.
- Card runs use the card-run filter (E split parts; R/C/F Hebrew), show
  skipped birds and the reason, and never change session state.

## Landing

Valid token → the selected session's current card. A card run is not restored
after reload or tab close.

## Open

- E/R/C/F faces; session drawer; card runs from search results;
  create-or-switch; settings and help; error surfaces; reader; manual list
  building; live search vs Enter.
