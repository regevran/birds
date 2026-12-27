/* Mobile browser client: DOM views, touch input and event wiring over the
 * shared client core (../shared/). Separate from the desktop view client. */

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

/* Mobile-only view state. */
const view = {
  activeTab: "learn",
  drawerOpen: false,
  guideOpen: false,
  drawerRow: null,
  drawerSort: { key: "name", dir: "asc" },
  renamingId: null,
  confirmDeleteId: null,
};

const LOGIN_BIRD_CONTAINERS = {
  top: "#login-birds-top",
  bottom: "#login-birds-bottom",
};

const $ = (selector) => document.querySelector(selector);

function setUser(name) {
  const element = $("#drawer-user-name");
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
  const element = $("#status");
  if (element) {
    element.classList.remove("visible");
  }
}

/* Login screen. The mobile layout frames the card with the top and bottom
 * bird rows only; the side columns belong to the desktop client. */
let loginBirdsRendered = false;

function renderLoginBirds() {
  if (loginBirdsRendered) {
    return;
  }
  const rendered = [];
  for (const [group, containerId] of Object.entries(
    LOGIN_BIRD_CONTAINERS,
  )) {
    const container = $(containerId);
    if (!container) {
      continue;
    }
    container.innerHTML = LOGIN_BIRDS[group]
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
  const password = $("#login-password");
  if (password) {
    password.value = "";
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

async function startSession({ showGuide = false } = {}) {
  setUser(tokenUsername());
  try {
    await bootSession();
    setActiveTab("learn");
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

/* Keep the answer surface visible above the on-screen keyboard. A second
 * pass after the keyboard finishes animating covers slower phones. */
function activeAnswerTarget() {
  const active = document.activeElement;
  if (!active || !active.matches?.(".f-input, .c-hidden-input")) {
    return null;
  }
  return active.classList.contains("c-hidden-input")
    ? document.querySelector("#card .c-scaffold")
    : active;
}

function keepVisible(element) {
  window.setTimeout(() => {
    element.scrollIntoView({ block: "center", inline: "nearest" });
  }, 60);
  window.setTimeout(() => {
    if (activeAnswerTarget()) {
      element.scrollIntoView({ block: "center", inline: "nearest" });
    }
  }, 350);
}

/* Tabs: both panes stay mounted; switching only toggles visibility, so the
 * card, drafts and (later) search results survive a switch. */
function setActiveTab(tab) {
  const active = tab === "search" ? "search" : "learn";
  if (active !== "search") {
    closeSheet(false);
  }
  view.activeTab = active;
  const learnTab = $("#tab-learn");
  const searchTab = $("#tab-search");
  const learnPane = $("#pane-learn");
  const searchPane = $("#pane-search");
  for (const [button, name] of [
    [learnTab, "learn"],
    [searchTab, "search"],
  ]) {
    if (!button) {
      continue;
    }
    const selected = active === name;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-selected", selected ? "true" : "false");
  }
  if (learnPane) {
    learnPane.hidden = active !== "learn";
  }
  if (searchPane) {
    searchPane.hidden = active !== "search";
  }
}

/* Footer navigation uses icon buttons; Check/Clear stays the centred text
 * action. The rules are the same as desktop. */
function navIcon(direction) {
  const path = direction === "prev" ? "M15 5 8 12l7 7" : "M9 5l7 7-7 7";
  return (
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ' +
    `aria-hidden="true"><path d="${path}"/></svg>`
  );
}

function cardFoot({ center = "", nextDisabled = !canNext() } = {}) {
  return `
    <div class="card-foot">
      <span class="foot-slot foot-slot--start">
        <button class="foot-nav" id="prev" type="button" aria-label="Previous card" title="Previous" ${canPrev() ? "" : "disabled"}>${navIcon("prev")}</button>
      </span>
      ${
        center
          ? `<span class="foot-slot foot-slot--center">${center}</span>`
          : ""
      }
      <span class="foot-slot foot-slot--end">
        <button class="foot-nav" id="next" type="button" aria-label="Next card" title="Next" ${nextDisabled ? "disabled" : ""}>${navIcon("next")}</button>
      </span>
    </div>`;
}

function bindFoot(current) {
  const next = $("#next");
  const prev = $("#prev");
  if (next) {
    next.addEventListener("click", () => {
      if (current?.type === "L") {
        learnNext();
      } else {
        advanceFocus(1);
      }
    });
  }
  if (prev) {
    prev.addEventListener("click", () => advanceFocus(-1));
  }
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

/* Session bar and card frame. */
function renderSession() {
  const session = state.window?.session;
  const name = session?.name || session?.session_id || "default";
  const nameEl = $(".session-name");
  if (nameEl) {
    nameEl.textContent = name;
  }
  const percent = session?.percent_completed ?? 0;
  const pct = $("#progress-pct");
  const fill = $("#progress-fill");
  if (pct) {
    pct.textContent = `${percent}%`;
  }
  if (fill) {
    fill.style.width = `${percent}%`;
  }
  renderCard(focusEntry());
  /* On a phone the card body scrolls; bring feedback (score, expected line,
   * status) into view after a check instead of leaving it below the fold. */
  if (state.feedback) {
    window.requestAnimationFrame(() => {
      const scroller = document.querySelector("#card .card-scroll");
      if (scroller) {
        scroller.scrollTop = scroller.scrollHeight;
      }
    });
  }
}

function cardFrame(cardView, title, plateAlt) {
  return `
    <div class="card-head">
      <div class="title-he-wrap"><span class="type-mark"></span><span class="card-title-he he">${title.he}</span></div>
      <span class="card-title-en">${title.en}</span>
    </div>
    <div class="family-row">
      <div class="family-names">
        <span class="fam-he he">${escapeHtml(cardView.family_he ?? "")}</span>
        <span class="fam-en ltr">${escapeHtml(cardView.family ?? "")}</span>
      </div>
      <div class="factline">${escapeHtml(factline(cardView))}</div>
    </div>
    <figure class="sticker">
      <div class="plate">${illustration(cardView.species_id, plateAlt)}</div>
    </figure>`;
}

function instruction(copy) {
  return (
    `<div class="ecard-instruction">` +
    `<span class="he">${copy.he}</span>` +
    `<span class="sep">·</span>` +
    `<span class="ltr">${copy.en}</span>` +
    `</div>`
  );
}

function statusMarkup(status, statusCorrect, baseClass) {
  if (!status) {
    return { className: baseClass, html: "" };
  }
  return {
    className: statusCorrect ? `${baseClass} is-correct` : baseClass,
    html:
      `<span class="he">${status.he}</span><span class="sep">·</span>` +
      `<span class="ltr">${status.en}</span>`,
  };
}

function renderCard(current) {
  const element = $("#card");
  if (!element) {
    return;
  }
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
  renderLearnCard(element, current);
}

/* L card: identity and the decomposition. */
function renderLearnCard(element, current) {
  const cardView = current.card;
  const groups = groupParts(cardView.parts, cardView.latin);
  element.innerHTML = `
    <div class="card-scroll">
      ${cardFrame(cardView, CARD_TITLES.L, cardView.english ?? cardView.latin)}
      <div class="card-content l-content">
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
  bindFoot(current);
  focusNextIfAvailable();
}

/* E card: one choice per element row. */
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
      `<button class="check-btn" id="card-clear" type="button">Clear</button>` +
      `</span>`
    : `<button class="check-btn" id="card-check" type="button" ${allChosen && checkable ? "" : "disabled"}>Check</button>`;
  element.innerHTML = `
    <div class="card-scroll">
      ${cardFrame(cardView, CARD_TITLES.E, cardView.english ?? cardView.latin)}
      <div class="card-content e-content">
        <div class="latin-line">
          <h1 class="latin"><span class="ltr">${escapeHtml(cardView.latin ?? "")}</span></h1>
        </div>
        <div class="name-pair">
          <span class="he">${escapeHtml(cardView.hebrew ?? current.hebrew ?? "")}</span>
          <span class="sep">·</span>
          <span class="en-name ltr">${escapeHtml(cardView.english ?? "")}</span>
        </div>
        ${instruction(INSTRUCTIONS.E)}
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
  bindFoot(current);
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

/* R card: Hebrew prompt, full-width Latin options. */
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
    ? `<button class="check-btn" id="card-clear" type="button">Clear</button>`
    : `<button class="check-btn" id="card-check" type="button" ${state.rChoice && checkable ? "" : "disabled"}>Check <span class="r-attempt">(${attempt}/2)</span></button>`;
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
    <div class="card-scroll">
      ${cardFrame(cardView, CARD_TITLES.R, cardView.english ?? cardView.hebrew)}
      <div class="card-content r-content">
        <div class="r-prompt">
          <span class="r-hebrew he">${escapeHtml(cardView.hebrew ?? current.hebrew ?? "")}</span>
          <span class="r-english ltr">${escapeHtml(cardView.english ?? "")}</span>
        </div>
        ${instruction(INSTRUCTIONS.R)}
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
  bindFoot(current);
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

/* C card: the scaffold is the input. On touch a visually hidden real input
 * receives focus and feeds the same letters and caret logic; typing updates
 * only the scaffold so the virtual keyboard stays open. */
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

function constructScaffoldHtml(layout, model) {
  return (
    constructClues(layout) +
    constructLine(layout, "top", model.top) +
    constructLine(layout, "middle", model.middle) +
    constructLine(layout, "bottom", model.bottom)
  );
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
  const cardWidth = element.clientWidth || window.innerWidth - 20;
  layout.slotWidth = constructSlotWidth(layout, cardWidth - 24 - 2);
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
    ? `<button class="check-btn" id="card-clear" type="button">Clear</button>`
    : `<button class="check-btn" id="card-check" type="button" ${model.complete && checkable ? "" : "disabled"}>Check <span class="c-attempt">(${attempt}/2)</span></button>`;
  const status = statusMarkup(model.status, model.statusCorrect, "c-status");
  element.innerHTML = `
    <div class="card-scroll">
      ${cardFrame(cardView, CARD_TITLES.C, cardView.english ?? cardView.hebrew)}
      <div class="card-content c-content">
        <div class="c-prompt">
          <span class="c-hebrew he">${escapeHtml(cardView.hebrew ?? current.hebrew ?? "")}</span>
          <span class="c-english ltr">${escapeHtml(cardView.english ?? "")}</span>
        </div>
        ${instruction(INSTRUCTIONS.C)}
        <div class="c-scaffold" tabindex="-1" role="group" aria-label="Latin answer scaffold" style="--c-slot-w:${layout.slotWidth}px;--c-slot-font:${slotFont}px">
          ${constructScaffoldHtml(layout, model)}
        </div>
        <input class="c-hidden-input" id="c-input" type="text" inputmode="text" enterkeyhint="done" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" aria-label="Latin answer" value="">
        <div class="${status.className}" aria-live="polite">${status.html}</div>
      </div>
    </div>
    ${cardFoot({ center })}`;

  const paint = () => {
    const nextModel = constructViewModel(layout, {
      letters: state.cLetters,
      caret: state.cCaret,
      feedback,
      firstAttempt: state.cFirstAttempt,
      checkable,
    });
    const scaffold = element.querySelector(".c-scaffold");
    if (scaffold) {
      scaffold.innerHTML = constructScaffoldHtml(layout, nextModel);
    }
    const statusEl = element.querySelector(".c-status");
    if (statusEl) {
      const nextStatus = statusMarkup(
        nextModel.status,
        nextModel.statusCorrect,
        "c-status",
      );
      statusEl.className = nextStatus.className;
      statusEl.innerHTML = nextStatus.html;
    }
    const check = element.querySelector("#card-check");
    if (check) {
      check.disabled = !(nextModel.complete && checkable);
    }
  };

  const applyKey = (key) => {
    const result = applyConstructKey(
      layout,
      { letters: state.cLetters, caret: state.cCaret },
      key,
    );
    if (!result.handled) {
      return false;
    }
    state.cLetters = result.state.letters;
    state.cCaret = result.state.caret;
    if (result.action === "submit") {
      submitConstruct();
      return true;
    }
    paint();
    return true;
  };

  if (model.final) {
    $("#card-clear").addEventListener("click", clearCheckedCard);
  } else {
    const scaffold = element.querySelector(".c-scaffold");
    const input = element.querySelector("#c-input");
    $("#card-check").addEventListener("click", submitConstruct);
    scaffold.addEventListener("click", (event) => {
      const slot = event.target.closest(".c-slot");
      if (slot) {
        state.cCaret = Number(slot.dataset.index);
      }
      if (active && input) {
        input.focus({ preventScroll: true });
      }
      paint();
    });
    scaffold.addEventListener("keydown", (event) => {
      if (!checkable || !active || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        applyKey("Enter");
        return;
      }
      if (applyKey(event.key)) {
        event.preventDefault();
      }
    });
    input.addEventListener("beforeinput", (event) => {
      if (!checkable || !active) {
        return;
      }
      if (event.inputType === "deleteContentBackward") {
        event.preventDefault();
        applyKey("Backspace");
      } else if (event.inputType === "insertText" && event.data) {
        event.preventDefault();
        for (const char of Array.from(event.data)) {
          applyKey(char);
        }
      }
    });
    input.addEventListener("keydown", (event) => {
      if (
        !checkable ||
        !active ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      ) {
        return;
      }
      if (
        event.key === "Unidentified" ||
        event.key === "Process" ||
        event.key === "Dead" ||
        event.key === "Tab"
      ) {
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        applyKey("Enter");
        return;
      }
      if (applyKey(event.key)) {
        event.preventDefault();
      }
    });
    input.addEventListener("input", () => {
      if (!checkable || !active) {
        input.value = "";
        return;
      }
      const typed = input.value;
      input.value = "";
      if (!typed) {
        return;
      }
      for (const char of Array.from(typed)) {
        applyKey(char);
      }
    });
    input.addEventListener("focus", () => {
      const scaffold = element.querySelector(".c-scaffold");
      keepVisible(scaffold ?? input);
    });
  }
  bindFoot(current);
}

/* F card: three fixed answer rows; Check accepts any non-empty text. */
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
  const attempt = current.attempt ?? 1;
  const center = model.final
    ? `<button class="check-btn" id="card-clear" type="button">Clear</button>`
    : `<button class="check-btn" id="card-check" type="button" ${String(state.fText ?? "").trim() && checkable ? "" : "disabled"}>Check <span class="f-attempt">(${attempt}/2)</span></button>`;
  const topLine = model.top.present
    ? produceLine(model.top.text, `${model.top.className} f-line--top`)
    : produceEmptyLine("top");
  let middleLine;
  if (model.middle.kind === "input") {
    middleLine = `
      <div class="f-line is-active f-line--middle">
        <input class="f-input ltr" id="f-input" name="response" type="text"
          dir="ltr" autocomplete="off" autocapitalize="none" autocorrect="off"
          spellcheck="false" placeholder="Latin name" enterkeyhint="done"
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
  const status = statusMarkup(model.status, model.statusCorrect, "f-status");
  element.innerHTML = `
    <div class="card-scroll">
      ${cardFrame(cardView, CARD_TITLES.F, cardView.english ?? cardView.hebrew)}
      <div class="card-content f-content">
        <div class="f-prompt">
          <span class="f-hebrew he">${escapeHtml(cardView.hebrew ?? current.hebrew ?? "")}</span>
          <span class="f-english ltr">${escapeHtml(cardView.english ?? "")}</span>
        </div>
        ${instruction(INSTRUCTIONS.F)}
        <div class="f-answer">
          ${topLine}
          ${middleLine}
          ${bottomLine}
        </div>
        <div class="${status.className}" aria-live="polite">${status.html}</div>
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
    input.addEventListener("focus", () => keepVisible(input));
    $("#card-check").addEventListener("click", submitProduce);
    sync();
  }
  bindFoot(current);
}

/* Session drawer: full-width overlay under the session bar. */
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
    target?.focus({ preventScroll: true });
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
  $("#session-switch").focus({ preventScroll: true });
}

async function switchSession(id) {
  try {
    await switchToSession(id);
    setActiveTab("learn");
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

/* Search tab: full-width input, query action, result rows and the selected
 * bird bottom sheet. Behaviour (search, selection, session creation) lives in
 * ../shared/search.js; this file renders it for phones. */
let searchTimer = 0;

function clearSearch() {
  window.clearTimeout(searchTimer);
  const input = $("#search-input");
  if (input && input.value !== "") {
    input.value = "";
  }
  resetSearch();
}

function renderEmptySearch() {
  const results = $("#results");
  if (results) {
    results.innerHTML =
      '<div class="results-empty">Type to search birds.</div>';
  }
  closeSheet(false);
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
  if (!container) {
    return;
  }
  const scroll = container.scrollTop;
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
    <button class="result-row${bird === state.search.selected ? " selected" : ""}" type="button" data-index="${index}">
      <span class="result-main">
        <span class="r-latin ltr">${highlight(bird.latin, terms)}</span>
        <span class="r-he he">${highlight(bird.hebrew ?? "", terms)}</span>
      </span>
      <span class="result-sub">
        <span class="r-en ltr">${highlight(bird.english ?? "", terms)}</span>
        <span class="r-tax ltr">${highlight(bird.family, terms)} · ${highlight(bird.order, terms)}</span>
      </span>
      ${matchNote(bird, terms)}
    </button>`,
    )
    .join("");
  container.scrollTop = scroll;
  for (const row of container.querySelectorAll(".result-row")) {
    row.addEventListener("click", () => {
      selectSearchBird(birds[Number(row.dataset.index)]);
      openSheet();
    });
  }
}

function renderPanel() {
  const bird = state.search.selected;
  const panel = $("#panel");
  const plate = $("#sheet-plate");
  if (!panel || !plate) {
    return;
  }
  if (!bird) {
    panel.innerHTML = "";
    plate.innerHTML = "";
    return;
  }
  const tokens = bird.tokens ?? [];
  if (!state.selectedToken && tokens.length > 0) {
    state.selectedToken = tokens[0];
  }
  const selected = state.selectedToken;
  const info = panel.querySelector(".panel-info");
  const scroll = info ? info.scrollTop : 0;
  plate.innerHTML = illustration(
    bird.species_id,
    bird.english ?? bird.latin,
  );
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
    </div>
    <div class="panel-create">
      <span class="panel-label">create from <b class="sel-name">${escapeHtml(selected?.text ?? "—")}</b></span>
      <button class="create-btn create-btn--session" type="button" ${selected ? "" : "disabled"}><span class="dot dot--neutral"></span>Session</button>
    </div>`;
  const nextInfo = panel.querySelector(".panel-info");
  if (nextInfo) {
    nextInfo.scrollTop = scroll;
  }
  for (const button of panel.querySelectorAll(".token")) {
    button.addEventListener("click", () => {
      selectSearchToken(tokens[Number(button.dataset.index)]);
    });
  }
  panel
    .querySelector(".create-btn--session")
    .addEventListener("click", () => {
      if (selected) {
        createSessionFromSearch(selected.text);
      }
    });
}

function openSheet() {
  if (!state.search.selected) {
    return;
  }
  const sheet = $("#bird-sheet");
  renderPanel();
  sheet.hidden = false;
  $("#sheet-scrim").hidden = false;
  $("#sheet-close").focus({ preventScroll: true });
}

function closeSheet(restoreFocus = true) {
  const sheet = $("#bird-sheet");
  if (!sheet || sheet.hidden) {
    return;
  }
  sheet.hidden = true;
  $("#sheet-scrim").hidden = true;
  if (restoreFocus) {
    const target =
      document.querySelector("#results .result-row.selected") ??
      $("#search-input");
    target?.focus({ preventScroll: true });
  }
}

/* Guide: full-screen modal fetched from the built user manual. */
let guideHtml = null;
let guideAutoOpened = false;
let guideOpener = null;

async function openGuide({ auto = false } = {}) {
  if (view.guideOpen) {
    return;
  }
  guideOpener = auto ? null : document.activeElement;
  if (view.drawerOpen) {
    closeDrawer();
  }
  view.guideOpen = true;
  guideAutoOpened = auto;
  $("#guide-scrim").hidden = false;
  $("#guide-dialog").hidden = false;
  $("#app").inert = true;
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
  const opener = guideOpener;
  guideOpener = null;
  view.guideOpen = false;
  guideAutoOpened = false;
  $("#guide-scrim").hidden = true;
  $("#guide-dialog").hidden = true;
  $("#app").inert = false;
  if (auto) {
    const next = $("#next");
    if (next && !next.disabled) {
      next.focus({ preventScroll: true });
      return;
    }
  } else if (
    opener &&
    opener.isConnected &&
    !opener.closest("[hidden]")
  ) {
    opener.focus({ preventScroll: true });
    return;
  }
  $("#session-switch").focus({ preventScroll: true });
}

/* Viewport: track the visible height so the shell and pinned foot stay above
 * the on-screen keyboard, and shrink the illustration plate while typing. */
let viewportFrame = 0;

function syncViewport() {
  const vv = window.visualViewport;
  const height = vv ? vv.height : window.innerHeight;
  document.documentElement.style.setProperty(
    "--app-height",
    `${Math.round(height)}px`,
  );
  const shrunk = vv ? window.innerHeight - vv.height > 120 : false;
  const coarse = window.matchMedia?.("(pointer: coarse)")?.matches ?? false;
  const active = document.activeElement;
  const typing =
    coarse &&
    Boolean(active && active.matches?.(".f-input, .c-hidden-input"));
  const wasOpen = document.body.classList.contains("keyboard-open");
  const isOpen = shrunk || typing;
  document.body.classList.toggle("keyboard-open", isOpen);
  if (isOpen && !wasOpen) {
    window.setTimeout(() => {
      activeAnswerTarget()?.scrollIntoView({
        block: "center",
        inline: "nearest",
      });
    }, 320);
  }
}

function scheduleViewport() {
  window.cancelAnimationFrame(viewportFrame);
  viewportFrame = window.requestAnimationFrame(syncViewport);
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
    sessionCreated: () => {
      closeSheet(false);
      setActiveTab("learn");
    },
  });
  setUnauthorizedHandler(handleUnauthorized);
  view.drawerSort = readDrawerSort();
  renderEmptySearch();

  $("#tab-learn").addEventListener("click", () => setActiveTab("learn"));
  $("#tab-search").addEventListener("click", () => setActiveTab("search"));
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
  $("#sheet-close").addEventListener("click", () => closeSheet());
  $("#sheet-scrim").addEventListener("click", () => closeSheet());

  $("#session-switch").addEventListener("click", () => {
    if (view.drawerOpen) {
      closeDrawer();
    } else {
      openDrawer();
    }
  });
  $("#drawer-close").addEventListener("click", closeDrawer);
  $("#drawer-scrim").addEventListener("click", closeDrawer);
  $("#drawer-guide").addEventListener("click", () => openGuide());
  $("#drawer-sign-out").addEventListener("click", signOut);
  $("#guide-close").addEventListener("click", closeGuide);
  $("#guide-scrim").addEventListener("click", closeGuide);
  $("#login-form").addEventListener("submit", submitLogin);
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
    const sheet = $("#bird-sheet");
    if (sheet && !sheet.hidden) {
      closeSheet();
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

  let constructResizeTimer = 0;
  let lastWidth = window.innerWidth;
  window.addEventListener("resize", () => {
    scheduleViewport();
    /* Re-measure the C scaffold only when the width changes (orientation),
     * not when the on-screen keyboard changes the height: re-rendering the
     * card would recreate the hidden input and drop keyboard focus. */
    const width = window.innerWidth;
    if (width === lastWidth) {
      return;
    }
    lastWidth = width;
    window.clearTimeout(constructResizeTimer);
    constructResizeTimer = window.setTimeout(() => {
      const current = focusEntry();
      if (current?.type === "C") {
        renderCard(current);
      }
    }, 120);
  });
  window.visualViewport?.addEventListener("resize", scheduleViewport);
  window.visualViewport?.addEventListener("scroll", scheduleViewport);
  document.addEventListener("focusin", scheduleViewport);
  document.addEventListener("focusout", () => {
    window.setTimeout(scheduleViewport, 0);
  });
  syncViewport();

  if (!getToken()) {
    showLogin();
    return;
  }
  await startSession();
}

boot();
