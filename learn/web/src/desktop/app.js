/* Desktop browser client: DOM views and event wiring over the shared client
 * core. Worker access and answer/session behaviour live in ../shared/. */

import {
  api,
  clearToken,
  getToken,
  setUnauthorizedHandler,
  storeToken,
  tokenUsername,
} from "../shared/api.js";
import { GUIDE_URL, SESSION_KEY } from "../shared/config.js";
import { setHooks } from "../shared/hooks.js";
import { state } from "../shared/state.js";
import {
  CARD_TITLES,
  INSTRUCTIONS,
  elementsScoreText,
} from "../shared/copy.js";
import {
  escapeHtml,
  factline,
  formatDate,
  formatVisited,
  groupParts,
  highlight,
  matchNote,
  searchTerms,
} from "../shared/format.js";
import { illustration } from "../shared/media.js";
import {
  LOGIN_BIRDS,
  LOGIN_BIRDS_MIRRORED,
} from "../shared/login-birds.js";
import {
  nextDrawerSort,
  orderedSessions,
  readDrawerSort,
  saveDrawerSort,
} from "../shared/drawer.js";
import {
  elementsAllChosen,
  elementsRowModel,
  initialElementsChoices,
} from "../shared/cards/elements.js";
import {
  initialRecognizeChoice,
  recognizeViewModel,
} from "../shared/cards/recognize.js";
import {
  applyConstructKey,
  constructLayout,
  constructLineCells,
  constructSlotWidth,
  constructViewModel,
  restoreConstructState,
} from "../shared/cards/construct.js";
import { produceViewModel } from "../shared/cards/produce.js";
import {
  advanceFocus,
  bootSession,
  canNext,
  canPrev,
  chooseElementsOption,
  chooseRecognizeOption,
  clearCheckedCard,
  deleteSession as deleteSessionViaWorker,
  feedbackFor,
  focusEntry,
  isLive,
  learnNext,
  refreshSessions,
  renameSession,
  restartCurrentSession,
  setWindow,
  submitConstruct,
  submitElements,
  submitProduce,
  submitRecognize,
  switchToSession,
} from "../shared/session.js";
import {
  HEBREW_KINDS,
  PART_KINDS,
  createSessionFromSearch,
  resetSearch,
  runSearch,
  selectSearchBird,
  selectSearchToken,
} from "../shared/search.js";

/* Desktop-only view state. */
const view = {
  lookaheadCollapsed: false,
  drawerOpen: false,
  guideOpen: false,
  drawerRow: null,
  drawerSort: { key: "name", dir: "asc" },
  renamingId: null,
  confirmDeleteId: null,
};

const LOGIN_BIRD_CONTAINERS = {
  top: "#login-birds-top",
  left: "#login-birds-left",
  right: "#login-birds-right",
  bottom: "#login-birds-bottom",
};

const $ = (selector) => document.querySelector(selector);

function setUser(name) {
  const element = $("#user-name");
  if (element) {
    element.textContent = name || "";
    element.title = name || "";
  }
}

function showStatus(message) {
  if (document.body.classList.contains("is-login")) {
    return;
  }
  const element = $("#status");
  element.textContent = message;
  element.classList.add("visible");
}

function clearStatus() {
  $("#status").classList.remove("visible");
}

function showLogin(message = "") {
  if (view.guideOpen) {
    closeGuide();
  }
  renderLoginBirds();
  document.body.classList.add("is-login");
  const screen = $("#login-screen");
  if (screen) {
    screen.hidden = false;
  }
  const error = $("#login-error");
  if (error) {
    error.textContent = message;
  }
  const submit = $("#login-submit");
  if (submit) {
    submit.disabled = false;
  }
  const username = $("#login-username");
  const password = $("#login-password");
  if (password) {
    password.value = "";
  }
  if (username?.value) {
    password?.focus();
  } else {
    username?.focus();
  }
}

function hideLogin() {
  document.body.classList.remove("is-login");
  const screen = $("#login-screen");
  if (screen) {
    screen.hidden = true;
  }
  const error = $("#login-error");
  if (error) {
    error.textContent = "";
  }
  const password = $("#login-password");
  if (password) {
    password.value = "";
  }
  const submit = $("#login-submit");
  if (submit) {
    submit.disabled = false;
  }
}

function handleUnauthorized() {
  clearToken();
  state.window = null;
  state.feedback = null;
  setUser("");
  if (view.drawerOpen) {
    closeDrawer();
  }
  showLogin("Your session expired. Sign in again.");
}

async function submitLogin(event) {
  event.preventDefault();
  const usernameInput = $("#login-username");
  const passwordInput = $("#login-password");
  const button = $("#login-submit");
  const error = $("#login-error");
  const username = usernameInput.value.trim();
  const password = passwordInput.value;
  if (!username || !password) {
    error.textContent = "Username and password are required.";
    (username ? passwordInput : usernameInput).focus();
    return;
  }
  button.disabled = true;
  error.textContent = "";
  try {
    const result = await api("/login", {
      method: "POST",
      body: { username, password },
      auth: false,
    });
    storeToken(result.token);
    hideLogin();
    await startSession({ showGuide: true });
  } catch (failure) {
    error.textContent = failure.message;
    button.disabled = false;
    passwordInput.select();
  }
}

function signOut() {
  clearToken();
  localStorage.removeItem(SESSION_KEY);
  state.sessionId = null;
  state.window = null;
  state.feedback = null;
  state.sessions = [];
  setUser("");
  if (view.drawerOpen) {
    closeDrawer();
  }
  showLogin("Signed out.");
}

/* Decorative frame of birds on the login screen; the names are shown above
 * them, and a failed image simply drops out. Rendered once, when the login
 * screen is first needed, so a signed-in load fetches none of it. */
let loginBirdsRendered = false;

function renderLoginBirds() {
  if (loginBirdsRendered) {
    return;
  }
  const rendered = [];
  for (const [group, birds] of Object.entries(LOGIN_BIRDS)) {
    const container = $(LOGIN_BIRD_CONTAINERS[group]);
    if (!container) {
      continue;
    }
    container.innerHTML = birds
      .map(
        ([speciesId, latin]) => `
          <figure class="login-bird${LOGIN_BIRDS_MIRRORED.has(speciesId) ? " is-mirrored" : ""}">
            <figcaption>${escapeHtml(latin)}</figcaption>
            ${illustration(speciesId, "", { eager: true })}
          </figure>`,
      )
      .join("");
    rendered.push(container);
  }
  if (rendered.length === 0) {
    return;
  }
  loginBirdsRendered = true;
  for (const img of rendered.flatMap((container) => [
    ...container.querySelectorAll("img"),
  ])) {
    img.addEventListener(
      "error",
      () => {
        const figure = img.closest(".login-bird");
        if (figure) {
          figure.hidden = true;
        }
      },
      { once: true },
    );
  }
}

/* The foot keeps navigation and checking separate: Next is pure navigation
 * (the same advanceFocus(1) as the timeline arrow), while Check/Clear only
 * acts on the focused card. */
