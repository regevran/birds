/* Browser client: reads the Worker; the Worker owns the data and the queue. */

const API_BASE = (
  document.querySelector('meta[name="birds-api"]')?.content ||
  "http://localhost:8787"
).replace(/\/+$/, "");
const MEDIA_VERSION =
  document.querySelector('meta[name="birds-media-version"]')?.content || "v1";
const TOKEN_KEY = "birds.token";
const SESSION_KEY = "birds.session";
const DRAWER_SORT_KEY = "birds.drawerSort";
const GUIDE_URL = "user-guide.html";
/* The login card is framed: a row above, a row below, three on each side. */
const LOGIN_BIRDS = {
  top: [
    ["upupa-epops", "Upupa epops"],
    ["merops-apiaster", "Merops apiaster"],
    ["halcyon-smyrnensis", "Halcyon smyrnensis"],
    ["alcedo-atthis", "Alcedo atthis"],
  ],
  left: [
    ["coracias-garrulus", "Coracias garrulus"],
    ["athene-noctua", "Athene noctua"],
    ["alectoris-chukar", "Alectoris chukar"],
  ],
  right: [
    ["pycnonotus-xanthopygos", "Pycnonotus xanthopygos"],
    ["motacilla-alba", "Motacilla alba"],
    ["turdus-merula", "Turdus merula"],
  ],
  bottom: [
    ["passer-domesticus", "Passer domesticus"],
    ["acridotheres-tristis", "Acridotheres tristis"],
    ["ceryle-rudis", "Ceryle rudis"],
    ["egretta-garzetta", "Egretta garzetta"],
  ],
};
const LOGIN_BIRD_CONTAINERS = {
  top: "#login-birds-top",
  left: "#login-birds-left",
  right: "#login-birds-right",
  bottom: "#login-birds-bottom",
};
/* Mirrored in the browser for the login composition. This is a display
 * transform, not a new image; the attribution lists it as a change. */
const LOGIN_BIRDS_MIRRORED = new Set([
  "coracias-garrulus",
  "athene-noctua",
  "alectoris-chukar",
  "upupa-epops",
  "merops-apiaster",
  "passer-domesticus",
  "acridotheres-tristis",
]);

const state = {
  sessionId: null,
  window: null,
  feedback: null,
  lookaheadCollapsed: false,
  sessions: [],
  drawerOpen: false,
  guideOpen: false,
  drawerRow: null,
  drawerSort: { key: "name", dir: "asc" },
  renamingId: null,
  confirmDeleteId: null,
  search: { query: "", birds: [], elements: [], selected: null },
  selectedToken: null,
  searchRequest: 0,
  elementsChoices: {},
  elementsChoiceUid: null,
  rChoice: null,
  rChoiceUid: null,
  cUid: null,
  cLetters: {},
  cCaret: 0,
  cFirstAttempt: null,
  fUid: null,
  fText: "",
  fFirstAttempt: null,
};

const $ = (selector) => document.querySelector(selector);

function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char],
  );
}

function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

/* The signed token carries the account name in its payload; the name is only
 * displayed, never trusted for authorization. */
function tokenUsername() {
  const token = getToken();
  if (!token) {
    return "";
  }
  try {
    const encoded = token.split(".")[0]
      .replace(/-/g, "+")
      .replace(/_/g, "/");
    const padded = encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "=");
    const payload = JSON.parse(atob(padded));
    return typeof payload.u === "string" ? payload.u : "";
  } catch {
    return "";
  }
}

function setUser(name) {
  const element = $("#user-name");
  if (element) {
    element.textContent = name || "";
    element.title = name || "";
  }
}

async function api(path, { method = "GET", body, auth = true } = {}) {
  const headers = {};
  const token = getToken();
  if (auth && token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!response.ok) {
    const error = new Error(data?.message || `HTTP ${response.status}`);
    error.status = response.status;
    error.code = data?.error;
    if (response.status === 401 && auth) {
      handleUnauthorized();
    }
    throw error;
  }
  return data;
}

function showStatus(message) {
  if (document.body.classList.contains("is-login")) {
    return;
  }
  const element = $("#status");
  element.textContent = message;
  element.classList.add("visible");
}

function showLogin(message = "") {
  if (state.guideOpen) {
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
  localStorage.removeItem(TOKEN_KEY);
  state.window = null;
  state.feedback = null;
  setUser("");
  if (state.drawerOpen) {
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
    localStorage.setItem(TOKEN_KEY, result.token);
    hideLogin();
    await startSession({ showGuide: true });
  } catch (failure) {
    error.textContent = failure.message;
    button.disabled = false;
    passwordInput.select();
  }
}

function signOut() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(SESSION_KEY);
  state.sessionId = null;
  state.window = null;
  state.feedback = null;
  state.sessions = [];
  setUser("");
  if (state.drawerOpen) {
    closeDrawer();
  }
  showLogin("Signed out.");
}

function clearStatus() {
  $("#status").classList.remove("visible");
}

function sessionPath(action = "") {
  return (
    `/app/sessions/${encodeURIComponent(state.sessionId)}` +
    (action ? `/${action}` : "")
  );
}

