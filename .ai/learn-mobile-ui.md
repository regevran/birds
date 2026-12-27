# Mobile browser client

Status (2026-12-27): shell, login, compact session bar, Learn/Search tabs,
card frame and the L/E/R/C/F mobile faces are implemented in
`learn/web/src/mobile/app.js` + `assets/css/mobile/mobile.css` over the shared
core. The Search pane is still a placeholder; search rows and the bottom sheet
(slice 5) and the remaining keyboard/safe-area/login polish (slice 6) follow.
The mobile client is a separate view client (own HTML, CSS and controllers)
over the shared browser core in `learn/web/src/shared/`; the desktop client
stays in `learn/web/src/desktop/`. The phone layout applies at ≤ 820 px CSS
width (or a coarse pointer with a short viewport); desktop above it is
unchanged. Portrait-first; the Worker API and window rules do not change.

## Layout and behaviour

- Shell: top segmented tabs `Learn | Search` under a compact session bar. Both
  panes stay mounted; switching tabs only toggles visibility, so the search
  query, results and selection, and the card, drafts and scroll positions
  survive a switch. Creating a session from Search closes the sheet and
  switches to Learn.
- Session bar: the Sessions switcher (same drawer behavior) and the session
  name at the start; a short progress track and percentage at the end. The
  duplicate context source is dropped; the account name, Sign out and Guide
  live in the drawer footer. The drawer is a full-width overlay with
  touch-sized rows, actions and footer; no resize grip. The guide is
  full-screen on phones.
- Card frame: the card body scrolls internally and the card foot stays
  pinned, so nothing outside the card moves between states. The foot keeps
  three slots with Previous and Next as icon buttons and Check/Clear as the
  centred text action; L and completion rules are the same as desktop.
- No timeline strip on phones. Previous/Next and the progress percentage
  replace the look-ahead, its arrows and the monocular.
- Illustration: a full-width plate at the top of the card body on every
  face, fixed height with `object-fit: contain`, so L/E/R/C/F share one
  frame. While the on-screen keyboard is open on C/F the plate shrinks to a
  strip but stays visible.
- Header and family row collapse to two lines (family names, then the
  factline). Type sizes drop ~15–25%; the Latin name wraps at the word
  space. E rows stack the part line above the gloss chips; R options are
  full-width rows; F keeps three reserved answer rows. Inputs are at least
  16 px and touch targets at least 44 px.
- C on touch: the scaffold is a `div` driven by `keydown`, so a phone needs a
  hidden real input that takes focus on tap and feeds the same letter and
  caret logic. The scaffold measures its real available width on mobile and
  keeps its internal horizontal scroll; clues scroll with it. Implemented with
  `beforeinput` (virtual keyboards), `keydown` (hardware keys) and an `input`
  fallback; typing only repaints the scaffold so the keyboard stays open.
  C/F inputs are not auto-focused on arrival on a phone; the user taps the
  answer surface. After a check the card body scrolls to show the feedback.
- Search: full-width input, then `this search` with the Session action.
  Results are full-width rows (Latin and Hebrew, then English, family, order
  and the matched note) instead of the five-column table; column reordering
  stays desktop-only. Tapping a row opens a bottom sheet with the
  illustration on top, names, part tokens and the create action pinned at
  the bottom; results stay visible behind it and the selection stays marked.
- Keyboard and safe areas: `100dvh` with safe-area insets; the foot stays
  above the virtual keyboard.
- Credit: a compact one-line credit is pinned at the bottom on phones; the
  login card keeps its credit line.
- Login: the existing 900 px rule hides the side bird columns; phone rows
  shrink further on short screens, inputs are 16 px and submit is
  full-width. The auto-opened guide behaves as on desktop.

## Open

- Slice 5: Search tab (input, result rows, bottom sheet, create session and
  switch to Learn).
- Slice 6: keyboard/safe-area tuning, login bird row polish, viewport checks
  on real devices. See `decisions.md` and `TODO.md`.