function cardFoot({ center = "", nextDisabled = !canNext() } = {}) {
  return `
    <div class="card-foot">
      <span class="foot-slot foot-slot--start">
        <button class="prev" id="prev" type="button" ${canPrev() ? "" : "disabled"}>
          <span class="arrow">←</span> Previous
        </button>
      </span>
      ${
        center
          ? `<span class="foot-slot foot-slot--center">${center}</span>`
          : ""
      }
      <span class="foot-slot foot-slot--end">
        <button class="next" id="next" type="button" ${nextDisabled ? "disabled" : ""}>Next <span class="arrow">→</span></button>
      </span>
    </div>`;
}

function focusNextIfAvailable() {
  const next = $("#next");
  if (next && !next.disabled) {
    next.focus({ preventScroll: true });
  }
}

async function handleRestart() {
  const button = $("#restart");
  if (button) {
    button.disabled = true;
  }
  const ok = await restartCurrentSession();
  if (!ok && button && button.isConnected) {
    button.disabled = false;
  }
}

function renderSession({ shift = 0 } = {}) {
  const session = state.window?.session;
  const name = session?.name || session?.session_id || "default";
  $(".session-name").textContent = name;
  $("#context-source").textContent = name;
  const percent = session?.percent_completed ?? 0;
  $("#progress-pct").textContent = `${percent}%`;
  $("#progress-fill").style.width = `${percent}%`;
  renderCard(focusEntry());
  renderTimeline({ shift });
}

function renderCard(current) {
  const element = $("#card");
  if (!current) {
    element.className = "card";
    element.style.setProperty("--type", "var(--t-L)");
    element.innerHTML = `
      <div class="card-empty">
        <p class="card-empty-text" dir="ltr">Session complete.</p>
        <button class="restart" id="restart" type="button">Restart</button>
      </div>`;
    $("#restart").addEventListener("click", handleRestart);
    return;
  }
  const type = current.type;
  element.style.setProperty("--type", `var(--t-${type})`);
  if (type === "E") {
    element.className = "card ecard";
    renderElementsCard(element, current);
    return;
  }
  if (type === "R") {
    element.className = "card rcard";
    renderRecognizeCard(element, current);
    return;
  }
  if (type === "C") {
    element.className = "card ccard";
    renderConstructCard(element, current);
    return;
  }
  if (type === "F") {
    element.className = "card fcard";
    renderProduceCard(element, current);
    return;
  }

  element.className = "card lcard";
  const cardView = current.card;
  const groups = groupParts(cardView.parts, cardView.latin);
  element.innerHTML = `
    <div class="card-head">
      <div class="title-he-wrap"><span class="type-mark"></span><span class="card-title-he he">${CARD_TITLES.L.he}</span></div>
      <span class="card-title-en">${CARD_TITLES.L.en}</span>
    </div>
    <div class="family-row">
      <span class="fam-he he">${escapeHtml(cardView.family_he ?? "")}</span>
      <span class="factline">${escapeHtml(factline(cardView))}</span>
      <span class="fam-en ltr">${escapeHtml(cardView.family)}</span>
    </div>
    <div class="card-main-l">
      <figure class="sticker">
        <div class="plate">${illustration(cardView.species_id, cardView.english ?? cardView.latin)}</div>
      </figure>
      <div class="content">
        <div class="latin-line">
          <button class="speak" type="button" aria-label="Speak the Latin name" disabled>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.6L13 18V6L7.6 9.5H4z" fill="currentColor"/><path d="M16.2 8.6a4.6 4.6 0 0 1 0 6.8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>
          </button>
          <h1 class="latin"><span class="ltr">${escapeHtml(cardView.latin)}</span></h1>
        </div>
        <div class="name-pair">
          <span class="he">${escapeHtml(cardView.hebrew ?? "")}</span>
          <span class="sep">·</span>
          <span class="en-name ltr">${escapeHtml(cardView.english ?? "")}</span>
        </div>
        <div class="decomp" dir="ltr">
          ${groups
            .map(
              (group) => `
            <div class="word-group">
              ${group
                .map(
                  (part) => `
                <div class="part-col">
                  <span class="part">${escapeHtml(part.latin)}</span>
                  <span class="gloss">${escapeHtml(part.english)}</span>
                  <span class="gloss-he he">${escapeHtml(part.hebrew)}</span>
                  <span class="theme">(${escapeHtml(part.theme)})</span>
                </div>`,
                )
                .join("")}
            </div>`,
            )
            .join("")}
        </div>
      </div>
    </div>
    ${cardFoot({
      nextDisabled: !(isLive(current) || canNext()),
    })}`;
  $("#next").addEventListener("click", learnNext);
  $("#prev").addEventListener("click", () => advanceFocus(-1));
  /* The L card has no answer surface; Next is the only action. */
  focusNextIfAvailable();
}

/* E card: the L frame with bilingual element rows. One choice per row; Check
 * is enabled only when every row has a choice. The Worker returns a window
 * centred on the checked E, so feedback stays on the card until Next. */
function renderElementsRow(row, feedback, checkable) {
  const model = elementsRowModel(
    row,
    state.elementsChoices,
    feedback,
    checkable,
  );
  const chips = model.options
    .map((option) => {
      const classes = ["gloss-chip"];
      if (option.selected) {
        classes.push("is-selected");
      }
      if (option.correct) {
        classes.push("is-correct");
      }
      if (option.wrong) {
        classes.push("is-wrong");
      }
      const pressed = option.pressed ? "true" : "false";
      return (
        `<button class="${classes.join(" ")}" type="button" ` +
        `data-option="${escapeHtml(option.value)}" aria-pressed="${pressed}" ` +
        `${option.disabled ? "disabled" : ""}>` +
        `<span class="gloss-he he">${escapeHtml(option.value)}</span>` +
        `<span class="gloss-en ltr">${escapeHtml(option.gloss)}</span></button>`
      );
    })
    .join("");
  return (
    `<div class="ecard-row" data-element="${escapeHtml(model.elementId)}">` +
    `<div class="ecard-part">` +
    `<span class="part-name ltr">${escapeHtml(model.partName)}</span>` +
    `<span class="part-theme">${escapeHtml(model.theme)}</span>` +
    `</div><div class="ecard-options">${chips}</div></div>`
  );
}