function groupParts(parts, latin) {
  const words = String(latin ?? "").trim().split(/\s+/);
  const groups = [];
  let index = 0;
  for (const word of words) {
    const group = [];
    let length = 0;
    while (index < parts.length && length < word.length) {
      group.push(parts[index]);
      length += parts[index].latin.length;
      index += 1;
    }
    groups.push(group);
  }
  if (index < parts.length) {
    groups.push(parts.slice(index));
  }
  return groups;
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
  for (const img of rendered.flatMap((container) =>
    [...container.querySelectorAll("img")],
  )) {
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

function illustration(speciesId, alt, { eager = false } = {}) {
  if (!speciesId) {
    return "";
  }
  const file = encodeURIComponent(speciesId);
  const src =
    `${API_BASE}/media/illustrations/${encodeURIComponent(MEDIA_VERSION)}` +
    `/${file}.webp`;
  return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="${eager ? "eager" : "lazy"}" decoding="async">`;
}

function factline(view) {
  const parts = [view.order];
  if (view.status) {
    parts.push(view.status);
  }
  const categories = view.status_categories ?? [];
  if (categories.length > 0) {
    parts.push(categories.join(", "));
  }
  return parts.filter(Boolean).join(" · ");
}

function focusEntry() {
  return state.window?.focus ?? null;
}

function feedbackFor(uid) {
  return state.feedback?.uid === uid ? state.feedback.feedback : null;
}

function isLive(entry) {
  return Boolean(entry && entry.list === "queue" && entry.position === 0);
}

/* Absolute position in history ++ queue, from the card's own list position. */
function timelinePosition(entry) {
  const session = state.window?.session;
  if (!entry || !session) {
    return 0;
  }
  return entry.list === "history"
    ? entry.position
    : session.history_size + entry.position;
}

/* The browser lets the reviewer move through completed cards and the live
 * current card. The Worker can advance further (future preview); the strip
 * does not, so unseen cards keep their cover. */
function currentPosition() {
  const session = state.window?.session;
  if (!session) {
    return 0;
  }
  return session.queue_size > 0
    ? session.history_size
    : Math.max(0, session.history_size - 1);
}

function canPrev() {
  const focus = focusEntry();
  return Boolean(focus && timelinePosition(focus) > 0);
}

/* The completed session is one step past its last card. The Worker already
 * serves that terminal window (focus null, no cards), so Next simply reloads
 * it instead of trying to advance past the end of the timeline. */
function atSessionEnd() {
  const session = state.window?.session;
  const focus = focusEntry();
  return Boolean(
    session &&
      session.status === "completed" &&
      focus &&
      timelinePosition(focus) === session.history_size - 1,
  );
}

function canNext() {
  const focus = focusEntry();
  if (!focus) {
    return false;
  }
  return atSessionEnd() || timelinePosition(focus) < currentPosition();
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

/* Clear only the client's feedback/presentation for the focused card. The
 * history result stays; the next check is a normal Worker redo. */
function clearCheckedCard() {
  const current = focusEntry();
  if (!current || !feedbackFor(current.uid)) {
    return;
  }
  setWindow(state.window, { feedback: null });
}

function focusNextIfAvailable() {
  const next = $("#next");
  if (next && !next.disabled) {
    next.focus({ preventScroll: true });
  }
}

/* A completed session offers one action: run the same birds again. The
 * Worker keeps the session identity, name and filter; the card plan is new. */
async function restartCurrentSession() {
  const button = $("#restart");
  if (button) {
    button.disabled = true;
  }
  clearStatus();
  try {
    const window = await api(sessionPath("restart"), {
      method: "POST",
      body: {},
    });
    setWindow(window, { feedback: null });
    await refreshSessions();
  } catch (error) {
    if (button && button.isConnected) {
      button.disabled = false;
    }
    showStatus(error.message);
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
    $("#restart").addEventListener("click", restartCurrentSession);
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
  const view = current.card;
  const groups = groupParts(view.parts, view.latin);
  element.innerHTML = `
    <div class="card-head">
      <div class="title-he-wrap"><span class="type-mark"></span><span class="card-title-he he">לימוד</span></div>
      <span class="card-title-en">Learn</span>
    </div>
    <div class="family-row">
      <span class="fam-he he">${escapeHtml(view.family_he ?? "")}</span>
      <span class="factline">${escapeHtml(factline(view))}</span>
      <span class="fam-en ltr">${escapeHtml(view.family)}</span>
    </div>
    <div class="card-main-l">
      <figure class="sticker">
        <div class="plate">${illustration(view.species_id, view.english ?? view.latin)}</div>
      </figure>
      <div class="content">
        <div class="latin-line">
          <button class="speak" type="button" aria-label="Speak the Latin name" disabled>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.6L13 18V6L7.6 9.5H4z" fill="currentColor"/><path d="M16.2 8.6a4.6 4.6 0 0 1 0 6.8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>
          </button>
          <h1 class="latin"><span class="ltr">${escapeHtml(view.latin)}</span></h1>
        </div>
        <div class="name-pair">
          <span class="he">${escapeHtml(view.hebrew ?? "")}</span>
          <span class="sep">·</span>
          <span class="en-name ltr">${escapeHtml(view.english ?? "")}</span>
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
 * centred on the checked card, so feedback stays on the card until Next. */
function renderElementsRow(row, feedback, checkable) {
  const result =
    feedback?.results?.find((item) => item.element_id === row.element_id) ??
    null;
  const selectedOption = result
    ? result.chosen
    : state.elementsChoices[row.element_id];
  const chips = (row.options ?? [])
    .map((option, index) => {
      const classes = ["gloss-chip"];
      const selected = result
        ? option === result.chosen
        : option === selectedOption;
      const correct = Boolean(result && option === result.expected);
      const wrong = Boolean(
        result && option === result.chosen && !result.correct,
      );
      if (selected) {
        classes.push("is-selected");
      }
      if (correct) {
        classes.push("is-correct");
      }
      if (wrong) {
        classes.push("is-wrong");
      }
      const gloss = row.option_glosses?.[index] ?? "";
      const pressed = selected ? "true" : "false";
      return (
        `<button class="${classes.join(" ")}" type="button" ` +
        `data-option="${escapeHtml(option)}" aria-pressed="${pressed}" ` +
        `${feedback || !checkable ? "disabled" : ""}>` +
        `<span class="gloss-he he">${escapeHtml(option)}</span>` +
        `<span class="gloss-en ltr">${escapeHtml(gloss)}</span></button>`
      );
    })
    .join("");
  return (
    `<div class="ecard-row" data-element="${escapeHtml(row.element_id)}">` +
    `<div class="ecard-part">` +
    `<span class="part-name ltr">${escapeHtml((row.latin_forms ?? []).join(" / "))}</span>` +
    `<span class="part-theme">${escapeHtml(row.theme ?? "")}</span>` +
    `</div><div class="ecard-options">${chips}</div></div>`
  );
}

function elementsAllChosen(rows) {
  return rows.every((row) => state.elementsChoices[row.element_id]);
}

function renderElementsCard(element, current) {
  const view = current.card;
  const rows = view.rows ?? [];
  if (state.elementsChoiceUid !== current.uid) {
    state.elementsChoiceUid = current.uid;
    state.elementsChoices = {};
    if (current.draft && typeof current.draft === "object") {
      for (const row of rows) {
        const chosen = current.draft[row.element_id];
        if (row.options.includes(chosen)) {
          state.elementsChoices[row.element_id] = chosen;
        }
      }
    }
  }
  const feedback = feedbackFor(current.uid);
  const final = Boolean(feedback && feedback.kind !== "retry");
  const checkable = current.list === "history" || isLive(current);
  const allChosen = elementsAllChosen(rows);
  const score = feedback
    ? `correct ${feedback.correct}/${feedback.total} נכונים`
    : "";
  const center = final
    ? `<span class="ecard-center">` +
      `<span class="ecard-score">${escapeHtml(score)}</span>` +
      `<button class="next check" id="card-clear" type="button">Clear</button>` +
      `</span>`
    : `<button class="next check" id="card-check" type="button" ${allChosen && checkable ? "" : "disabled"}>Check</button>`;
  element.innerHTML = `
    <div class="card-head">
      <div class="title-he-wrap"><span class="type-mark"></span><span class="card-title-he he">יסודות</span></div>
      <span class="card-title-en">Elements</span>
    </div>
    <div class="family-row">
      <span class="fam-he he">${escapeHtml(view.family_he ?? "")}</span>
      <span class="factline">${escapeHtml(factline(view))}</span>
      <span class="fam-en ltr">${escapeHtml(view.family ?? "")}</span>
    </div>
    <div class="card-main-e">
      <figure class="sticker">
        <div class="plate">${illustration(view.species_id, view.english ?? view.latin)}</div>
      </figure>
      <div class="content">
        <div class="latin-line">
          <h1 class="latin"><span class="ltr">${escapeHtml(view.latin ?? "")}</span></h1>
        </div>
        <div class="name-pair">
          <span class="he">${escapeHtml(view.hebrew ?? current.hebrew ?? "")}</span>
          <span class="sep">·</span>
          <span class="en-name ltr">${escapeHtml(view.english ?? "")}</span>
        </div>
        <div class="ecard-instruction">
          <span class="he">בחרו את המשמעות של כל חלק</span>
          <span class="sep">·</span>
          <span class="ltr">Choose the meaning of each part</span>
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
  state.elementsChoices[row.dataset.element] = chip.dataset.option;
  for (const other of row.querySelectorAll(".gloss-chip")) {
    const selected = other === chip;
    other.classList.toggle("is-selected", selected);
    other.setAttribute("aria-pressed", selected ? "true" : "false");
  }
  const check = $("#card-check");
  if (check) {
    check.disabled = !elementsAllChosen(rows);
  }
}

async function submitElements() {
  const current = focusEntry();
  if (!current || current.type !== "E" || feedbackFor(current.uid)) {
    return;
  }
  const rows = current.card.rows ?? [];
  if (!elementsAllChosen(rows)) {
    showStatus("Choose an answer for every element.");
    return;
  }
  clearStatus();
  try {
    const result = await api(sessionPath("check"), {
      method: "POST",
      body: {
        card_uid: current.uid,
        action: "answer",
        choices: { ...state.elementsChoices },
      },
    });
    setWindow(result.window, {
      feedback: { uid: current.uid, feedback: result.feedback },
      focusNext: true,
    });
    const message = faceMessage(result.feedback);
    if (message) {
      showStatus(message);
    }
  } catch (error) {
    showStatus(error.message);
  }
}

/* R card: Hebrew/English prompt, five Latin options. The Worker returns the
 * checked card as the window focus, so the first wrong stays in place with its
 * attempt label and a bilingual hint. */
function renderRecognizeCard(element, current) {
  const view = current.card;
  if (state.rChoiceUid !== current.uid) {
    state.rChoiceUid = current.uid;
    state.rChoice = null;
    if (
      typeof current.draft === "string" &&
      (view.options ?? []).some(
        (option) => option.species_id === current.draft,
      )
    ) {
      state.rChoice = current.draft;
    }
  }
  const feedback = feedbackFor(current.uid);
  const retry = feedback?.kind === "retry";
  const final = feedback && !retry;
  const checkable = current.list === "history" || isLive(current);
  const attempt = current.attempt ?? 1;
  const center = final
    ? `<button class="next check" id="card-clear" type="button">Clear</button>`
    : `<button class="next check" id="card-check" type="button" ${state.rChoice && checkable ? "" : "disabled"}>Check <span class="r-attempt">(${attempt}/2)</span></button>`;
  const chosenId =
    feedback?.kind === "recognize"
      ? feedback.result.chosen?.species_id
      : null;
  const correctId = final
    ? feedback.result.correct
      ? chosenId
      : view.species_id
    : null;
  const options = (view.options ?? [])
    .map((option) => {
      const classes = ["r-option"];
      if (retry && option.latin === feedback.chosen) {
        classes.push("is-wrong");
      }
      if (!final && option.species_id === state.rChoice) {
        classes.push("is-selected");
      }
      if (final && option.species_id === correctId) {
        classes.push("is-correct");
      }
      if (
        final &&
        option.species_id === chosenId &&
        option.species_id !== correctId
      ) {
        classes.push("is-wrong");
      }
      return (
        `<button class="${classes.join(" ")}" type="button" ` +
        `data-species="${escapeHtml(option.species_id)}" ` +
        `${final || !checkable ? "disabled" : ""}>` +
        `<span class="r-latin ltr">${escapeHtml(option.latin)}</span></button>`
      );
    })
    .join("");
  const hint = retry
    ? `<span class="he">לא בדיוק — נסו שוב.</span><span class="sep">·</span><span class="ltr">Not quite — choose again.</span>`
    : final
      ? feedback.result.correct
        ? `<span class="he">נכון</span><span class="sep">·</span><span class="ltr">Correct</span>`
        : `<span class="he">התשובה הנכונה מסומנת.</span><span class="sep">·</span><span class="ltr">Correct answer highlighted.</span>`
      : "";
  const hintClass = final ? "r-hint is-answer" : "r-hint";
  element.innerHTML = `
    <div class="card-head">
      <div class="title-he-wrap"><span class="type-mark"></span><span class="card-title-he he">זיהוי</span></div>
      <span class="card-title-en">Recognize</span>
    </div>
    <div class="family-row">
      <span class="fam-he he">${escapeHtml(view.family_he ?? "")}</span>
      <span class="factline">${escapeHtml(factline(view))}</span>
      <span class="fam-en ltr">${escapeHtml(view.family ?? "")}</span>
    </div>
    <div class="card-main-r">
      <figure class="sticker">
        <div class="plate">${illustration(view.species_id, view.english ?? view.hebrew)}</div>
      </figure>
      <div class="content">
        <div class="r-prompt">
          <span class="r-hebrew he">${escapeHtml(view.hebrew ?? current.hebrew ?? "")}</span>
          <span class="r-english ltr">${escapeHtml(view.english ?? "")}</span>
        </div>
        <div class="ecard-instruction">
          <span class="he">בחרו את השם הלטיני</span>
          <span class="sep">·</span>
          <span class="ltr">Choose the Latin name</span>
        </div>
        <div class="r-options">${options}</div>
        <div class="${hintClass}">${hint}</div>
      </div>
    </div>
    ${cardFoot({ center })}`;
  if (final) {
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
  state.rChoice = button.dataset.species;
  for (const other of element.querySelectorAll(".r-option")) {
    const selected = other === button;
    other.classList.toggle("is-selected", selected);
  }
  const check = $("#card-check");
  if (check) {
    check.disabled = !state.rChoice;
  }
}

async function submitRecognize() {
  const current = focusEntry();
  if (!current || current.type !== "R") {
    return;
  }
  if (!state.rChoice) {
    showStatus("Choose an answer.");
    return;
  }
  clearStatus();
  try {
    const result = await api(sessionPath("check"), {
      method: "POST",
      body: {
        card_uid: current.uid,
        action: "answer",
        choice: state.rChoice,
      },
    });
    setWindow(result.window, {
      feedback: { uid: current.uid, feedback: result.feedback },
      focusNext: result.feedback?.kind !== "retry",
    });
  } catch (error) {
    showStatus(error.message);
  }
}

/* C card: the scaffold is the input. The Worker owns grading and the retry
 * attempt; the browser only keeps the current letters and the first wrong
 * line for presentation. */
function constructLayout(view) {
  const words = [view.genus_parts ?? [], view.epithet_parts ?? []].map(
    (parts) =>
      (parts ?? []).map((part) => ({
        ...part,
        length: Math.max(0, Number(part.length) || 0),
      })),
  );
  let index = 0;
  const flat = [];
  const lines = words.map((parts) =>
    parts.map((part) => {
      const slots = [];
      for (let slotIndex = 0; slotIndex < part.length; slotIndex += 1) {
        const slot = {
          index,
          hint: slotIndex === 0,
          hintLetter: slotIndex === 0 ? String(part.first_letter ?? "") : "",
        };
        slots.push(slot);
        flat.push(slot);
        index += 1;
      }
      return { part, slots };
    }),
  );
  return { words: lines, flat, slotWidth: 20 };
}

function constructWordWidth(parts, slotWidth) {
  return (
    parts.reduce((total, { part }) => {
      const letters = Math.max(1, part.length);
      return total + letters * slotWidth + Math.max(0, letters - 1);
    }, 0) +
    24 * Math.max(0, parts.length - 1)
  );
}

/* Keep the full scaffold inside the content column at narrower desktop
 * widths. Normal names keep the design's 20px slots; long names shrink a
 * little rather than pushing the line under the illustration. */
function constructSlotWidth(layout, available) {
  if (!(available > 0)) {
    return 20;
  }
  for (let slotWidth = 20; slotWidth > 12; slotWidth -= 1) {
    const width =
      constructWordWidth(layout.words[0], slotWidth) +
      constructWordWidth(layout.words[1], slotWidth) +
      44 +
      22;
    if (width <= available) {
      return slotWidth;
    }
  }
  return 12;
}

function constructValues(layout, text) {
  const chunks = String(text ?? "").trim()
    ? String(text).trim().split(/\s+/)
    : [];
  const values = [];
  layout.words.forEach((parts, wordIndex) => {
    const letters = Array.from(
      String(chunks[wordIndex] ?? "").replace(/\s+/g, ""),
    );
    let offset = 0;
    for (const { part } of parts) {
      for (let slotIndex = 0; slotIndex < part.length; slotIndex += 1) {
        values.push(letters[offset + slotIndex] ?? "");
      }
      offset += part.length;
    }
  });
  return values;
}

function constructTypedValues(layout) {
  return layout.flat.map((slot) =>
    slot.hint ? slot.hintLetter : state.cLetters[slot.index] ?? "",
  );
}

function constructComplete(layout) {
  return layout.flat.every(
    (slot) => slot.hint || Boolean(state.cLetters[slot.index]),
  );
}

function constructAnswer(layout) {
  return layout.words
    .map((parts) =>
      parts
        .map(({ slots }) =>
          slots
            .map((slot) =>
              slot.hint ? slot.hintLetter : state.cLetters[slot.index] ?? "",
            )
            .join(""),
        )
        .join(""),
    )
    .join(" ");
}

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

function constructLine(
  layout,
  values,
  className,
  { activeIndex = null, diff = null, diffSide = null } = {},
) {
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
                    const value = slot.hint
                      ? slot.hintLetter
                      : values?.[slot.index] ?? "";
                    const classes = [
                      "c-slot",
                      slot.hint ? "is-hint" : "is-user",
                    ];
                    if (!value) {
                      classes.push("is-empty");
                    }
                    if (activeIndex !== null && slot.index === activeIndex) {
                      classes.push("is-active");
                    }
                    if (diff && !slot.hint) {
                      const differs =
                        String(value).toLowerCase() !==
                        String(diff[slot.index] ?? "").toLowerCase();
                      if (differs) {
                        classes.push(
                          diffSide === "attempt" ? "is-wrong" : "is-correct",
                        );
                      }
                    }
                    return (
                      `<span class="${classes.join(" ")}" ` +
                      `data-index="${slot.index}">${escapeHtml(value)}</span>`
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
  return `<div class="c-line ${className}">${words}</div>`;
}

function constructEmptyLine(position) {
  return `<div class="c-line c-line--${position}"></div>`;
}

let constructSubmitting = false;
let constructResizeTimer = 0;

function renderConstructCard(element, current) {
  const isNewCard = state.cUid !== current.uid;
  if (isNewCard) {
    state.cUid = current.uid;
    state.cLetters = {};
    state.cCaret = 0;
  }
  const view = current.card;
  const layout = constructLayout(view);
  layout.slotWidth = constructSlotWidth(
    layout,
    element.clientWidth - 68 - 285 - 36,
  );
  const slotFont = Math.max(16, Math.round(layout.slotWidth * 1.3));
  if (isNewCard && typeof current.draft === "string" && current.draft) {
    const values = constructValues(layout, current.draft);
    let restored = 0;
    for (const slot of layout.flat) {
      if (!slot.hint && values[slot.index]) {
        state.cLetters[slot.index] = values[slot.index];
        restored += 1;
      }
    }
    if (restored > 0) {
      const empty = layout.flat.find(
        (slot) => !slot.hint && !state.cLetters[slot.index],
      );
      state.cCaret = empty ? empty.index : layout.flat.length;
    }
  }
  state.cCaret = Math.max(0, Math.min(layout.flat.length, state.cCaret));
  const feedback = feedbackFor(current.uid);
  const retry = feedback?.kind === "retry";
  const final = Boolean(feedback && !retry);
  const result = feedback?.kind === "latin" ? feedback.result : null;
  const expectedValues = result
    ? constructValues(layout, result.expected)
    : null;
  const attemptValues = result
    ? constructValues(layout, result.response)
    : null;
  const firstValues = state.cFirstAttempt
    ? constructValues(layout, state.cFirstAttempt)
    : null;
  const typedValues = constructTypedValues(layout);
  const complete = constructComplete(layout);
  const checkable = current.list === "history" || isLive(current);
  const active = checkable && !final;
  const attempt = current.attempt ?? 1;
  const center = final
    ? `<button class="next check" id="card-clear" type="button">Clear</button>`
    : `<button class="next check" id="card-check" type="button" ${complete && checkable ? "" : "disabled"}>Check <span class="c-attempt">(${attempt}/2)</span></button>`;

  const topLine =
    firstValues && (retry || final)
      ? constructLine(layout, firstValues, "is-wrong c-line--top")
      : constructEmptyLine("top");
  let middleLine;
  if (!feedback || retry) {
    middleLine = constructLine(
      layout,
      typedValues,
      active ? "is-active c-line--middle" : "c-line--middle",
      { activeIndex: active ? state.cCaret : null },
    );
  } else if (result.outcome === "correct") {
    middleLine = constructLine(
      layout,
      expectedValues,
      "is-correct c-line--middle",
    );
  } else if (result.outcome === "near_miss") {
    middleLine = constructLine(
      layout,
      attemptValues,
      "is-near c-line--middle",
      { diff: expectedValues, diffSide: "attempt" },
    );
  } else {
    middleLine = constructLine(
      layout,
      attemptValues,
      "is-wrong c-line--middle",
    );
  }
  let bottomLine = constructEmptyLine("bottom");
  if (result && (result.outcome === "near_miss" || result.outcome === "wrong")) {
    bottomLine = constructLine(
      layout,
      expectedValues,
      result.outcome === "near_miss"
        ? "is-near-correct c-line--bottom"
        : "is-correct c-line--bottom",
      result.outcome === "near_miss"
        ? { diff: attemptValues, diffSide: "expected" }
        : {},
    );
  }

  let status = "";
  let statusClass = "c-status";
  if (retry) {
    status =
      `<span class="he">לא בדיוק — נסו שוב.</span><span class="sep">·</span>` +
      `<span class="ltr">Not quite — try again.</span>`;
  } else if (result?.outcome === "correct") {
    statusClass += " is-correct";
    status = `<span class="he">נכון</span><span class="sep">·</span><span class="ltr">Correct</span>`;
  } else if (result?.outcome === "near_miss") {
    status =
      `<span class="he">כמעט — האיות מוצג.</span><span class="sep">·</span>` +
      `<span class="ltr">Almost — the spelling is shown.</span>`;
  } else if (result) {
    status =
      `<span class="he">לא בדיוק — השם הנכון מוצג.</span><span class="sep">·</span>` +
      `<span class="ltr">Not quite — the correct name is shown.</span>`;
  }

  element.innerHTML = `
    <div class="card-head">
      <div class="title-he-wrap"><span class="type-mark"></span><span class="card-title-he he">הרכבה</span></div>
      <span class="card-title-en">Construct</span>
    </div>
    <div class="family-row">
      <span class="fam-he he">${escapeHtml(view.family_he ?? "")}</span>
      <span class="factline">${escapeHtml(factline(view))}</span>
      <span class="fam-en ltr">${escapeHtml(view.family ?? "")}</span>
    </div>
    <div class="card-main-c">
      <figure class="sticker">
        <div class="plate">${illustration(view.species_id, view.english ?? view.hebrew)}</div>
      </figure>
      <div class="content">
        <div class="c-prompt">
          <span class="c-hebrew he">${escapeHtml(view.hebrew ?? current.hebrew ?? "")}</span>
          <span class="c-english ltr">${escapeHtml(view.english ?? "")}</span>
        </div>
        <div class="ecard-instruction">
          <span class="he">השלימו את השם הלטיני</span>
          <span class="sep">·</span>
          <span class="ltr">Complete the Latin name</span>
        </div>
        <div class="c-scaffold" tabindex="${active ? "0" : "-1"}" role="group" aria-label="Latin answer scaffold" style="--c-slot-w:${layout.slotWidth}px;--c-slot-font:${slotFont}px">
          ${constructClues(layout)}
          ${topLine}
          ${middleLine}
          ${bottomLine}
        </div>
        <div class="${statusClass}" aria-live="polite">${status}</div>
      </div>
    </div>
    ${cardFoot({ center })}`;

  if (final) {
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
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        state.cCaret = Math.max(
          0,
          Math.min(
            layout.flat.length,
            state.cCaret + (event.key === "ArrowLeft" ? -1 : 1),
          ),
        );
        renderConstructCard(element, current);
        return;
      }
      if (event.key === "Backspace") {
        event.preventDefault();
        const previous = state.cCaret - 1;
        if (previous >= 0) {
          const slot = layout.flat[previous];
          if (!slot.hint) {
            delete state.cLetters[slot.index];
          }
          state.cCaret = previous;
          renderConstructCard(element, current);
        }
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        if (complete) {
          submitConstruct();
        }
        return;
      }
      if (event.key.length !== 1) {
        return;
      }
      event.preventDefault();
      const slot = layout.flat[state.cCaret];
      if (!slot) {
        return;
      }
      if (slot.hint) {
        state.cCaret = Math.min(layout.flat.length, state.cCaret + 1);
      } else if (!/\s/.test(event.key)) {
        state.cLetters[slot.index] = event.key;
        state.cCaret = Math.min(layout.flat.length, state.cCaret + 1);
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

async function submitConstruct() {
  const current = focusEntry();
  if (!current || current.type !== "C" || constructSubmitting) {
    return;
  }
  const feedback = feedbackFor(current.uid);
  if (feedback && feedback.kind !== "retry") {
    return;
  }
  const layout = constructLayout(current.card);
  if (!constructComplete(layout)) {
    return;
  }
  const response = constructAnswer(layout);
  const first = state.cFirstAttempt;
  constructSubmitting = true;
  clearStatus();
  try {
    const result = await api(sessionPath("check"), {
      method: "POST",
      body: {
        card_uid: current.uid,
        action: "answer",
        response,
      },
    });
    const nextFirst =
      result.feedback?.kind === "retry" ? response : first;
    constructSubmitting = false;
    setWindow(result.window, {
      feedback: { uid: current.uid, feedback: result.feedback },
      cFirstAttempt: nextFirst,
      focusNext: result.feedback?.kind !== "retry",
    });
  } catch (error) {
    constructSubmitting = false;
    showStatus(error.message);
  }
}

function faceMessage(feedback) {
  if (!feedback) {
    return "";
  }
  if (feedback.kind === "elements") {
    return `Elements: ${feedback.correct}/${feedback.total} correct`;
  }
  if (feedback.kind === "retry") {
    return feedback.message;
  }
  if (feedback.kind === "latin") {
    if (feedback.result.outcome === "correct") {
      return "Correct";
    }
    const label = feedback.result.outcome === "near_miss" ? "Near miss" : "Wrong";
    return `${label} — ${feedback.result.expected}`;
  }
  return "";
}

/* F card: the final test, typed as one line. Three fixed rows hold the first
 * wrong, the input and the correct answer; the Worker owns grading and retry.
 * Check accepts any non-empty answer, including an incomplete one. */
/* Align the attempt against the expected spelling with a longest-common-
 * subsequence diff. A single missing/extra letter must not mark the whole
 * shifted tail. */
function alignChars(attempt, expected) {
  const left = Array.from(String(attempt ?? ""));
  const right = Array.from(String(expected ?? ""));
  const rows = Array.from({ length: left.length + 1 }, () =>
    new Array(right.length + 1).fill(0),
  );
  for (let i = 1; i <= left.length; i += 1) {
    for (let j = 1; j <= right.length; j += 1) {
      rows[i][j] =
        left[i - 1].toLowerCase() === right[j - 1].toLowerCase()
          ? rows[i - 1][j - 1] + 1
          : Math.max(rows[i - 1][j], rows[i][j - 1]);
    }
  }

  const attemptParts = [];
  const expectedParts = [];
  let i = left.length;
  let j = right.length;
  while (i > 0 || j > 0) {
    if (
      i > 0 &&
      j > 0 &&
      left[i - 1].toLowerCase() === right[j - 1].toLowerCase()
    ) {
      attemptParts.push({ char: left[i - 1], marked: false });
      expectedParts.push({ char: right[j - 1], marked: false });
      i -= 1;
      j -= 1;
    } else if (j > 0 && (i === 0 || rows[i][j - 1] >= rows[i - 1][j])) {
      expectedParts.push({ char: right[j - 1], marked: true });
      j -= 1;
    } else {
      attemptParts.push({ char: left[i - 1], marked: true });
      i -= 1;
    }
  }
  attemptParts.reverse();
  expectedParts.reverse();
  return { attemptParts, expectedParts };
}

function renderDiffParts(parts, kind) {
  return parts
    .map(({ char, marked }) =>
      marked && !/\s/.test(char)
        ? `<span class="f-letter ${kind}">${escapeHtml(char)}</span>`
        : escapeHtml(char),
    )
    .join("");
}

function produceDiff(attempt, expected) {
  const { attemptParts, expectedParts } = alignChars(attempt, expected);
  return {
    attempt: renderDiffParts(attemptParts, "is-wrong"),
    expected: renderDiffParts(expectedParts, "is-correct"),
  };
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

let produceSubmitting = false;

function renderProduceCard(element, current) {
  if (state.fUid !== current.uid) {
    state.fUid = current.uid;
    state.fText =
      typeof current.draft === "string" ? current.draft : "";
  }
  const view = current.card;
  const feedback = feedbackFor(current.uid);
  const retry = feedback?.kind === "retry";
  const final = Boolean(feedback && !retry);
  const result = feedback?.kind === "latin" ? feedback.result : null;
  const nearDiff =
    result?.outcome === "near_miss"
      ? produceDiff(result.response, result.expected)
      : null;
  const checkable = current.list === "history" || isLive(current);
  const active = checkable && !final;
  const attempt = current.attempt ?? 1;
  const first = state.fFirstAttempt;
  const center = final
    ? `<button class="next check" id="card-clear" type="button">Clear</button>`
    : `<button class="next check" id="card-check" type="button" ${String(state.fText ?? "").trim() && checkable ? "" : "disabled"}>Check <span class="f-attempt">(${attempt}/2)</span></button>`;

  const topLine =
    first && (retry || final)
      ? produceLine(
          first,
          `is-wrong f-line--top${retry ? " is-enter-up" : ""}`,
        )
      : produceEmptyLine("top");
  let middleLine;
  if (!feedback || retry) {
    middleLine = `
      <div class="f-line is-active f-line--middle">
        <input class="f-input ltr" id="f-input" name="response" type="text"
          dir="ltr" autocomplete="off" autocapitalize="none"
          spellcheck="false" placeholder="Latin name"
          aria-label="Latin name" value="${escapeHtml(state.fText)}">
      </div>`;
  } else if (result.outcome === "correct") {
    middleLine = produceLine(result.expected, "is-correct f-line--middle");
  } else if (result.outcome === "near_miss") {
    middleLine = produceLine(
      result.response,
      "is-near f-line--middle",
      { html: nearDiff.attempt },
    );
  } else {
    middleLine = produceLine(result.response, "is-wrong f-line--middle");
  }
  let bottomLine = produceEmptyLine("bottom");
  if (result && (result.outcome === "near_miss" || result.outcome === "wrong")) {
    bottomLine = produceLine(
      result.expected,
      `${
        result.outcome === "near_miss"
          ? "is-near-correct"
          : "is-correct"
      } f-line--bottom is-enter-down`,
      result.outcome === "near_miss"
        ? { html: nearDiff.expected }
        : {},
    );
  }

  let status = "";
  let statusClass = "f-status";
  if (retry) {
    status =
      `<span class="he">לא בדיוק — נסו שוב.</span><span class="sep">·</span>` +
      `<span class="ltr">Not quite — try again.</span>`;
  } else if (result?.outcome === "correct") {
    statusClass += " is-correct";
    status = `<span class="he">נכון</span><span class="sep">·</span><span class="ltr">Correct</span>`;
  } else if (result?.outcome === "near_miss") {
    status =
      `<span class="he">כמעט — האיות מוצג.</span><span class="sep">·</span>` +
      `<span class="ltr">Almost — the spelling is shown.</span>`;
  } else if (result) {
    status =
      `<span class="he">לא בדיוק — השם הנכון מוצג.</span><span class="sep">·</span>` +
      `<span class="ltr">Not quite — the correct name is shown.</span>`;
  }

  element.innerHTML = `
    <div class="card-head">
      <div class="title-he-wrap"><span class="type-mark"></span><span class="card-title-he he">מבחן</span></div>
      <span class="card-title-en">Test</span>
    </div>
    <div class="family-row">
      <span class="fam-he he">${escapeHtml(view.family_he ?? "")}</span>
      <span class="factline">${escapeHtml(factline(view))}</span>
      <span class="fam-en ltr">${escapeHtml(view.family ?? "")}</span>
    </div>
    <div class="card-main-f">
      <figure class="sticker">
        <div class="plate">${illustration(view.species_id, view.english ?? view.hebrew)}</div>
      </figure>
      <div class="content">
        <div class="f-prompt">
          <span class="f-hebrew he">${escapeHtml(view.hebrew ?? current.hebrew ?? "")}</span>
          <span class="f-english ltr">${escapeHtml(view.english ?? "")}</span>
        </div>
        <div class="ecard-instruction">
          <span class="he">הקלידו את השם הלטיני</span>
          <span class="sep">·</span>
          <span class="ltr">Type the Latin name</span>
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

  if (final) {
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

async function submitProduce() {
  const current = focusEntry();
  if (!current || current.type !== "F" || produceSubmitting) {
    return;
  }
  const feedback = feedbackFor(current.uid);
  if (feedback && feedback.kind !== "retry") {
    return;
  }
  const input = $("#f-input");
  const response = input ? input.value.trim() : String(state.fText).trim();
  if (!response) {
    return;
  }
  const first = state.fFirstAttempt;
  produceSubmitting = true;
  clearStatus();
  try {
    const result = await api(sessionPath("check"), {
      method: "POST",
      body: {
        card_uid: current.uid,
        action: "answer",
        response,
      },
    });
    const nextFirst =
      result.feedback?.kind === "retry"
        ? result.feedback.response ?? response
        : first;
    produceSubmitting = false;
    setWindow(result.window, {
      feedback: { uid: current.uid, feedback: result.feedback },
      fFirstAttempt: nextFirst,
      focusNext: result.feedback?.kind !== "retry",
    });
  } catch (error) {
    produceSubmitting = false;
    showStatus(error.message);
  }
}

function setWindow(
  window,
  {
    feedback = null,
    shift = 0,
    cFirstAttempt = null,
    fFirstAttempt = null,
    focusNext = false,
  } = {},
) {
  const focus = window.focus ?? null;
  const retryFeedback = focus?.pending_retry?.feedback ?? null;
  state.window = window;
  state.feedback =
    feedback ??
    (retryFeedback
      ? { uid: focus.uid, feedback: retryFeedback }
      : null);
  state.elementsChoices = {};
  state.elementsChoiceUid = null;
  state.rChoice = null;
  state.rChoiceUid = null;
  state.cUid = null;
  state.cLetters = {};
  state.cCaret = 0;
  state.cFirstAttempt =
    cFirstAttempt ?? retryFeedback?.response ?? null;
  state.fUid = null;
  state.fText = "";
  state.fFirstAttempt =
    fFirstAttempt ?? retryFeedback?.response ?? null;
  renderSession({ shift });
  if (focusNext) {
    focusNextIfAvailable();
  }
}

function currentDraft(current) {
  if (!current) {
    return null;
  }
  if (current.type === "E") {
    return Object.keys(state.elementsChoices).length > 0
      ? { ...state.elementsChoices }
      : null;
  }
  if (current.type === "R") {
    return state.rChoice || null;
  }
  if (current.type === "C") {
    if (Object.keys(state.cLetters).length === 0) {
      return null;
    }
    return constructAnswer(constructLayout(current.card));
  }
  if (current.type === "F") {
    const input = $("#f-input");
    const text = input ? input.value.trim() : String(state.fText).trim();
    return text || null;
  }
  return null;
}

async function advanceFocus(delta) {
  const focus = focusEntry();
  if (!focus) {
    return;
  }
  clearStatus();
  try {
    if (delta > 0 && atSessionEnd()) {
      await loadSession();
      return;
    }
    const result = await api(sessionPath("advance"), {
      method: "POST",
      body: {
        card_uid: focus.uid,
        delta,
        draft: currentDraft(focus),
      },
    });
    setWindow(result.window, {
      feedback: null,
      shift: delta > 0 ? 1 : delta < 0 ? -1 : 0,
    });
  } catch (error) {
    showStatus(error.message);
  }
}

/* The live L has no answer: check it and move on in one click. The Worker
 * still returns the L as the checked card; the client follows with advance. */
async function learnNext() {
  const focus = focusEntry();
  if (!focus) {
    return;
  }
  if (focus.type !== "L" || !isLive(focus)) {
    await advanceFocus(1);
    return;
  }
  clearStatus();
  try {
    const checked = await api(sessionPath("check"), {
      method: "POST",
      body: { card_uid: focus.uid, action: "advance" },
    });
    try {
      const next = await api(sessionPath("advance"), {
        method: "POST",
        body: { card_uid: focus.uid, delta: 1 },
      });
      setWindow(next.window, { feedback: null, shift: 1 });
    } catch (error) {
      setWindow(checked.window, { feedback: null });
      showStatus(error.message);
    }
  } catch (error) {
    showStatus(error.message);
  }
}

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
    '</svg>'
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
  const collapsed = state.lookaheadCollapsed;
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
    for (const node of container.querySelectorAll(".timeline-card[data-uid]")) {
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
    state.lookaheadCollapsed = !state.lookaheadCollapsed;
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
  for (const node of container.querySelectorAll(".timeline-card[data-uid]")) {
    const uid = node.dataset.uid;
    seen.add(uid);
    const rect = node.getBoundingClientRect();
    const old = previous.get(uid);
    let dx = shift * pitch;
    let scale = "";
    if (old) {
      dx =
        old.rect.left + old.rect.width / 2 -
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
        { transform: "translateX(0)", opacity: getComputedStyle(clone).opacity },
        { transform: `translateX(${-shift * pitch}px)`, opacity: 0 },
      ],
      { duration: TIMELINE_SHIFT_MS, easing: TIMELINE_SHIFT_EASING },
    );
    animation.addEventListener("finish", () => clone.remove());
  }
}

let searchTimer = 0;

function clearSearch() {
  window.clearTimeout(searchTimer);
  state.searchRequest += 1;
  state.search = { query: "", birds: [], elements: [], selected: null };
  state.selectedToken = null;
  const input = $("#search-input");
  if (input.value !== "") {
    input.value = "";
  }
  renderEmptySearch();
}

function renderEmptySearch() {
  $("#results").innerHTML = `<div class="results-empty">Type to search birds.</div>`;
  $("#panel").innerHTML = "";
  updateQueryActions();
}

function updateQueryActions() {
  const button = $("#q-session");
  if (button) {
    button.disabled = state.search.query.trim() === "";
  }
}

let creatingSession = false;

async function createSessionFromSearch(text) {
  const query = String(text ?? "").trim();
  if (!query || creatingSession) {
    return;
  }
  creatingSession = true;
  clearStatus();
  try {
    const result = await api("/app/sessions", {
      method: "POST",
      body: { filter: { search: query } },
    });
    state.sessionId = result.session.session_id;
    localStorage.setItem(SESSION_KEY, state.sessionId);
    await loadSession();
    showStatus(`Session created from “${query}”.`);
  } catch (error) {
    showStatus(error.message);
  } finally {
    creatingSession = false;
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

async function runSearch(query) {
  clearStatus();
  const request = (state.searchRequest += 1);
  try {
    const data = await api("/app/birds", {
      method: "POST",
      body: { q: query },
    });
    if (request !== state.searchRequest) {
      return;
    }
    state.search = {
      query,
      birds: data.birds,
      elements: data.elements,
      selected: data.birds[0] ?? null,
    };
    state.selectedToken = state.search.selected?.tokens?.[0] ?? null;
    renderResults();
    renderPanel();
    updateQueryActions();
  } catch (error) {
    if (request === state.searchRequest) {
      showStatus(error.message);
    }
  }
}

function renderResults() {
  const container = $("#results");
  const birds = state.search.birds;
  if (birds.length === 0) {
    container.innerHTML = `<div class="results-empty">No birds match this search.</div>`;
    return;
  }
  const terms = String(state.search.query ?? "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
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
      state.search.selected = birds[Number(row.dataset.index)];
      state.selectedToken = state.search.selected?.tokens?.[0] ?? null;
      renderResults();
      renderPanel();
    });
  }
}

/* A row that matched only on etymology or on the species id has nothing to
 * highlight; say why it is here. */
const DISPLAYED_FIELDS = new Set([
  "latin",
  "order",
  "family",
  "family_he",
  "english",
  "hebrew",
]);

function matchNote(bird, terms) {
  const visibleName = bird.matched.some(
    (match) =>
      match.kind === "name" &&
      match.texts.some((text) => DISPLAYED_FIELDS.has(text.field)),
  );
  if (visibleName) {
    return "";
  }
  const parts = [];
  for (const match of bird.matched) {
    if (match.kind === "name") {
      for (const text of match.texts) {
        parts.push(
          `<span class="why-label">${escapeHtml(text.field)}</span> ${highlight(text.text, terms)}`,
        );
      }
    } else if (match.kind === "element") {
      const texts = [
        ...new Set(match.texts.map((text) => text.text).filter(Boolean)),
      ];
      if (texts.length > 0) {
        parts.push(
          `<span class="why-label">element</span> ${highlight(texts.join(", "), terms)} <span class="why-id">(${escapeHtml(match.element_id)})</span>`,
        );
      }
    }
  }
  if (parts.length === 0) {
    return "";
  }
  return `<span class="r-why" dir="auto">${parts.join(" · ")}</span>`;
}

/* Mark every occurrence of the query terms, so a result explains itself. */
function highlight(value, terms) {
  const text = String(value ?? "");
  if (!text || terms.length === 0) {
    return escapeHtml(text);
  }
  const lowered = text.toLowerCase();
  const ranges = [];
  for (const term of terms) {
    let from = 0;
    let at = lowered.indexOf(term, from);
    while (at !== -1) {
      ranges.push({ start: at, end: at + term.length });
      from = at + term.length;
      at = lowered.indexOf(term, from);
    }
  }
  if (ranges.length === 0) {
    return escapeHtml(text);
  }
  ranges.sort((left, right) => left.start - right.start);
  const merged = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end) {
      last.end = Math.max(last.end, range.end);
    } else {
      merged.push({ ...range });
    }
  }
  let out = "";
  let cursor = 0;
  for (const range of merged) {
    out += escapeHtml(text.slice(cursor, range.start));
    out += `<mark class="match">${escapeHtml(text.slice(range.start, range.end))}</mark>`;
    cursor = range.end;
  }
  return out + escapeHtml(text.slice(cursor));
}

const PART_KINDS = new Set(["part"]);
const HEBREW_KINDS = new Set(["hebrew", "hebrew_word", "family_he"]);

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
            if (selected && token.kind === selected.kind && token.text === selected.text) {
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
      state.selectedToken = tokens[Number(button.dataset.index)];
      renderPanel();
    });
  }
  panel.querySelector(".token.selected")?.scrollIntoView({
    block: "nearest",
    inline: "nearest",
  });
  panel.querySelector(".create-btn--session").addEventListener("click", () => {
    if (selected) {
      createSessionFromSearch(selected.text);
    }
  });
}

