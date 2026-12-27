/* Session/window behaviour shared by the browser clients: navigation over the
 * Worker-owned window, drafts, check submissions, retries and session
 * actions. No DOM access; views are notified through shared hooks. */

import { api } from "./api.js";
import { SESSION_KEY } from "./config.js";
import { hooks } from "./hooks.js";
import { state } from "./state.js";
import { MESSAGES, faceMessage } from "./copy.js";
import {
  constructAnswer,
  constructComplete,
  constructLayout,
} from "./cards/construct.js";
import { elementsAllChosen } from "./cards/elements.js";

export function persistSessionId(id) {
  state.sessionId = id;
  localStorage.setItem(SESSION_KEY, id);
}

export function sessionPath(action = "") {
  return (
    `/app/sessions/${encodeURIComponent(state.sessionId)}` +
    (action ? `/${action}` : "")
  );
}

export function focusEntry() {
  return state.window?.focus ?? null;
}

export function feedbackFor(uid) {
  return state.feedback?.uid === uid ? state.feedback.feedback : null;
}

export function isLive(entry) {
  return Boolean(entry && entry.list === "queue" && entry.position === 0);
}

/* Absolute position in history ++ queue, from the card's own list position. */
export function timelinePosition(entry) {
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
export function currentPosition() {
  const session = state.window?.session;
  if (!session) {
    return 0;
  }
  return session.queue_size > 0
    ? session.history_size
    : Math.max(0, session.history_size - 1);
}

export function canPrev() {
  const focus = focusEntry();
  return Boolean(focus && timelinePosition(focus) > 0);
}

/* The completed session is one step past its last card. The Worker already
 * serves that terminal window (focus null, no cards), so Next simply reloads
 * it instead of trying to advance past the end of the timeline. */
export function atSessionEnd() {
  const session = state.window?.session;
  const focus = focusEntry();
  return Boolean(
    session &&
      session.status === "completed" &&
      focus &&
      timelinePosition(focus) === session.history_size - 1,
  );
}

export function canNext() {
  const focus = focusEntry();
  if (!focus) {
    return false;
  }
  return atSessionEnd() || timelinePosition(focus) < currentPosition();
}

/* Clear only the client's feedback/presentation for the focused card. The
 * history result stays; the next check is a normal Worker redo. */
export function clearCheckedCard() {
  const current = focusEntry();
  if (!current || !feedbackFor(current.uid)) {
    return;
  }
  setWindow(state.window, { feedback: null });
}

/* Partial answers are Worker drafts. Views keep the live input state synced
 * into shared state before any advance or check. */
export function currentDraft(current) {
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
    return constructAnswer(
      constructLayout(current.card),
      state.cLetters,
    );
  }
  if (current.type === "F") {
    const text = String(state.fText ?? "").trim();
    return text || null;
  }
  return null;
}

export function setWindow(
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
    (retryFeedback ? { uid: focus.uid, feedback: retryFeedback } : null);
  state.elementsChoices = {};
  state.elementsChoiceUid = null;
  state.rChoice = null;
  state.rChoiceUid = null;
  state.cUid = null;
  state.cLetters = {};
  state.cCaret = 0;
  state.cFirstAttempt = cFirstAttempt ?? retryFeedback?.response ?? null;
  state.fUid = null;
  state.fText = "";
  state.fFirstAttempt =
    fFirstAttempt ?? retryFeedback?.response ?? null;
  hooks.renderSession({ shift });
  if (focusNext) {
    hooks.focusNext();
  }
}

export async function advanceFocus(delta) {
  const focus = focusEntry();
  if (!focus) {
    return;
  }
  hooks.clearStatus();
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
    hooks.showStatus(error.message);
  }
}

/* The live L has no answer: check it and move on in one click. The Worker
 * still returns the L as the checked card; the client follows with advance. */
export async function learnNext() {
  const focus = focusEntry();
  if (!focus) {
    return;
  }
  if (focus.type !== "L" || !isLive(focus)) {
    await advanceFocus(1);
    return;
  }
  hooks.clearStatus();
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
      hooks.showStatus(error.message);
    }
  } catch (error) {
    hooks.showStatus(error.message);
  }
}

export function chooseElementsOption(elementId, option) {
  state.elementsChoices[elementId] = option;
}