function renderElementsCard(element, current) {
  const cardView = current.card;
  const rows = cardView.rows ?? [];
  if (state.elementsChoiceUid !== current.uid) {
    state.elementsChoiceUid = current.uid;
    state.elementsChoices = initialElementsChoices(rows, current.draft);
  }
  const feedback = feedbackFor(current.uid);
  const final = Boolean(feedback && feedback.kind !== "retry");
  const checkable = current.list === "history" || isLive(current);
  const allChosen = elementsAllChosen(rows, state.elementsChoices);
  const score = elementsScoreText(feedback);
  const center = final
    ? `<span class="ecard-center">` +
      `<span class="ecard-score">${escapeHtml(score)}</span>` +
      `<button class="next check" id="card-clear" type="button">Clear</button>` +
      `</span>`
    : `<button class="next check" id="card-check" type="button" ${allChosen && checkable ? "" : "disabled"}>Check</button>`;
  element.innerHTML = `
    <div class="card-head">
      <div class="title-he-wrap"><span class="type-mark"></span><span class="card-title-he he">${CARD_TITLES.E.he}</span></div>
      <span class="card-title-en">${CARD_TITLES.E.en}</span>
    </div>
    <div class="family-row">
      <span class="fam-he he">${escapeHtml(cardView.family_he ?? "")}</span>
      <span class="factline">${escapeHtml(factline(cardView))}</span>
      <span class="fam-en ltr">${escapeHtml(cardView.family ?? "")}</span>
    </div>
    <div class="card-main-e">
      <figure class="sticker">
        <div class="plate">${illustration(cardView.species_id, cardView.english ?? cardView.latin)}</div>
      </figure>
      <div class="content">
        <div class="latin-line">
          <h1 class="latin"><span class="ltr">${escapeHtml(cardView.latin ?? "")}</span></h1>
        </div>
        <div class="name-pair">
          <span class="he">${escapeHtml(cardView.hebrew ?? current.hebrew ?? "")}</span>
          <span class="sep">·</span>
          <span class="en-name ltr">${escapeHtml(cardView.english ?? "")}</span>
        </div>
        <div class="ecard-instruction">
          <span class="he">${INSTRUCTIONS.E.he}</span>
          <span class="sep">·</span>
          <span class="ltr">${INSTRUCTIONS.E.en}</span>
        </div>
        <div class="ecard-rows">
          ${rows.map((row) => renderElementsRow(row, feedback, checkable)).join("")}
        </div>
      </div>
    </div>
    ${cardFoot({ center })}`;
  if (final) {
    $("#card-clear").addEventListener("click", clearCheckedCard);
  } else {
    for (const chip of element.querySelectorAll(".gloss-chip")) {
      chip.addEventListener("click", () => selectElementsChip(chip, rows));
    }
    $("#card-check").addEventListener("click", submitElements);
  }
  $("#next").addEventListener("click", () => advanceFocus(1));
  $("#prev").addEventListener("click", () => advanceFocus(-1));
}

function selectElementsChip(chip, rows) {
  const row = chip.closest(".ecard-row");
  if (!row) {
    return;
  }
  chooseElementsOption(row.dataset.element, chip.dataset.option);
  for (const other of row.querySelectorAll(".gloss-chip")) {
    const selected = other === chip;
    other.classList.toggle("is-selected", selected);
    other.setAttribute("aria-pressed", selected ? "true" : "false");
  }
  const check = $("#card-check");
  if (check) {
    check.disabled = !elementsAllChosen(rows, state.elementsChoices);
  }
}

/* R card: Hebrew/English prompt, five Latin options. The Worker returns the
 * checked card as the window focus, so the first wrong stays in place with its
 * attempt label and a bilingual hint. */
function renderRecognizeCard(element, current) {
  const cardView = current.card;
  if (state.rChoiceUid !== current.uid) {
    state.rChoiceUid = current.uid;
    state.rChoice = initialRecognizeChoice(cardView, current.draft);
  }
  const feedback = feedbackFor(current.uid);
  const checkable = current.list === "history" || isLive(current);
  const model = recognizeViewModel(cardView, {
    choice: state.rChoice,
    feedback,
    checkable,
  });
  const attempt = current.attempt ?? 1;
  const center = model.final
    ? `<button class="next check" id="card-clear" type="button">Clear</button>`
    : `<button class="next check" id="card-check" type="button" ${state.rChoice && checkable ? "" : "disabled"}>Check <span class="r-attempt">(${attempt}/2)</span></button>`;
  const options = model.options
    .map((option) => {
      const classes = ["r-option"];
      if (option.retryWrong) {
        classes.push("is-wrong");
      }
      if (option.selected) {
        classes.push("is-selected");
      }
      if (option.correct) {
        classes.push("is-correct");
      }
      if (option.finalWrong) {
        classes.push("is-wrong");
      }
      return (
        `<button class="${classes.join(" ")}" type="button" ` +
        `data-species="${escapeHtml(option.speciesId)}" ` +
        `${option.disabled ? "disabled" : ""}>` +
        `<span class="r-latin ltr">${escapeHtml(option.latin)}</span></button>`
      );
    })
    .join("");
  const hint = model.hint
    ? `<span class="he">${model.hint.he}</span><span class="sep">·</span><span class="ltr">${model.hint.en}</span>`
    : "";
  element.innerHTML = `
    <div class="card-head">
      <div class="title-he-wrap"><span class="type-mark"></span><span class="card-title-he he">${CARD_TITLES.R.he}</span></div>
      <span class="card-title-en">${CARD_TITLES.R.en}</span>
    </div>
    <div class="family-row">
      <span class="fam-he he">${escapeHtml(cardView.family_he ?? "")}</span>
      <span class="factline">${escapeHtml(factline(cardView))}</span>
      <span class="fam-en ltr">${escapeHtml(cardView.family ?? "")}</span>
    </div>
    <div class="card-main-r">
      <figure class="sticker">
        <div class="plate">${illustration(cardView.species_id, cardView.english ?? cardView.hebrew)}</div>
      </figure>
      <div class="content">
        <div class="r-prompt">
          <span class="r-hebrew he">${escapeHtml(cardView.hebrew ?? current.hebrew ?? "")}</span>
          <span class="r-english ltr">${escapeHtml(cardView.english ?? "")}</span>
        </div>
        <div class="ecard-instruction">
          <span class="he">${INSTRUCTIONS.R.he}</span>
          <span class="sep">·</span>
          <span class="ltr">${INSTRUCTIONS.R.en}</span>
        </div>
        <div class="r-options">${options}</div>
        <div class="${model.hintClass}">${hint}</div>
      </div>
    </div>
    ${cardFoot({ center })}`;
  if (model.final) {
    $("#card-clear").addEventListener("click", clearCheckedCard);
  } else {
    for (const button of element.querySelectorAll(".r-option")) {
      button.addEventListener("click", () =>
        selectRecognizeOption(button, element),
      );
    }
    $("#card-check").addEventListener("click", submitRecognize);
  }
  $("#next").addEventListener("click", () => advanceFocus(1));
  $("#prev").addEventListener("click", () => advanceFocus(-1));
}

function selectRecognizeOption(button, element) {
  chooseRecognizeOption(button.dataset.species);
  for (const other of element.querySelectorAll(".r-option")) {
    const selected = other === button;
    other.classList.toggle("is-selected", selected);
  }
  const check = $("#card-check");
  if (check) {
    check.disabled = !state.rChoice;
  }
}

/* C card: the scaffold is the input. The Worker owns grading and the retry
 * attempt; the browser keeps letters and caret in shared state and renders
 * the shared line model. */
function constructPart(part, inner, slotWidth) {
  const letters = Math.max(1, part.length);
  const width = letters * slotWidth + Math.max(0, letters - 1);
  return `<div class="c-part" style="width:${width}px">${inner}</div>`;
}

function constructClues(layout) {
  return (
    `<div class="c-clues">` +
    layout.words
      .map(
        (parts) =>
          `<div class="c-word">` +
          parts
            .map(({ part }) =>
              constructPart(
                part,
                `<span class="c-clue-he he">${escapeHtml(part.hebrew ?? "")}</span>` +
                  `<span class="c-clue-en ltr">${escapeHtml(part.english ?? "")}</span>`,
                layout.slotWidth,
              ),
            )
            .join("") +
          `</div>`,
      )
      .join("") +
    `</div>`
  );
}