function readDrawerSort() {
  try {
    const value = JSON.parse(localStorage.getItem(DRAWER_SORT_KEY));
    if (
      (value?.key === "name" || value?.key === "visited") &&
      (value?.dir === "asc" || value?.dir === "desc")
    ) {
      return value;
    }
  } catch {
    // ignore malformed storage
  }
  return { key: "name", dir: "asc" };
}

function saveDrawerSort() {
  localStorage.setItem(DRAWER_SORT_KEY, JSON.stringify(state.drawerSort));
}

function formatDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return (
    `${date.getFullYear()}-` +
    `${String(date.getMonth() + 1).padStart(2, "0")}-` +
    `${String(date.getDate()).padStart(2, "0")}`
  );
}

function formatVisited(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  const days = Math.floor((Date.now() - date.getTime()) / 86400000);
  if (days <= 0) {
    return "today";
  }
  if (days === 1) {
    return "yesterday";
  }
  if (days < 30) {
    return `${days} days ago`;
  }
  return formatDate(iso);
}

function orderedSessions() {
  const pinned = state.sessions.find((session) => session.session_id === "default");
  const rest = state.sessions.filter((session) => session.session_id !== "default");
  const named = rest.filter((session) => session.name);
  const unnamed = rest.filter((session) => !session.name);
  const sign = state.drawerSort.dir === "asc" ? 1 : -1;
  const compare = (a, b) => {
    if (state.drawerSort.key === "name") {
      const av = (a.name ?? a.session_id).toLowerCase();
      const bv = (b.name ?? b.session_id).toLowerCase();
      return av.localeCompare(bv) * sign;
    }
    const av = new Date(a.updated_at ?? 0).getTime();
    const bv = new Date(b.updated_at ?? 0).getTime();
    return (av - bv) * sign;
  };
  named.sort(compare);
  unnamed.sort(compare);
  return [...(pinned ? [pinned] : []), ...named, ...unnamed];
}

