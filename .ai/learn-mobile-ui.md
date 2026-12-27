# Mobile browser client

Separate view client in `learn/web/src/mobile/app.js`, `mobile.html` and
`assets/css/mobile/mobile.css` over the shared core; the desktop client stays
in `learn/web/src/desktop/`. Phone layout at ≤ 820 px CSS width (or a coarse
pointer with a short viewport); desktop above it is unchanged. Portrait-first;
the Worker API and window rules do not change. Status: `repository.md`.

## Layout and behaviour

- Shell: top segmented tabs `Learn | Search` under a compact session bar. Both
  panes stay mounted; switching tabs only toggles visibility, so search query,
  results and selection, and the card, drafts and scroll positions survive.
- Session bar: the Sessions switcher (same drawer behavior) and session name
  at the start; short progress track and percentage at the end. The duplicate
  context source is dropped; account name, Sign out and Guide live in the
  drawer footer. The drawer is a full-width overlay with touch-sized rows and
  footer, no resize grip; the guide is full-screen.
- Card frame: the card body scrolls internally and the card foot stays pinned;
  the foot keeps Previous and Next icon buttons and centred Check/Clear, with
  the same L/completion rules as desktop. No timeline strip on phones;
  Previous/Next and the progress percentage replace it.
- Illustration: a full-width plate at the top of the card body on every face,
  fixed height with `object-fit: contain`, so L/E/R/C/F share one frame. The
  header and family row collapse to two lines (family names, then factline);
  type sizes drop ~15–25%, the Latin name wraps at word spaces, E rows stack
  the part line above gloss chips, R options are full-width rows, and F keeps
  three reserved answer rows.
- C/F on touch: a visually hidden real input receives focus on tap and drives
  the same letter/caret logic through `beforeinput` (virtual keyboards),
  `keydown` (hardware) and an `input` fallback. The C scaffold measures its
  real available width and keeps internal horizontal scroll; clues scroll with
  it. Typing only repaints the scaffold so the keyboard stays open; C/F inputs
  are not auto-focused on arrival. After a check, the card body scrolls to
  show the feedback.
- Keyboard and viewport: `visualViewport` height feeds `--app-height` (with a
  100vh fallback) and `interactive-widget=resizes-content` is set. The
  `keyboard-open` class is set when the viewport shrinks or a coarse pointer
  focuses C/F; the plate shrinks to a 92 px strip while typing. Safe-area
  insets keep the pinned foot above the virtual keyboard. Height-only resizes
  (Android keyboard) never rebuild the C scaffold; only a width change
  (orientation) re-measures it, so keyboard focus survives.
- Search: full-width input, then `this search` with the Session action.
  Results are full-width rows (Latin and Hebrew, then English, family, order and
  matched note) instead of the five-column table; column reordering is
  desktop-only. Tapping a row opens a bottom sheet with illustration on top,
  names, part tokens and the create action pinned at the bottom; results stay
  visible behind it and the selection stays marked. X, the scrim and Escape
  close the sheet and focus returns to the selected row. Creating from the
  sheet token or query action closes the sheet and switches to Learn.
- Status line: the mobile status message sits in the shell flow just above the
  credit, so it never overlays the pinned card foot/navigation or search
  results (fixed bottom toasts covered Prev/Next on phones).
- Credit: a compact one-line credit is pinned at the bottom; the login card
  keeps its credit line.
- Login: the existing 900 px rule hides the side bird columns; phone rows
  shrink further on short screens, inputs are 16 px and submit is full-width.
  The auto-opened guide behaves as on desktop.

## Verification and polish

- Touch targets (session switch, tabs, clear/query action, tokens, sheet close,
  create, drawer sort/actions, foot icons, check) are at least 44 px; inputs
  are at least 16 px. Scroll areas use `overscroll-behavior: contain`; buttons
  use `touch-action: manipulation`; C/F inputs set `enterkeyhint="done"`,
  autocorrect off and 16 px+ font size.
- Checked at 320×568 and 390×844 with real device emulation (coarse pointer,
  DPR 2): no horizontal page overflow on L/E/R/C/F, search, sheet, drawer or
  login; login hides the bottom bird row under 620 px height and all birds
  under 460 px.
- Open: real-device validation on a phone (iOS Safari / Android Chrome); the
  `TODO.md` mobile item stays open until then.