function constructLine(layout, position, line) {
  if (!line.present) {
    return `<div class="c-line c-line--${position}"></div>`;
  }
  const cells = constructLineCells(layout, line);
  const words = layout.words
    .map(
      (parts) =>
        `<div class="c-word">` +
        parts
          .map(({ part, slots }) =>
            constructPart(
              part,
              `<span class="c-slots">` +
                slots
                  .map((slot) => {
                    const cell = cells[slot.index];
                    return (
                      `<span class="${cell.classes.join(" ")}" ` +
                      `data-index="${cell.index}">${escapeHtml(cell.value)}</span>`
                    );
                  })
                  .join("") +
                `</span>`,
              layout.slotWidth,
            ),
          )
          .join("") +
        `</div>`,
    )
    .join("");
  const extra = line.className ? ` ${line.className}` : "";
  return `<div class="c-line c-line--${position}${extra}">${words}</div>`;
}

function renderConstructCard(element, current) {
  const isNewCard = state.cUid !== current.uid;
  if (isNewCard) {
    state.cUid = current.uid;
    state.cLetters = {};
    state.cCaret = 0;
  }
  const cardView = current.card;
  const layout = constructLayout(cardView);
  layout.slotWidth = constructSlotWidth(
    layout,
    element.clientWidth - 68 - 285 - 36,
  );
  const slotFont = Math.max(16, Math.round(layout.slotWidth * 1.3));
  if (isNewCard && typeof current.draft === "string" && current.draft) {
    const restored = restoreConstructState(layout, current.draft);
    state.cLetters = restored.letters;
    state.cCaret = restored.caret;
  }
  state.cCaret = Math.max(
    0,
    Math.min(layout.flat.length, state.cCaret),
  );
  const feedback = feedbackFor(current.uid);
  const checkable = current.list === "history" || isLive(current);
  const model = constructViewModel(layout, {
    letters: state.cLetters,
    caret: state.cCaret,
    feedback,
    firstAttempt: state.cFirstAttempt,
    checkable,
  });
  const active = model.active;
  const attempt = current.attempt ?? 1;
  const center = model.final
    ? `<button class="next check" id="card-clear" type="button">Clear</button>`
    : `<button class="next check" id="card-check" type="button" ${model.complete && checkable ? "" : "disabled"}>Check <span class="c-attempt">(${attempt}/2)</span></button>`;

  let status = "";
  let statusClass = "c-status";
  if (model.status) {
    if (model.statusCorrect) {
      statusClass += " is-correct";
    }
    status =
      `<span class="he">${model.status.he}</span><span class="sep">·</span>` +
      `<span class="ltr">${model.status.en}</span>`;
  }

  element.innerHTML = `
    <div class="card-head">
      <div class="title-he-wrap"><span class="type-mark"></span><span class="card-title-he he">${CARD_TITLES.C.he}</span></div>
      <span class="card-title-en">${CARD_TITLES.C.en}</span>
    </div>
    <div class="family-row">
      <span class="fam-he he">${escapeHtml(cardView.family_he ?? "")}</span>
      <span class="factline">${escapeHtml(factline(cardView))}</span>
      <span class="fam-en ltr">${escapeHtml(cardView.family ?? "")}</span>
    </div>
    <div class="card-main-c">
      <figure class="sticker">
        <div class="plate">${illustration(cardView.species_id, cardView.english ?? cardView.hebrew)}</div>
      </figure>
      <div class="content">
        <div class="c-prompt">
          <span class="c-hebrew he">${escapeHtml(cardView.hebrew ?? current.hebrew ?? "")}</span>
          <span class="c-english ltr">${escapeHtml(cardView.english ?? "")}</span>
        </div>
        <div class="ecard-instruction">
          <span class="he">${INSTRUCTIONS.C.he}</span>
          <span class="sep">·</span>
          <span class="ltr">${INSTRUCTIONS.C.en}</span>
        </div>
        <div class="c-scaffold" tabindex="${active ? "0" : "-1"}" role="group" aria-label="Latin answer scaffold" style="--c-slot-w:${layout.slotWidth}px;--c-slot-font:${slotFont}px">
          ${constructClues(layout)}
          ${constructLine(layout, "top", model.top)}
          ${constructLine(layout, "middle", model.middle)}
          ${constructLine(layout, "bottom", model.bottom)}
        </div>
        <div class="${statusClass}" aria-live="polite">${status}</div>
      </div>
    </div>
    ${cardFoot({ center })}`;

  if (model.final) {
    $("#card-clear").addEventListener("click", clearCheckedCard);
  } else {
    const scaffold = element.querySelector(".c-scaffold");
    $("#card-check").addEventListener("click", submitConstruct);
    scaffold.addEventListener("click", (event) => {
      const slot = event.target.closest(".c-slot");
      if (!slot) {
        return;
      }
      state.cCaret = Number(slot.dataset.index);
      renderConstructCard(element, current);
    });
    scaffold.addEventListener("keydown", (event) => {
      if (!checkable) {
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      const result = applyConstructKey(
        layout,
        { letters: state.cLetters, caret: state.cCaret },
        event.key,
      );
      if (!result.handled) {
        return;
      }
      event.preventDefault();
      state.cLetters = result.state.letters;
      state.cCaret = result.state.caret;
      if (event.key === "Enter") {
        if (result.action === "submit") {
          submitConstruct();
        }
        return;
      }
      renderConstructCard(element, current);
    });
    if (active) {
      scaffold.focus({ preventScroll: true });
    }
  }
  $("#next").addEventListener("click", () => advanceFocus(1));
  $("#prev").addEventListener("click", () => advanceFocus(-1));
}

/* F card: the final test, typed as one line. Three fixed rows hold the first
 * wrong, the input and the correct answer; the Worker owns grading and retry.
 * Check accepts any non-empty answer, including an incomplete one. */
function renderDiffParts(parts, kind) {
  return parts
    .map(({ char, marked }) =>
      marked && !/\s/.test(char)
        ? `<span class="f-letter ${kind}">${escapeHtml(char)}</span>`
        : escapeHtml(char),
    )
    .join("");
}

function produceLine(text, className, { html = null } = {}) {
  return (
    `<div class="f-line ${className}">` +
    `<span class="f-name ltr">${html ?? escapeHtml(text)}</span></div>`
  );
}

function produceEmptyLine(position) {
  return `<div class="f-line is-empty f-line--${position}"></div>`;
}

function renderProduceCard(element, current) {
  if (state.fUid !== current.uid) {
    state.fUid = current.uid;
    state.fText = typeof current.draft === "string" ? current.draft : "";
  }
  const cardView = current.card;
  const feedback = feedbackFor(current.uid);
  const checkable = current.list === "history" || isLive(current);
  const model = produceViewModel({
    feedback,
    firstAttempt: state.fFirstAttempt,
    text: state.fText,
    checkable,
  });
  const active = model.active;
  const attempt = current.attempt ?? 1;
  const center = model.final
    ? `<button class="next check" id="card-clear" type="button">Clear</button>`
    : `<button class="next check" id="card-check" type="button" ${String(state.fText ?? "").trim() && checkable ? "" : "disabled"}>Check <span class="f-attempt">(${attempt}/2)</span></button>`;

  const topLine = model.top.present
    ? produceLine(model.top.text, `${model.top.className} f-line--top`)
    : produceEmptyLine("top");
  let middleLine;
  if (model.middle.kind === "input") {
    middleLine = `
      <div class="f-line is-active f-line--middle">
        <input class="f-input ltr" id="f-input" name="response" type="text"
          dir="ltr" autocomplete="off" autocapitalize="none"
          spellcheck="false" placeholder="Latin name"
          aria-label="Latin name" value="${escapeHtml(state.fText)}">
      </div>`;
  } else if (model.middle.kind === "diff") {
    middleLine = produceLine("", "is-near f-line--middle", {
      html: renderDiffParts(model.middle.parts, "is-wrong"),
    });
  } else {
    middleLine = produceLine(
      model.middle.text,
      `${model.middle.className} f-line--middle`,
    );
  }
  let bottomLine = produceEmptyLine("bottom");
  if (model.bottom.present) {
    if (model.bottom.kind === "diff") {
      bottomLine = produceLine(
        "",
        `${model.bottom.className} f-line--bottom`,
        { html: renderDiffParts(model.bottom.parts, "is-correct") },
      );
    } else {
      bottomLine = produceLine(
        model.bottom.text,
        `${model.bottom.className} f-line--bottom`,
      );
    }
  }

  let status = "";
  let statusClass = "f-status";
  if (model.status) {
    if (model.statusCorrect) {
      statusClass += " is-correct";
    }
    status =
      `<span class="he">${model.status.he}</span><span class="sep">·</span>` +
      `<span class="ltr">${model.status.en}</span>`;
  }

  element.innerHTML = `
    <div class="card-head">
      <div class="title-he-wrap"><span class="type-mark"></span><span class="card-title-he he">${CARD_TITLES.F.he}</span></div>
      <span class="card-title-en">${CARD_TITLES.F.en}</span>
    </div>
    <div class="family-row">
      <span class="fam-he he">${escapeHtml(cardView.family_he ?? "")}</span>
      <span class="factline">${escapeHtml(factline(cardView))}</span>
      <span class="fam-en ltr">${escapeHtml(cardView.family ?? "")}</span>
    </div>
    <div class="card-main-f">
      <figure class="sticker">
        <div class="plate">${illustration(cardView.species_id, cardView.english ?? cardView.hebrew)}</div>
      </figure>
      <div class="content">
        <div class="f-prompt">
          <span class="f-hebrew he">${escapeHtml(cardView.hebrew ?? current.hebrew ?? "")}</span>
          <span class="f-english ltr">${escapeHtml(cardView.english ?? "")}</span>
        </div>
        <div class="ecard-instruction">
          <span class="he">${INSTRUCTIONS.F.he}</span>
          <span class="sep">·</span>
          <span class="ltr">${INSTRUCTIONS.F.en}</span>
        </div>
        <div class="f-answer">
          ${topLine}
          ${middleLine}
          ${bottomLine}
        </div>
        <div class="${statusClass}" aria-live="polite">${status}</div>
      </div>
    </div>
    ${cardFoot({ center })}`;

  if (model.final) {
    $("#card-clear").addEventListener("click", clearCheckedCard);
  } else {
    const input = $("#f-input");
    const check = $("#card-check");
    const sync = () => {
      state.fText = input.value;
      if (check) {
        check.disabled = !checkable || !input.value.trim();
      }
    };
    input.addEventListener("input", sync);
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        if (input.value.trim()) {
          submitProduce();
        }
      }
    });
    $("#card-check").addEventListener("click", submitProduce);
    sync();
    if (active) {
      input.focus({ preventScroll: true });
    }
  }
  $("#next").addEventListener("click", () => advanceFocus(1));
  $("#prev").addEventListener("click", () => advanceFocus(-1));
}