function sessionRow(session) {
  const id = session.session_id;
  const current = id === state.sessionId;
  const isDefault = id === "default";
  const open = state.drawerRow === id;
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
  if (state.confirmDeleteId === id) {
    return `<div class="delete-confirm">
      <span class="current-note">${current ? "Delete and switch to default?" : "Delete this session?"}</span>
      <button class="action-switch" type="button" data-action="confirm-delete">Delete</button>
      <button class="action" type="button" data-action="cancel-delete">Cancel</button>
    </div>`;
  }
  if (state.renamingId === id) {
    return `<div class="rename-row">
      <input class="rename-input" id="rename-input" type="text" value="${escapeHtml(session.name ?? "")}" placeholder="Session name" autocomplete="off">
      <button class="action-switch" type="button" data-action="save-rename">Save</button>
      <button class="action" type="button" data-action="cancel-rename">Cancel</button>
    </div>`;
  }
  const buttons = [];
  if (!current) {
    buttons.push('<button class="action-switch" type="button" data-action="switch">Switch to</button>');
  }
  if (isDefault) {
    buttons.push('<span class="protected-note">protected</span>');
  } else {
    buttons.push('<button class="action" type="button" data-action="rename">Rename</button>');
    buttons.push('<button class="action" type="button" data-action="delete">Delete</button>');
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
    const active = state.drawerSort.key === key;
    button.classList.toggle("active", active);
    for (const arrow of button.querySelectorAll("[data-dir]")) {
      arrow.classList.toggle(
        "on",
        active && arrow.dataset.dir === state.drawerSort.dir,
      );
    }
  }
}