export async function submitElements() {
  const current = focusEntry();
  if (!current || current.type !== "E" || feedbackFor(current.uid)) {
    return;
  }
  const rows = current.card.rows ?? [];
  if (!elementsAllChosen(rows, state.elementsChoices)) {
    hooks.showStatus(MESSAGES.chooseAllElements);
    return;
  }
  hooks.clearStatus();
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
      hooks.showStatus(message);
    }
  } catch (error) {
    hooks.showStatus(error.message);
  }
}

export function chooseRecognizeOption(speciesId) {
  state.rChoice = speciesId;
}

export async function submitRecognize() {
  const current = focusEntry();
  if (!current || current.type !== "R") {
    return;
  }
  if (!state.rChoice) {
    hooks.showStatus(MESSAGES.chooseAnswer);
    return;
  }
  hooks.clearStatus();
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
    hooks.showStatus(error.message);
  }
}

let constructSubmitting = false;

export async function submitConstruct() {
  const current = focusEntry();
  if (!current || current.type !== "C" || constructSubmitting) {
    return;
  }
  const feedback = feedbackFor(current.uid);
  if (feedback && feedback.kind !== "retry") {
    return;
  }
  const layout = constructLayout(current.card);
  if (!constructComplete(layout, state.cLetters)) {
    return;
  }
  const response = constructAnswer(layout, state.cLetters);
  const first = state.cFirstAttempt;
  constructSubmitting = true;
  hooks.clearStatus();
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
    hooks.showStatus(error.message);
  }
}

let produceSubmitting = false;

export async function submitProduce() {
  const current = focusEntry();
  if (!current || current.type !== "F" || produceSubmitting) {
    return;
  }
  const feedback = feedbackFor(current.uid);
  if (feedback && feedback.kind !== "retry") {
    return;
  }
  const response = String(state.fText ?? "").trim();
  if (!response) {
    return;
  }
  const first = state.fFirstAttempt;
  produceSubmitting = true;
  hooks.clearStatus();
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
    hooks.showStatus(error.message);
  }
}

/* A completed session offers one action: run the same birds again. The
 * Worker keeps the session identity, name and filter; the card plan is new.
 * Returns false on failure so the view can re-enable its Restart button. */
export async function restartCurrentSession() {
  hooks.clearStatus();
  try {
    const window = await api(sessionPath("restart"), {
      method: "POST",
      body: {},
    });
    setWindow(window, { feedback: null });
    await refreshSessions();
    return true;
  } catch (error) {
    hooks.showStatus(error.message);
    return false;
  }
}

export async function loadSession() {
  setWindow(await api(sessionPath()));
}

export async function refreshSessions() {
  const { sessions } = await api("/app/sessions");
  state.sessions = sessions;
  return sessions;
}

/* Pick the stored session, or the protected default, and load its current
 * card. Shared by the initial boot and a successful login. */
export async function bootSession() {
  const { sessions } = await api("/app/sessions");
  const stored = localStorage.getItem(SESSION_KEY);
  const selected =
    sessions.find((session) => session.session_id === stored) ??
    sessions.find((session) => session.session_id === "default") ??
    sessions[0];
  if (!selected) {
    throw new Error("No sessions available.");
  }
  persistSessionId(selected.session_id);
  await loadSession();
  return selected;
}

export async function switchToSession(id) {
  if (id !== state.sessionId) {
    persistSessionId(id);
  }
  try {
    await loadSession();
    return true;
  } catch (error) {
    hooks.showStatus(error.message);
    return false;
  }
}

/* Rename through the Worker; reload the current session when it was renamed
 * so the session bar and drawer show the new name. */
export async function renameSession(id, name) {
  try {
    await api(`/app/sessions/${encodeURIComponent(id)}/rename`, {
      method: "POST",
      body: { name: name || null },
    });
    if (id === state.sessionId) {
      await loadSession();
    }
    await refreshSessions();
    return true;
  } catch (error) {
    hooks.showStatus(error.message);
    return false;
  }
}

/* Delete through the Worker. Deleting the selected session falls back to
 * default and says so. */
export async function deleteSession(id) {
  try {
    await api(`/app/sessions/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (id === state.sessionId) {
      persistSessionId("default");
      await loadSession();
      hooks.showStatus("Session deleted; switched to default.");
    }
    await refreshSessions();
    return true;
  } catch (error) {
    hooks.showStatus(error.message);
    return false;
  }
}