/* Look-ahead timeline: history left, fixed lens centre, future right. */
function timelineCard(entry, distance = 0) {
  if (!entry) {
    return "";
  }
  const kind = isLive(entry)
    ? "current"
    : entry.list === "history"
      ? "history"
      : "future";
  const depth = Math.min(Math.abs(distance), 3);
  const type = escapeHtml(entry.type);
  const name = escapeHtml(entry.hebrew ?? "");
  const label = escapeHtml(`${entry.type} · ${entry.hebrew ?? ""}`);
  return (
    `<span class="timeline-card timeline-card--${kind} timeline-card--d${depth}" ` +
    `data-uid="${escapeHtml(entry.uid)}" style="--type: var(--t-${type})" title="${label}">` +
    `<span class="timeline-letter">(${type})</span>` +
    `<span class="timeline-name he">${name}</span></span>`
  );
}

function timelineCell(entry, distance = 0) {
  return (
    `<span class="timeline-cell">` +
    `${timelineCard(entry, distance)}</span>`
  );
}

function stepIcon(direction) {
  const path = direction === "prev" ? "M15 5 8 12l7 7" : "M9 5l7 7-7 7";
  return (
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
    `<path d="${path}"/></svg>`
  );
}

function monocularIcon() {
  // Angled field scope: eyepiece up-left, tapered body, objective ring.
  return (
    '<svg class="monocular" viewBox="0 0 24 24" fill="none" ' +
    'stroke="currentColor" stroke-width="1.5" stroke-linecap="round" ' +
    'stroke-linejoin="round">' +
    '<rect x="-3.4" y="-1.4" width="6.8" height="2.8" rx="1" ' +
    'transform="translate(4.6 9.4) rotate(45)"/>' +
    '<path d="M5.2 9.9 L17.3 7.9 Q18.6 7.8 18.6 9.1 V14.9 ' +
    'Q18.6 16.2 17.3 16.1 L5.2 14.1 Q4.1 13.9 4.1 12.9 V11.1 ' +
    'Q4.1 10.1 5.2 9.9 Z" fill="var(--bg)"/>' +
    '<ellipse cx="18.6" cy="12" rx="1.9" ry="4.6"/>' +
    '<path d="M10.8 9 V15"/>' +
    "</svg>"
  );
}

const REDUCED_MOTION =
  window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
const TIMELINE_SHIFT_MS = 300;
const TIMELINE_SHIFT_EASING = "cubic-bezier(.22,.61,.36,1)";