function toggleDrawerSort(key) {
  if (state.drawerSort.key === key) {
    state.drawerSort.dir = state.drawerSort.dir === "asc" ? "desc" : "asc";
  } else {
    state.drawerSort = { key, dir: key === "name" ? "asc" : "desc" };
  }
  saveDrawerSort();
  renderDrawer();
}

function renderDrawer() {
  const list = $("#drawer-list");
  if (!list) {
    return;
  }
  const sessions = orderedSessions();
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
      state.drawerRow = state.drawerRow === id ? null : id;
      state.renamingId = null;
      state.confirmDeleteId = null;
      renderDrawer();
      const top = [...list.querySelectorAll(".srow-top")].find(
        (candidate) => candidate.closest(".srow")?.dataset.id === state.drawerRow,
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
        state.renamingId = null;
        renderDrawer();
      }
    });
  }
}

async function refreshSessions() {
  const { sessions } = await api("/app/sessions");
  state.sessions = sessions;
}

async function openDrawer() {
  if (state.drawerOpen) {
    return;
  }
  state.drawerOpen = true;
  state.renamingId = null;
  state.confirmDeleteId = null;
  $("#session-drawer").hidden = false;
  $("#drawer-scrim").hidden = false;
  $("#session-switch").setAttribute("aria-expanded", "true");
  $("#drawer-list").innerHTML =
    '<div class="drawer-empty">Loading sessions…</div>';
  try {
    await refreshSessions();
    state.drawerRow = state.sessionId;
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
  if (!state.drawerOpen) {
    return;
  }
  state.drawerOpen = false;
  state.renamingId = null;
  state.confirmDeleteId = null;
  $("#session-drawer").hidden = true;
  $("#drawer-scrim").hidden = true;
  $("#session-switch").setAttribute("aria-expanded", "false");
  $("#session-switch").focus();
}

/* The guide is rendered from learn/USER-MANUAL.md at build time and fetched
 * the first time it is opened. It also opens automatically right after a
 * successful login, for newcomers; `auto` lets closing it continue on the
 * card. */
let guideHtml = null;
let guideAutoOpened = false;

async function openGuide({ auto = false } = {}) {
  if (state.guideOpen) {
    return;
  }
  if (state.drawerOpen) {
    closeDrawer();
  }
  state.guideOpen = true;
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
      if (state.guideOpen) {
        body.innerHTML =
          '<p class="guide-loading">Could not load the guide.</p>';
        $("#guide-close").focus();
      }
      return;
    }
  }
  if (!state.guideOpen) {
    return;
  }
  body.innerHTML = guideHtml;
  body.scrollTop = 0;
}

