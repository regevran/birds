# Mobile browser client

Status (2026-12-27): implemented in `learn/web/src/mobile/app.js` +
`assets/css/mobile/mobile.css` over the shared core — shell, login, compact
session bar, Learn/Search tabs, card frame, L/E/R/C/F faces, Search tab with
bottom sheet, drawer, guide, credit, and slice 6 polish (44 px touch targets,
keyboard/viewport handling, 320 px checks, login row tweaks). Real-device
validation is pending. The mobile client is a separate view client (own HTML,
CSS and controllers) over the shared browser core in
`learn/web/src/shared/`; the desktop client stays in
`learn/web/src/desktop/`. The phone layout applies at ≤ 820 px CSS width (or a
coarse pointer with a short viewport); desktop above it is unchanged.
Portrait-first; the Worker API and window rules do not change.

## Polish notes

- Touch targets are at least 44 px (session switch, tabs, clear/query action,
  tokens, sheet close, create, drawer sort/actions, foot icons, check).
- Viewport height follows `visualViewport` into `--app-height` (with a 100vh
  fallback); `interactive-widget=resizes-content` is set on the viewport.
  The `keyboard-open` class is set when the visual viewport shrinks or a
  coarse pointer focuses a C/F input; the illustration plate shrinks to
  92 px while typing and the answer surface is scrolled into view after the
  keyboard animation.
- Height-only resizes (Android keyboard) never rebuild the C scaffold; only
  a width change (orientation) re-measures it, so keyboard focus survives.
- Scroll areas use `overscroll-behavior: contain`; buttons use
  `touch-action: manipulation`; C/F inputs set `enterkeyhint="done"`,
  autocorrect off and 16 px+ font size.
- Checked at 320×568 and 390×844 with real device emulation (coarse pointer,
  DPR 2): no horizontal page overflow on L/E/R/C/F, search, sheet, drawer or
  login; login hides the bottom bird row under 620 px height and all birds
  under 460 px.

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
  X, the scrim and Escape close the sheet; focus returns to the selected row.
  Creating from the sheet token or the query action switches to Learn and
  closes the sheet. Search results and selection survive tab switches.
- Keyboard and safe areas: `100dvh` with safe-area insets; the foot stays
  above the virtual keyboard.
- Status line: the mobile status message sits in the shell flow just above
  the credit, so it never overlays the pinned card foot/navigation or search
  results (fixed bottom toasts covered Prev/Next on phones).
- Credit: a compact one-line credit is pinned at the bottom on phones; the
  login card keeps its credit line.
- Login: the existing 900 px rule hides the side bird columns; phone rows
  shrink further on short screens, inputs are 16 px and submit is
  full-width. The auto-opened guide behaves as on desktop.

## Open

- Real-device validation on a phone (iOS Safari / Android Chrome); the
  `TODO.md` mobile item stays open until then. See `decisions.md`.