function renderTimeline({ shift = 0 } = {}) {
  const container = $("#timeline");
  const active = state.window?.focus;
  if (!container || !active) {
    if (container) {
      container.innerHTML = "";
    }
    return;
  }
  const cards = state.window.cards ?? [];
  const focusPosition = cards.findIndex((card) => card.uid === active.uid);
  if (focusPosition < 0) {
    container.innerHTML = "";
    return;
  }
  const collapsed = view.lookaheadCollapsed;
  const animate =
    shift !== 0 &&
    !collapsed &&
    !REDUCED_MOTION &&
    container.querySelector(".timeline-cell") !== null;
  const containerRect = container.getBoundingClientRect();
  let pitch = 0;
  const previous = new Map();
  if (animate) {
    const cells = container.querySelectorAll(".timeline-cell");
    if (cells.length >= 2) {
      pitch =
        cells[1].getBoundingClientRect().left -
        cells[0].getBoundingClientRect().left;
    }
    for (const node of container.querySelectorAll(
      ".timeline-card[data-uid]",
    )) {
      previous.set(node.dataset.uid, {
        rect: node.getBoundingClientRect(),
        node,
        side: node.closest(".timeline-cell") !== null,
      });
    }
  }
  const left = [-3, -2, -1]
    .map((offset) => {
      const at = focusPosition + offset;
      return timelineCell(at >= 0 ? cards[at] : null, offset);
    })
    .join("");
  const right = [1, 2, 3]
    .map((offset) => {
      const at = focusPosition + offset;
      return timelineCell(at < cards.length ? cards[at] : null, offset);
    })
    .join("");
  const focus = cards[focusPosition] ?? active;
  const prevAllowed = canPrev();
  const nextAllowed = canNext();
  const lensBody = collapsed
    ? monocularIcon()
    : timelineCard(focus, 0);
  container.classList.toggle("is-collapsed", collapsed);
  container.innerHTML = `
    ${left}
    <span class="timeline-center">
      <button class="timeline-step" id="timeline-prev" type="button" aria-label="Previous card" ${prevAllowed ? "" : "disabled"}>${stepIcon("prev")}</button>
      <button class="lens${collapsed ? " lens--collapsed" : ""}" id="timeline-lens" type="button" aria-expanded="${!collapsed}" title="${collapsed ? "Expand look-ahead" : "Collapse look-ahead"}" style="--type: var(--t-${escapeHtml(focus?.type ?? "L")})">
        ${lensBody}
      </button>
      <button class="timeline-step" id="timeline-next" type="button" aria-label="Next card" ${nextAllowed ? "" : "disabled"}>${stepIcon("next")}</button>
    </span>
    ${right}
  `;
  $("#timeline-prev").addEventListener("click", () => advanceFocus(-1));
  $("#timeline-next").addEventListener("click", () => advanceFocus(1));
  $("#timeline-lens").addEventListener("click", () => {
    view.lookaheadCollapsed = !view.lookaheadCollapsed;
    renderTimeline();
  });
  if (!animate || pitch <= 0) {
    return;
  }
  // FLIP: every card that is still visible starts at its old position and
  // size; new ones enter one slot off the edge; the card that left the window
  // slides out and fades. The centre slot does not move, so the strip reads
  // as sliding and growing/shrinking behind the focus.
  const seen = new Set();
  for (const node of container.querySelectorAll(
    ".timeline-card[data-uid]",
  )) {
    const uid = node.dataset.uid;
    seen.add(uid);
    const rect = node.getBoundingClientRect();
    const old = previous.get(uid);
    let dx = shift * pitch;
    let scale = "";
    if (old) {
      dx =
        old.rect.left +
        old.rect.width / 2 -
        (rect.left + rect.width / 2);
      const sx = old.rect.width / rect.width;
      const sy = old.rect.height / rect.height;
      if (Math.abs(sx - 1) > 0.01 || Math.abs(sy - 1) > 0.01) {
        scale = ` scale(${sx}, ${sy})`;
      }
    }
    node.animate(
      [
        { transform: `translateX(${dx}px)${scale}` },
        { transform: "none" },
      ],
      { duration: TIMELINE_SHIFT_MS, easing: TIMELINE_SHIFT_EASING },
    );
  }
  for (const [uid, old] of previous) {
    if (seen.has(uid) || !old.side) {
      continue;
    }
    const clone = old.node.cloneNode(true);
    Object.assign(clone.style, {
      position: "absolute",
      left: `${old.rect.left - containerRect.left}px`,
      top: `${old.rect.top - containerRect.top}px`,
      width: `${old.rect.width}px`,
      height: `${old.rect.height}px`,
      margin: "0",
      pointerEvents: "none",
    });
    container.appendChild(clone);
    const animation = clone.animate(
      [
        {
          transform: "translateX(0)",
          opacity: getComputedStyle(clone).opacity,
        },
        { transform: `translateX(${-shift * pitch}px)`, opacity: 0 },
      ],
      { duration: TIMELINE_SHIFT_MS, easing: TIMELINE_SHIFT_EASING },
    );
    animation.addEventListener("finish", () => clone.remove());
  }
}

/* Search views. Query execution, selection and session creation are shared. */
let searchTimer = 0;

function clearSearch() {
  window.clearTimeout(searchTimer);
  const input = $("#search-input");
  if (input.value !== "") {
    input.value = "";
  }
  resetSearch();
}

function renderEmptySearch() {
  $("#results").innerHTML =
    '<div class="results-empty">Type to search birds.</div>';
  $("#panel").innerHTML = "";
  updateQueryActions();
}

function updateQueryActions() {
  const button = $("#q-session");
  if (button) {
    button.disabled = state.search.query.trim() === "";
  }
}

function onSearchInput(event) {
  window.clearTimeout(searchTimer);
  const query = event.target.value;
  if (query.trim() === "") {
    clearSearch();
    return;
  }
  searchTimer = window.setTimeout(() => {
    runSearch(query);
  }, 220);
}

function renderResults() {
  const container = $("#results");
  const birds = state.search.birds;
  if (birds.length === 0) {
    container.innerHTML =
      '<div class="results-empty">No birds match this search.</div>';
    return;
  }
  const terms = searchTerms(state.search.query);
  container.innerHTML = birds
    .map(
      (bird, index) => `
    <div class="result-row${bird === state.search.selected ? " selected" : ""}" data-index="${index}">
      <span class="r-latin ltr">${highlight(bird.latin, terms)}${matchNote(bird, terms)}</span>
      <span class="r-order ltr">${highlight(bird.order, terms)}</span>
      <span class="r-family-cell">
        <span class="r-family ltr">${highlight(bird.family, terms)}</span>
        <span class="r-family-he he">${highlight(bird.family_he, terms)}</span>
      </span>
      <span class="r-en ltr">${highlight(bird.english ?? "", terms)}</span>
      <span class="r-he he">${highlight(bird.hebrew ?? "", terms)}</span>
    </div>`,
    )
    .join("");
  for (const row of container.querySelectorAll(".result-row")) {
    row.addEventListener("click", () => {
      selectSearchBird(birds[Number(row.dataset.index)]);
    });
  }
}