function closeGuide() {
  if (!state.guideOpen) {
    return;
  }
  const auto = guideAutoOpened;
  state.guideOpen = false;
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

async function switchSession(id) {
  if (id !== state.sessionId) {
    state.sessionId = id;
    localStorage.setItem(SESSION_KEY, id);
  }
  try {
    await loadSession();
  } catch (error) {
    showStatus(error.message);
  } finally {
    closeDrawer();
  }
}

async function saveRename(id) {
  const input = $("#rename-input");
  const name = input ? input.value.trim() : "";
  try {
    await api(`/app/sessions/${encodeURIComponent(id)}/rename`, {
      method: "POST",
      body: { name: name || null },
    });
    state.renamingId = null;
    if (id === state.sessionId) {
      await loadSession();
    }
    await refreshSessions();
    renderDrawer();
  } catch (error) {
    showStatus(error.message);
  }
}

async function deleteSession(id) {
  try {
    await api(`/app/sessions/${encodeURIComponent(id)}`, { method: "DELETE" });
    state.confirmDeleteId = null;
    if (id === state.sessionId) {
      state.sessionId = "default";
      localStorage.setItem(SESSION_KEY, "default");
      await loadSession();
      showStatus("Session deleted; switched to default.");
    }
    await refreshSessions();
    state.drawerRow = state.sessionId;
    renderDrawer();
  } catch (error) {
    showStatus(error.message);
  }
}

async function handleRowAction(id, action) {
  if (action === "switch") {
    await switchSession(id);
  } else if (action === "rename") {
    state.renamingId = id;
    state.confirmDeleteId = null;
    renderDrawer();
  } else if (action === "delete") {
    state.confirmDeleteId = id;
    state.renamingId = null;
    renderDrawer();
  } else if (action === "cancel-delete") {
    state.confirmDeleteId = null;
    renderDrawer();
  } else if (action === "cancel-rename") {
    state.renamingId = null;
    renderDrawer();
  } else if (action === "confirm-delete") {
    await deleteSession(id);
  } else if (action === "save-rename") {
    await saveRename(id);
  }
}

async function loadSession() {
  setWindow(await api(sessionPath()));
}

/* Pick the stored session, or the protected default, and load its current
 * card. Shared by the initial boot and a successful login; only the login
 * asks for the guide. */
async function startSession({ showGuide = false } = {}) {
  setUser(tokenUsername());
  try {
    const { sessions } = await api("/app/sessions");
    const stored = localStorage.getItem(SESSION_KEY);
    const selected =
      sessions.find((session) => session.session_id === stored) ??
      sessions.find((session) => session.session_id === "default") ??
      sessions[0];
    if (!selected) {
      throw new Error("No sessions available.");
    }
    state.sessionId = selected.session_id;
    localStorage.setItem(SESSION_KEY, state.sessionId);
    await loadSession();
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
  state.drawerSort = readDrawerSort();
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
    if (state.drawerOpen) {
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
  $("#sort-name").addEventListener("click", () => toggleDrawerSort("name"));
  $("#sort-visited").addEventListener("click", () => toggleDrawerSort("visited"));
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") {
      return;
    }
    if (state.guideOpen) {
      closeGuide();
      return;
    }
    if (!state.drawerOpen) {
      return;
    }
    if (state.confirmDeleteId) {
      state.confirmDeleteId = null;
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