function renderPanel() {
  const bird = state.search.selected;
  const panel = $("#panel");
  if (!bird) {
    panel.innerHTML = "";
    return;
  }
  const tokens = bird.tokens ?? [];
  if (!state.selectedToken && tokens.length > 0) {
    state.selectedToken = tokens[0];
  }
  const selected = state.selectedToken;
  panel.innerHTML = `
    <div class="panel-info">
      <span class="panel-kicker">selected bird</span>
      <div class="panel-latin ltr">${escapeHtml(bird.latin)}</div>
      <div class="panel-common"><span class="en ltr">${escapeHtml(bird.english ?? "")}</span> · <span class="he">${escapeHtml(bird.hebrew ?? "")}</span></div>
      <span class="panel-label panel-label--parts">parts</span>
      <div class="token-row">
        ${tokens
          .map((token, index) => {
            const classes = ["token"];
            if (PART_KINDS.has(token.kind)) {
              classes.push("token--part");
            }
            if (HEBREW_KINDS.has(token.kind)) {
              classes.push("he");
            }
            if (
              selected &&
              token.kind === selected.kind &&
              token.text === selected.text
            ) {
              classes.push("selected");
            }
            return `<button class="${classes.join(" ")}" type="button" data-index="${index}">${escapeHtml(token.text)}</button>`;
          })
          .join("")}
      </div>
      <div class="panel-create">
        <span class="panel-label">create from <b class="sel-name">${escapeHtml(selected?.text ?? "—")}</b></span>
        <div class="create-grid">
          <button class="create-btn create-btn--session" type="button" ${selected ? "" : "disabled"}><span class="dot dot--neutral"></span>Session</button>
        </div>
      </div>
    </div>
    <figure class="panel-sticker">
      <div class="plate">${illustration(bird.species_id, bird.english ?? bird.latin)}</div>
    </figure>`;
  for (const button of panel.querySelectorAll(".token")) {
    button.addEventListener("click", () => {
      selectSearchToken(tokens[Number(button.dataset.index)]);
    });
  }
  panel.querySelector(".token.selected")?.scrollIntoView({
    block: "nearest",
    inline: "nearest",
  });
  panel
    .querySelector(".create-btn--session")
    .addEventListener("click", () => {
      if (selected) {
        createSessionFromSearch(selected.text);
      }
    });
}

/* Session drawer. */
function sessionRow(session) {
  const id = session.session_id;
  const current = id === state.sessionId;
  const isDefault = id === "default";
  const open = view.drawerRow === id;
  const unnamed = !session.name;
  const label = unnamed
    ? `unnamed<span class="sid">${escapeHtml(id.slice(-4))}</span>`
    : escapeHtml(session.name);
  const completed = session.status === "completed";
  const meta = completed
    ? "completed"
    : `${session.percent_completed ?? 0}%`;
  const details = !open
    ? ""
    : `<div class="srow-details">
        <div class="facts">
          <span class="fact"><span class="k">created from</span><span class="v">${escapeHtml(session.created_from ?? "—")}</span></span>
          <span class="fact"><span class="k">created</span><span class="v">${formatDate(session.created_at)}</span></span>
          <span class="fact"><span class="k">last visited</span><span class="v">${formatVisited(session.updated_at)}</span></span>
          <span class="fact"><span class="k">active cap</span><span class="v">${session.active_cap ?? "—"}</span></span>
        </div>
        ${rowActions(session, current, isDefault)}
      </div>`;
  return `
    <div class="srow${current ? " current" : ""}${unnamed ? " untitled" : ""}${open ? " open" : ""}" data-id="${escapeHtml(id)}">
      <button class="srow-top" type="button" aria-expanded="${open}">
        <span class="srow-name"><span class="sname">${label}</span>${current ? '<span class="tag">current</span>' : ""}</span>
        <span class="smeta${completed ? " completed" : ""}">${meta}</span>
        <span class="chev">${open ? "▾" : "▸"}</span>
      </button>
      ${details}
    </div>`;
}

function rowActions(session, current, isDefault) {
  const id = session.session_id;
  if (view.confirmDeleteId === id) {
    return `<div class="delete-confirm">
      <span class="current-note">${current ? "Delete and switch to default?" : "Delete this session?"}</span>
      <button class="action-switch" type="button" data-action="confirm-delete">Delete</button>
      <button class="action" type="button" data-action="cancel-delete">Cancel</button>
    </div>`;
  }
  if (view.renamingId === id) {
    return `<div class="rename-row">
      <input class="rename-input" id="rename-input" type="text" value="${escapeHtml(session.name ?? "")}" placeholder="Session name" autocomplete="off">
      <button class="action-switch" type="button" data-action="save-rename">Save</button>
      <button class="action" type="button" data-action="cancel-rename">Cancel</button>
    </div>`;
  }
  const buttons = [];
  if (!current) {
    buttons.push(
      '<button class="action-switch" type="button" data-action="switch">Switch to</button>',
    );
  }
  if (isDefault) {
    buttons.push('<span class="protected-note">protected</span>');
  } else {
    buttons.push(
      '<button class="action" type="button" data-action="rename">Rename</button>',
    );
    buttons.push(
      '<button class="action" type="button" data-action="delete">Delete</button>',
    );
  }
  return `<div class="srow-actions">${buttons.join("")}</div>`;
}

function updateSortUI() {
  for (const [id, key] of [
    ["sort-name", "name"],
    ["sort-visited", "visited"],
  ]) {
    const button = $(`#${id}`);
    if (!button) {
      continue;
    }
    const active = view.drawerSort.key === key;
    button.classList.toggle("active", active);
    for (const arrow of button.querySelectorAll("[data-dir]")) {
      arrow.classList.toggle(
        "on",
        active && arrow.dataset.dir === view.drawerSort.dir,
      );
    }
  }
}

function toggleDrawerSort(key) {
  view.drawerSort = nextDrawerSort(view.drawerSort, key);
  saveDrawerSort(view.drawerSort);
  renderDrawer();
}

function renderDrawer() {
  const list = $("#drawer-list");
  if (!list) {
    return;
  }
  const sessions = orderedSessions(state.sessions, view.drawerSort);
  list.innerHTML =
    sessions.length === 0
      ? '<div class="drawer-empty">No sessions.</div>'
      : sessions.map(sessionRow).join("");
  updateSortUI();
  for (const button of list.querySelectorAll(".srow-top")) {
    button.addEventListener("click", () => {
      const id = button.closest(".srow")?.dataset.id;
      if (!id) {
        return;
      }
      view.drawerRow = view.drawerRow === id ? null : id;
      view.renamingId = null;
      view.confirmDeleteId = null;
      renderDrawer();
      const top = [...list.querySelectorAll(".srow-top")].find(
        (candidate) =>
          candidate.closest(".srow")?.dataset.id === view.drawerRow,
      );
      top?.focus();
    });
  }
  for (const button of list.querySelectorAll("[data-action]")) {
    button.addEventListener("click", () => {
      const id = button.closest(".srow")?.dataset.id;
      if (id) {
        handleRowAction(id, button.dataset.action);
      }
    });
  }
  const rename = list.querySelector("#rename-input");
  if (rename) {
    rename.focus();
    rename.select();
    rename.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        const id = rename.closest(".srow")?.dataset.id;
        if (id) {
          saveRename(id);
        }
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        view.renamingId = null;
        renderDrawer();
      }
    });
  }
}

async function openDrawer() {
  if (view.drawerOpen) {
    return;
  }
  view.drawerOpen = true;
  view.renamingId = null;
  view.confirmDeleteId = null;
  $("#session-drawer").hidden = false;
  $("#drawer-scrim").hidden = false;
  $("#session-switch").setAttribute("aria-expanded", "true");
  $("#drawer-list").innerHTML =
    '<div class="drawer-empty">Loading sessions…</div>';
  try {
    await refreshSessions();
    view.drawerRow = state.sessionId;
    renderDrawer();
    const target =
      $("#drawer-list .srow.current .srow-top") ?? $("#drawer-close");
    target?.focus();
  } catch (error) {
    $("#drawer-list").innerHTML =
      '<div class="drawer-empty">Could not load sessions.</div>';
    showStatus(error.message);
  }
}

function closeDrawer() {
  if (!view.drawerOpen) {
    return;
  }
  view.drawerOpen = false;
  view.renamingId = null;
  view.confirmDeleteId = null;
  $("#session-drawer").hidden = true;
  $("#drawer-scrim").hidden = true;
  $("#session-switch").setAttribute("aria-expanded", "false");
  $("#session-switch").focus();
}

async function switchSession(id) {
  try {
    await switchToSession(id);
  } finally {
    closeDrawer();
  }
}

async function saveRename(id) {
  const input = $("#rename-input");
  const name = input ? input.value.trim() : "";
  const ok = await renameSession(id, name);
  if (!ok) {
    return;
  }
  view.renamingId = null;
  renderDrawer();
}

async function deleteSession(id) {
  const ok = await deleteSessionViaWorker(id);
  if (!ok) {
    return;
  }
  view.confirmDeleteId = null;
  view.drawerRow = state.sessionId;
  renderDrawer();
}

async function handleRowAction(id, action) {
  if (action === "switch") {
    await switchSession(id);
  } else if (action === "rename") {
    view.renamingId = id;
    view.confirmDeleteId = null;
    renderDrawer();
  } else if (action === "delete") {
    view.confirmDeleteId = id;
    view.renamingId = null;
    renderDrawer();
  } else if (action === "cancel-delete") {
    view.confirmDeleteId = null;
    renderDrawer();
  } else if (action === "cancel-rename") {
    view.renamingId = null;
    renderDrawer();
  } else if (action === "confirm-delete") {
    await deleteSession(id);
  } else if (action === "save-rename") {
    await saveRename(id);
  }
}

/* The guide is rendered from learn/USER-MANUAL.md at build time and fetched
 * the first time it is opened. It also opens automatically right after a
 * successful login, for newcomers; `auto` lets closing it continue on the
 * card. */
let guideHtml = null;
let guideAutoOpened = false;

async function openGuide({ auto = false } = {}) {
  if (view.guideOpen) {
    return;
  }
  if (view.drawerOpen) {
    closeDrawer();
  }
  view.guideOpen = true;
  guideAutoOpened = auto;
  $("#guide-scrim").hidden = false;
  $("#guide-dialog").hidden = false;
  $(".app").inert = true;
  $("#guide-close").focus();
  const body = $("#guide-body");
  if (guideHtml === null) {
    body.innerHTML = '<p class="guide-loading">Loading the guide…</p>';
    try {
      const response = await fetch(GUIDE_URL);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      guideHtml = await response.text();
    } catch (error) {
      if (view.guideOpen) {
        body.innerHTML =
          '<p class="guide-loading">Could not load the guide.</p>';
        $("#guide-close").focus();
      }
      return;
    }
  }
  if (!view.guideOpen) {
    return;
  }
  body.innerHTML = guideHtml;
  body.scrollTop = 0;
}

function closeGuide() {
  if (!view.guideOpen) {
    return;
  }
  const auto = guideAutoOpened;
  view.guideOpen = false;
  guideAutoOpened = false;
  $("#guide-scrim").hidden = true;
  $("#guide-dialog").hidden = true;
  $(".app").inert = false;
  if (auto) {
    const next = $("#next");
    if (next && !next.disabled) {
      next.focus({ preventScroll: true });
      return;
    }
  }
  const opener = $("#guide-open");
  if (opener) {
    opener.focus({ preventScroll: true });
  }
}

/* Pick the stored session, or the protected default, and load its current
 * card. Shared by the initial boot and a successful login; only the login
 * asks for the guide. */
async function startSession({ showGuide = false } = {}) {
  setUser(tokenUsername());
  try {
    await bootSession();
    hideLogin();
    if (showGuide) {
      await openGuide({ auto: true });
    }
  } catch (error) {
    if (error.status !== 401) {
      showStatus(error.message);
    }
  }
}

async function boot() {
  setHooks({
    renderSession,
    focusNext: focusNextIfAvailable,
    showStatus,
    clearStatus,
    renderResults,
    renderPanel,
    updateQueryActions,
    renderEmptySearch,
  });
  setUnauthorizedHandler(handleUnauthorized);
  view.drawerSort = readDrawerSort();
  renderEmptySearch();
  $("#search-input").addEventListener("input", onSearchInput);
  $("#search-input").addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      clearSearch();
    }
  });
  $("#search-clear").addEventListener("click", clearSearch);
  $("#q-session").addEventListener("click", () => {
    const query = state.search.query.trim();
    if (query) {
      createSessionFromSearch(query);
    }
  });
  $("#session-switch").addEventListener("click", () => {
    if (view.drawerOpen) {
      closeDrawer();
    } else {
      openDrawer();
    }
  });
  $("#drawer-close").addEventListener("click", closeDrawer);
  $("#drawer-scrim").addEventListener("click", closeDrawer);
  $("#guide-open").addEventListener("click", openGuide);
  $("#guide-close").addEventListener("click", closeGuide);
  $("#guide-scrim").addEventListener("click", closeGuide);
  $("#login-form").addEventListener("submit", submitLogin);
  $("#sign-out").addEventListener("click", signOut);
  $("#drawer-sign-out").addEventListener("click", signOut);
  $("#sort-name").addEventListener("click", () =>
    toggleDrawerSort("name"),
  );
  $("#sort-visited").addEventListener("click", () =>
    toggleDrawerSort("visited"),
  );
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") {
      return;
    }
    if (view.guideOpen) {
      closeGuide();
      return;
    }
    if (!view.drawerOpen) {
      return;
    }
    if (view.confirmDeleteId) {
      view.confirmDeleteId = null;
      renderDrawer();
      return;
    }
    closeDrawer();
  });
  let drag = null;
  const drawer = $("#session-drawer");
  const grip = $("#drawer-grip");
  grip.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    drag = {
      startX: event.clientX,
      width: drawer.getBoundingClientRect().width,
    };
    grip.setPointerCapture?.(event.pointerId);
  });
  window.addEventListener("pointermove", (event) => {
    if (!drag) {
      return;
    }
    const width = Math.max(
      360,
      Math.min(880, drag.width + event.clientX - drag.startX),
    );
    drawer.style.width = `${width}px`;
  });
  const endDrag = () => {
    drag = null;
  };
  window.addEventListener("pointerup", endDrag);
  window.addEventListener("pointercancel", endDrag);
  let constructResizeTimer = 0;
  window.addEventListener("resize", () => {
    window.clearTimeout(constructResizeTimer);
    constructResizeTimer = window.setTimeout(() => {
      const current = focusEntry();
      if (current?.type === "C") {
        renderCard(current);
      }
    }, 120);
  });
  if (!getToken()) {
    showLogin();
    return;
  }
  await startSession();
}

boot();
