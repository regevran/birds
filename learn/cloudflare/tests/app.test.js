import assert from "node:assert/strict";
import test from "node:test";

import { signToken } from "../src/core.js";
import worker from "../src/index.js";
import { catalog } from "../src/trainer/dataset.js";
import { FakeBucket } from "./support/fake-bucket.js";

const SECRET = "test-secret";
const SPECIES = "acrocephalus-agricola";
const ALL_STATUSES = [
  "regular",
  "introduced",
  "accidental",
  "historical",
  "extinct",
];

function makeEnv() {
  return {
    PROGRESS: new FakeBucket(),
    AUTH_SECRET: SECRET,
    ALLOWED_ORIGINS: "https://regevran.github.io",
    TOKEN_TTL_SECONDS: "3600",
  };
}

function tokenFor(username = "alice") {
  return signToken(
    {
      u: username,
      s: "profile",
      exp: Math.floor(Date.now() / 1000) + 3600,
    },
    SECRET,
  );
}

async function appRequest(env, token, path, { method = "GET", body } = {}) {
  const headers = { Authorization: `Bearer ${token}` };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const request = new Request(`https://worker.test${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const response = await worker.fetch(request, env);
  const text = await response.text();
  return {
    status: response.status,
    headers: response.headers,
    document: text ? JSON.parse(text) : null,
  };
}

function sessionBody(overrides = {}) {
  return {
    name: "Test session",
    filter: { search: SPECIES, statuses: ALL_STATUSES },
    settings: { active_cap: 1 },
    seed: 7,
    ...overrides,
  };
}

async function createSession(env, token, overrides = {}) {
  const response = await appRequest(env, token, "/app/sessions", {
    method: "POST",
    body: sessionBody(overrides),
  });
  assert.equal(response.status, 201);
  return response.document;
}

function sessionId(view) {
  return view.session.session_id;
}

function answerBody(window) {
  const focus = window.focus;
  const bird = catalog.bird(focus.card.species_id);
  switch (focus.type) {
    case "L":
      return { action: "advance" };
    case "E":
      return {
        action: "answer",
        choices: Object.fromEntries(
          focus.card.rows.map((row) => [
            row.element_id,
            catalog.element(row.element_id).he,
          ]),
        ),
      };
    case "R": {
      const accepted = catalog.birdsWithHebrew(focus.card.hebrew);
      return { action: "answer", choice: accepted[0].species_id };
    }
    case "C":
    case "F":
      return { action: "answer", response: bird.latin };
    default:
      throw new Error(`unsupported card type ${focus.type}`);
  }
}

async function currentWindow(env, token, window) {
  const response = await appRequest(
    env,
    token,
    `/app/sessions/${sessionId(window)}`,
  );
  assert.equal(response.status, 200);
  return response.document;
}

async function answer(env, token, window, body) {
  const response = await appRequest(
    env,
    token,
    `/app/sessions/${sessionId(window)}/check`,
    {
      method: "POST",
      body: { card_uid: window.focus.uid, ...body },
    },
  );
  assert.equal(response.status, 200);
  return {
    feedback: response.document.feedback,
    checked: response.document.window,
    window: await currentWindow(env, token, window),
  };
}

async function advanceTo(env, token, window, type) {
  while (window.focus && window.focus.type !== type) {
    window = (await answer(env, token, window, answerBody(window))).window;
  }
  assert.equal(window.focus?.type, type);
  return window;
}

test("the app creates a profile lazily in the user's scope", async () => {
  const env = makeEnv();
  const token = await tokenFor();

  const response = await appRequest(env, token, "/app/profile");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(response.document.profile_id, "alice");
  assert.equal(response.document.global_counter, 0);
  assert.ok(!Object.hasOwn(response.document, "active_session_id"));

  assert.ok(env.PROGRESS.objects.has("users/alice/profile.json"));
  assert.ok(env.PROGRESS.objects.has("users/alice/sessions/default.json"));
});

test("a session can be renamed and cleared without changing its id", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  const view = await createSession(env, token, { name: "Evening" });
  const id = sessionId(view);
  const queueSize = view.session.queue_size;

  let renamed = await appRequest(
    env,
    token,
    `/app/sessions/${id}/rename`,
    { method: "POST", body: { name: "Morning" } },
  );
  assert.equal(renamed.status, 200);
  assert.equal(renamed.document.session.session_id, id);
  assert.equal(renamed.document.session.name, "Morning");
  assert.equal(renamed.document.session.queue_size, queueSize);

  renamed = await appRequest(
    env,
    token,
    `/app/sessions/${id}/rename`,
    { method: "POST", body: { name: "MORNING" } },
  );
  assert.equal(renamed.status, 200);
  assert.equal(renamed.document.session.name, "MORNING");

  const cleared = await appRequest(
    env,
    token,
    `/app/sessions/${id}/rename`,
    { method: "POST", body: { name: null } },
  );
  assert.equal(cleared.status, 200);
  assert.equal(cleared.document.session.name, null);

  const profile = await appRequest(env, token, "/app/profile");
  assert.ok(!Object.hasOwn(profile.document, "active_session_id"));
});

test("rename enforces unique names and protects the default", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  const first = await createSession(env, token, { name: "Evening" });
  const second = await createSession(env, token, { name: "Morning" });
  const firstId = sessionId(first);
  const secondId = sessionId(second);

  const conflict = await appRequest(
    env,
    token,
    `/app/sessions/${firstId}/rename`,
    { method: "POST", body: { name: "  morning  " } },
  );
  assert.equal(conflict.status, 409);
  assert.equal(conflict.document.error, "session_name_taken");
  assert.match(
    conflict.document.message,
    new RegExp(
      `'morning'.*${secondId}.*'Morning'.*case-insensitive name collision`,
    ),
  );

  const selfCase = await appRequest(
    env,
    token,
    `/app/sessions/${firstId}/rename`,
    { method: "POST", body: { name: "EVENING" } },
  );
  assert.equal(selfCase.status, 200);
  assert.equal(selfCase.document.session.name, "EVENING");

  const defaultRename = await appRequest(
    env,
    token,
    "/app/sessions/default/rename",
    { method: "POST", body: { name: "home" } },
  );
  assert.equal(defaultRename.status, 409);
  assert.equal(defaultRename.document.error, "session_default");
  assert.match(defaultRename.document.message, /\(protected\)/);

  const missingName = await appRequest(
    env,
    token,
    `/app/sessions/${firstId}/rename`,
    { method: "POST", body: {} },
  );
  assert.equal(missingName.status, 400);
  assert.equal(missingName.document.error, "invalid_request");
});

test("session handles resolve in the Worker", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  const view = await createSession(env, token, { name: "Evening" });
  const id = sessionId(view);

  let resolved = await appRequest(env, token, "/app/sessions/resolve", {
    method: "POST",
    body: { handle: "evening" },
  });
  assert.equal(resolved.status, 200);
  assert.equal(resolved.document.session.session_id, id);
  assert.ok(!Object.hasOwn(resolved.document.session, "active"));

  resolved = await appRequest(env, token, "/app/sessions/resolve", {
    method: "POST",
    body: { handle: "EVENING", by_name: true },
  });
  assert.equal(resolved.status, 200);
  assert.equal(resolved.document.session.session_id, id);

  resolved = await appRequest(env, token, "/app/sessions/resolve", {
    method: "POST",
    body: { handle: id.toUpperCase() },
  });
  assert.equal(resolved.status, 200);
  assert.equal(resolved.document.session.session_id, id);

  resolved = await appRequest(env, token, "/app/sessions/resolve", {
    method: "POST",
    body: { handle: id.slice(0, 10).toUpperCase() },
  });
  assert.equal(resolved.status, 200);
  assert.equal(resolved.document.session.session_id, id);

  resolved = await appRequest(env, token, "/app/sessions/resolve", {
    method: "POST",
    body: { handle: "DEFAULT" },
  });
  assert.equal(resolved.status, 200);
  assert.equal(resolved.document.session.session_id, "default");
  assert.ok(!Object.hasOwn(resolved.document.session, "active"));

  const missing = await appRequest(env, token, "/app/sessions/resolve", {
    method: "POST",
    body: { handle: "nope" },
  });
  assert.equal(missing.status, 404);
  assert.equal(missing.document.error, "session_not_found");
  assert.match(missing.document.message, /no session matches 'nope'/);

  const empty = await appRequest(env, token, "/app/sessions/resolve", {
    method: "POST",
    body: { handle: "   " },
  });
  assert.equal(empty.status, 400);
  assert.equal(empty.document.error, "invalid_request");
});

test("session resolution reports ambiguous names and prefixes", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  const first = await createSession(env, token, { name: "First" });
  const second = await createSession(env, token, { name: "Second" });
  const firstId = sessionId(first);
  const secondId = sessionId(second);

  const secondKey = `users/alice/sessions/${secondId}.json`;
  const object = await env.PROGRESS.get(secondKey);
  const document = await object.json();
  document.name = "First";
  await env.PROGRESS.put(secondKey, JSON.stringify(document));

  const duplicateName = await appRequest(
    env,
    token,
    "/app/sessions/resolve",
    { method: "POST", body: { handle: "first" } },
  );
  assert.equal(duplicateName.status, 409);
  assert.equal(duplicateName.document.error, "session_ambiguous");
  assert.match(duplicateName.document.message, /session name 'first' is ambiguous/);
  assert.match(duplicateName.document.message, new RegExp(firstId));
  assert.match(duplicateName.document.message, new RegExp(secondId));

  const prefix = await appRequest(env, token, "/app/sessions/resolve", {
    method: "POST",
    body: { handle: secondId.slice(0, 8) },
  });
  assert.equal(prefix.status, 409);
  assert.equal(prefix.document.error, "session_ambiguous");
  assert.match(prefix.document.message, /session id prefix/);
});

test("sessions are independent and answering does not require selection", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  let first = await createSession(env, token, { name: "First" });
  const firstId = sessionId(first);
  const second = await createSession(env, token, { name: "Second" });
  const secondId = sessionId(second);

  const firstView = await appRequest(env, token, `/app/sessions/${firstId}`);
  assert.equal(firstView.status, 200);
  assert.ok(!Object.hasOwn(firstView.document.session, "active"));

  const answered = await appRequest(
    env,
    token,
    `/app/sessions/${firstId}/check`,
    {
      method: "POST",
      body: { card_uid: first.focus.uid, action: "advance" },
    },
  );
  assert.equal(answered.status, 200);
  const afterFirst = await currentWindow(env, token, first);
  assert.equal(afterFirst.focus.type, "E");

  const secondView = await appRequest(
    env,
    token,
    `/app/sessions/${secondId}`,
  );
  assert.equal(secondView.status, 200);
  assert.equal(secondView.document.session.session_id, secondId);
  assert.equal(secondView.document.focus.type, "L");

  const openRoute = await appRequest(
    env,
    token,
    `/app/sessions/${secondId}/open`,
    { method: "POST" },
  );
  assert.equal(openRoute.status, 404);

  const profile = await appRequest(env, token, "/app/profile");
  assert.ok(!Object.hasOwn(profile.document, "active_session_id"));
});

test("a new profile starts with the protected all-birds default session", async () => {
  const env = makeEnv();
  const token = await tokenFor();

  const list = await appRequest(env, token, "/app/sessions");
  assert.equal(list.status, 200);
  assert.ok(!Object.hasOwn(list.document, "active_session_id"));
  assert.equal(list.document.sessions.length, 1);
  const [session] = list.document.sessions;
  assert.equal(session.session_id, "default");
  assert.equal(session.name, "default");
  assert.ok(!Object.hasOwn(session, "active"));
  assert.ok(session.initial_pool_size > 0);
  assert.equal(session.created_from, null);
  assert.equal(session.active_cap, 7);

  const object = await env.PROGRESS.get("users/alice/sessions/default.json");
  const document = await object.json();
  assert.equal(document.name, "default");
  assert.deepEqual(document.filter.statuses, []);

  const refused = await appRequest(env, token, "/app/sessions/default", {
    method: "DELETE",
  });
  assert.equal(refused.status, 409);
  assert.equal(refused.document.error, "session_default");
  assert.match(refused.document.message, /\(protected\)/);
});

test("a session reports its formatted origin and active cap", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  const view = await createSession(env, token);
  const expected =
    `search "${SPECIES}" · status: regular, introduced, accidental, historical, extinct`;
  assert.equal(view.session.created_from, expected);
  assert.equal(view.session.active_cap, 1);

  const list = await appRequest(env, token, "/app/sessions");
  const created = list.document.sessions.find(
    (session) => session.session_id === sessionId(view),
  );
  assert.equal(created.created_from, expected);
  assert.equal(created.active_cap, 1);

  const resolved = await appRequest(env, token, "/app/sessions/resolve", {
    method: "POST",
    body: { handle: sessionId(view) },
  });
  assert.equal(resolved.document.session.created_from, expected);
  assert.equal(resolved.document.session.active_cap, 1);
});

test("a full L-E-R-C-F chain completes the session", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  let view = await createSession(env, token);

  assert.equal(view.focus.type, "L");
  assert.equal(view.focus.card.species_id, SPECIES);
  assert.equal(view.session.pending_size, 0);

  let response = await answer(env, token, view, { action: "advance" });
  assert.equal(response.feedback, null);
  view = response.window;
  assert.equal(view.focus.type, "E");

  response = await answer(env, token, view, answerBody(view));
  assert.equal(response.feedback.kind, "elements");
  assert.equal(response.feedback.correct, response.feedback.total);
  view = response.window;
  assert.equal(view.focus.type, "R");

  response = await answer(env, token, view, answerBody(view));
  assert.equal(response.feedback.kind, "recognize");
  assert.equal(response.feedback.result.correct, true);
  view = response.window;
  assert.equal(view.focus.type, "C");

  response = await answer(env, token, view, {
    action: "answer",
    response: "Acrocephalus agricola",
  });
  assert.equal(response.feedback.kind, "latin");
  assert.equal(response.feedback.result.outcome, "correct");
  view = response.window;
  assert.equal(view.focus.type, "F");

  response = await answer(env, token, view, {
    action: "answer",
    response: "  acrocephalus   AGRICOLA ",
  });
  assert.equal(response.feedback.result.outcome, "correct");
  assert.equal(response.window.focus, null);
  assert.equal(response.window.session.status, "completed");
  assert.equal(response.window.session.session_card_count, 5);
  assert.equal(response.window.session.percent_completed, 100);

  const profile = await appRequest(env, token, "/app/profile");
  assert.equal(profile.document.global_counter, 5);
});

test("a completed session can be restarted in place", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  let window = await createSession(env, token);
  const id = sessionId(window);

  while (window.focus) {
    window = (await answer(env, token, window, answerBody(window))).window;
  }
  assert.equal(window.session.status, "completed");
  assert.equal(window.session.percent_completed, 100);

  const response = await appRequest(
    env,
    token,
    `/app/sessions/${id}/restart`,
    { method: "POST", body: {} },
  );
  assert.equal(response.status, 200);
  const restarted = response.document;
  assert.equal(restarted.session.session_id, id);
  assert.equal(restarted.session.name, "Test session");
  assert.equal(restarted.session.status, "active");
  assert.equal(restarted.session.percent_completed, 0);
  assert.equal(restarted.session.history_size, 0);
  assert.equal(restarted.session.session_card_count, 0);
  assert.equal(restarted.session.initial_pool_size, 1);
  assert.equal(restarted.focus.type, "L");

  const read = await currentWindow(env, token, restarted);
  assert.equal(read.session.status, "active");
  assert.equal(read.session.history_size, 0);
});

test("only a completed session can restart", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  const window = await createSession(env, token);
  const response = await appRequest(
    env,
    token,
    `/app/sessions/${sessionId(window)}/restart`,
    { method: "POST", body: {} },
  );
  assert.equal(response.status, 409);
  assert.equal(response.document.error, "session_not_completed");
});

test("a first wrong R answer is retried without consuming", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  let view = await createSession(env, token);
  view = await advanceTo(env, token, view, "R");

  const wrong = view.focus.card.options.find(
    (option) => option.species_id !== SPECIES,
  );
  let response = await answer(env, token, view, {
    action: "answer",
    choice: wrong.species_id,
  });
  assert.equal(response.feedback.kind, "retry");
  assert.equal(response.feedback.chosen, wrong.latin);
  view = response.window;
  assert.equal(view.focus.type, "R");
  assert.equal(view.focus.attempt, 2);
  assert.equal(Object.hasOwn(view.focus, "retry"), false);
  assert.equal(view.focus.pending_retry.feedback.chosen, wrong.latin);
  assert.equal(view.focus.draft, null);
  assert.equal(view.session.session_card_count, 2);
  assert.equal(view.session.global_counter, 2);

  response = await answer(env, token, view, answerBody(view));
  assert.equal(response.feedback.kind, "recognize");
  assert.equal(response.feedback.result.correct, true);
  assert.equal(response.window.focus.type, "C");
  assert.equal(response.window.session.session_card_count, 3);
});

test("a terminal check clears the retry for a history revisit", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  let view = await createSession(env, token);
  view = await advanceTo(env, token, view, "R");
  const recognizeUid = view.focus.uid;
  const wrong = view.focus.card.options.find(
    (option) => option.species_id !== SPECIES,
  );

  let response = await answer(env, token, view, {
    action: "answer",
    choice: wrong.species_id,
  });
  assert.equal(response.feedback.kind, "retry");
  view = response.window;
  response = await answer(env, token, view, answerBody(view));
  assert.equal(response.feedback.kind, "recognize");
  assert.equal(response.feedback.result.correct, true);
  view = response.window;
  assert.equal(view.focus.type, "C");

  const revisit = await appRequest(
    env,
    token,
    `/app/sessions/${sessionId(view)}/check`,
    {
      method: "POST",
      body: {
        card_uid: recognizeUid,
        action: "answer",
        choice: wrong.species_id,
      },
    },
  );
  assert.equal(revisit.status, 200);
  assert.equal(revisit.document.feedback.kind, "retry");
  assert.equal(revisit.document.window.focus.attempt, 2);
  assert.equal(revisit.document.window.session.history_size, 3);
  assert.equal(
    revisit.document.window.cards.find(
      (card) => card.list === "queue" && card.position === 0,
    ).type,
    "C",
  );
});

test("checking another card clears the pending retry", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  let view = await createSession(env, token);
  view = await advanceTo(env, token, view, "R");
  const wrong = view.focus.card.options.find(
    (option) => option.species_id !== SPECIES,
  );

  let response = await answer(env, token, view, {
    action: "answer",
    choice: wrong.species_id,
  });
  assert.equal(response.feedback.kind, "retry");
  view = response.window;
  assert.equal(view.focus.attempt, 2);

  const learnUid = view.cards.find(
    (card) => card.list === "history" && card.type === "L",
  ).uid;
  const cleared = await appRequest(
    env,
    token,
    `/app/sessions/${sessionId(view)}/check`,
    { method: "POST", body: { card_uid: learnUid, action: "advance" } },
  );
  assert.equal(cleared.status, 200);

  view = await currentWindow(env, token, view);
  assert.equal(view.focus.type, "R");
  assert.equal(view.focus.attempt, 1);
  assert.equal(view.focus.pending_retry, null);
  assert.equal(view.focus.draft, null);

  response = await answer(env, token, view, {
    action: "answer",
    choice: wrong.species_id,
  });
  assert.equal(response.feedback.kind, "retry");
  assert.equal(response.checked.focus.attempt, 2);
});

test("advance stores drafts for E, R, C and F cards", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  let view = await createSession(env, token);

  for (const type of ["E", "R", "C", "F"]) {
    view = await advanceTo(env, token, view, type);
    const uid = view.focus.uid;
    let draft;
    if (type === "E") {
      const row = view.focus.card.rows[0];
      draft = { [row.element_id]: row.options[0] };
    } else if (type === "R") {
      draft = view.focus.card.options[0].species_id;
    } else {
      draft = "Acro";
    }

    const saved = await appRequest(
      env,
      token,
      `/app/sessions/${sessionId(view)}/advance`,
      { method: "POST", body: { card_uid: uid, delta: 0, draft } },
    );
    assert.equal(saved.status, 200);
    assert.equal(saved.document.window.focus.uid, uid);
    assert.deepEqual(saved.document.window.focus.draft, draft);

    const key = `users/alice/sessions/${sessionId(view)}.json`;
    const document = await (await env.PROGRESS.get(key)).json();
    assert.deepEqual(document.drafts[uid], draft);
  }
});

test("a C draft survives navigation and clears on check", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  let view = await createSession(env, token);
  view = await advanceTo(env, token, view, "C");
  const uid = view.focus.uid;
  const at = view.cards.findIndex((card) => card.uid === uid);
  const previous = view.cards[at - 1];
  assert.ok(previous);

  const draft = "Acrocephalus agri";
  let response = await appRequest(
    env,
    token,
    `/app/sessions/${sessionId(view)}/advance`,
    { method: "POST", body: { card_uid: uid, delta: -1, draft } },
  );
  assert.equal(response.status, 200);
  assert.notEqual(response.document.window.focus.uid, uid);

  response = await appRequest(
    env,
    token,
    `/app/sessions/${sessionId(view)}/advance`,
    { method: "POST", body: { card_uid: previous.uid, delta: 1 } },
  );
  assert.equal(response.status, 200);
  assert.equal(response.document.window.focus.uid, uid);
  assert.equal(response.document.window.focus.draft, draft);

  const checked = await answer(env, token, response.document.window, {
    action: "answer",
    response: "nope",
  });
  assert.equal(checked.feedback.kind, "retry");
  assert.equal(checked.checked.focus.attempt, 2);
  assert.equal(checked.checked.focus.draft, null);
  assert.equal(
    checked.checked.focus.pending_retry.feedback.kind,
    "retry",
  );

  const key = `users/alice/sessions/${sessionId(view)}.json`;
  let document = await (await env.PROGRESS.get(key)).json();
  assert.equal(Object.hasOwn(document.drafts, uid), false);
});

test("a retry draft survives navigation until another card is checked", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  let view = await createSession(env, token);
  view = await advanceTo(env, token, view, "C");
  const uid = view.focus.uid;

  let response = await answer(env, token, view, {
    action: "answer",
    response: "nope",
  });
  assert.equal(response.feedback.kind, "retry");
  view = response.checked;
  const at = view.cards.findIndex((card) => card.uid === uid);
  const previous = view.cards[at - 1];
  assert.ok(previous);

  const draft = "Acro";
  response = await appRequest(
    env,
    token,
    `/app/sessions/${sessionId(view)}/advance`,
    { method: "POST", body: { card_uid: uid, delta: -1, draft } },
  );
  assert.equal(response.status, 200);
  response = await appRequest(
    env,
    token,
    `/app/sessions/${sessionId(view)}/advance`,
    { method: "POST", body: { card_uid: previous.uid, delta: 1 } },
  );
  assert.equal(response.status, 200);
  assert.equal(response.document.window.focus.uid, uid);
  assert.equal(response.document.window.focus.attempt, 2);
  assert.equal(response.document.window.focus.draft, draft);
  assert.equal(
    response.document.window.focus.pending_retry.feedback.kind,
    "retry",
  );

  const learnUid = response.document.window.cards.find(
    (card) => card.list === "history" && card.type === "L",
  ).uid;
  const cleared = await appRequest(
    env,
    token,
    `/app/sessions/${sessionId(view)}/check`,
    { method: "POST", body: { card_uid: learnUid, action: "advance" } },
  );
  assert.equal(cleared.status, 200);

  const after = await appRequest(
    env,
    token,
    `/app/sessions/${sessionId(view)}/advance`,
    { method: "POST", body: { card_uid: uid, delta: 0 } },
  );
  assert.equal(after.status, 200);
  assert.equal(after.document.window.focus.uid, uid);
  assert.equal(after.document.window.focus.attempt, 1);
  assert.equal(after.document.window.focus.pending_retry, null);
  assert.equal(after.document.window.focus.draft, null);
});

test("advance rejects a draft of the wrong shape", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  let view = await createSession(env, token);
  view = await advanceTo(env, token, view, "C");
  const response = await appRequest(
    env,
    token,
    `/app/sessions/${sessionId(view)}/advance`,
    {
      method: "POST",
      body: { card_uid: view.focus.uid, delta: 0, draft: 42 },
    },
  );
  assert.equal(response.status, 400);
  assert.equal(response.document.error, "invalid_request");
});

test("a C near miss moves the card back", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  let view = await createSession(env, token);
  view = await advanceTo(env, token, view, "C");

  const response = await answer(env, token, view, {
    action: "answer",
    response: "Acrocephalus agricolo",
  });
  assert.equal(response.feedback.kind, "latin");
  assert.equal(response.feedback.result.outcome, "near_miss");
  view = response.window;
  assert.equal(view.focus.type, "C");
  assert.equal(view.session.session_card_count, 4);

  const profile = await appRequest(env, token, "/app/profile");
});

test("a second wrong F answer falls back to C", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  let view = await createSession(env, token);
  view = await advanceTo(env, token, view, "F");

  let response = await answer(env, token, view, {
    action: "answer",
    response: "Corvus corax",
  });
  assert.equal(response.feedback.kind, "retry");
  view = response.window;
  assert.equal(view.focus.type, "F");
  assert.equal(view.focus.attempt, 2);

  response = await answer(env, token, view, {
    action: "answer",
    response: "Corvus corax",
  });
  assert.equal(response.feedback.kind, "latin");
  assert.equal(response.feedback.result.outcome, "wrong");
  assert.equal(response.window.focus.type, "C");

  const profile = await appRequest(env, token, "/app/profile");
});

test("a card that is no longer current is rejected", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  const view = await createSession(env, token);

  const response = await appRequest(
    env,
    token,
    `/app/sessions/${sessionId(view)}/check`,
    {
      method: "POST",
      body: { card_uid: "c_not-current", action: "advance" },
    },
  );
  assert.equal(response.status, 409);
  assert.equal(response.document.error, "stale_card");
});

test("sessions are listed without an active pointer and any can be deleted", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  const view = await createSession(env, token);
  const id = sessionId(view);

  let list = await appRequest(env, token, "/app/sessions");
  assert.equal(list.status, 200);
  assert.equal(list.document.sessions.length, 2);
  assert.equal(list.document.sessions[0].session_id, "default");
  assert.ok(!Object.hasOwn(list.document, "active_session_id"));
  assert.ok(
    list.document.sessions.every(
      (session) => !Object.hasOwn(session, "active"),
    ),
  );
  assert.ok(
    list.document.sessions.every(
      (session) => session.percent_completed === 0,
    ),
  );

  const closedRoute = await appRequest(
    env,
    token,
    `/app/sessions/${id}/close`,
    { method: "POST" },
  );
  assert.equal(closedRoute.status, 404);

  const deleted = await appRequest(env, token, `/app/sessions/${id}`, {
    method: "DELETE",
  });
  assert.equal(deleted.status, 204);

  list = await appRequest(env, token, "/app/sessions");
  assert.equal(list.document.sessions.length, 1);
  assert.equal(list.document.sessions[0].session_id, "default");

  const profile = await appRequest(env, token, "/app/profile");
  assert.ok(!Object.hasOwn(profile.document, "active_session_id"));
});

test("session names are unique and unnamed sessions are allowed", async () => {
  const env = makeEnv();
  const token = await tokenFor();

  await createSession(env, token, { name: "Morning" });
  const duplicate = await appRequest(env, token, "/app/sessions", {
    method: "POST",
    body: sessionBody({ name: "  morning  " }),
  });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.document.error, "session_name_taken");
  assert.match(
    duplicate.document.message,
    /'morning'.*'Morning'.*case-insensitive name collision/,
  );

  const defaultDuplicate = await appRequest(env, token, "/app/sessions", {
    method: "POST",
    body: sessionBody({ name: "Default" }),
  });
  assert.equal(defaultDuplicate.status, 409);
  assert.equal(defaultDuplicate.document.error, "session_name_taken");

  const unnamed = await createSession(env, token, { name: null });
  assert.equal(unnamed.session.name, null);

  const unnamedAgain = await createSession(env, token, { name: null });
  assert.equal(unnamedAgain.session.name, null);
});

test("an omitted name defaults to the formatted origin", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  const createFromSearch = () =>
    appRequest(env, token, "/app/sessions", {
      method: "POST",
      body: { filter: { search: SPECIES, statuses: ["accidental"] } },
    });

  const base = `search "${SPECIES}" · status: accidental`;
  const first = await createFromSearch();
  assert.equal(first.status, 201);
  assert.equal(first.document.session.name, base);
  assert.equal(first.document.session.created_from, base);

  const second = await createFromSearch();
  assert.equal(second.status, 201);
  assert.equal(second.document.session.name, `${base} (2)`);
  assert.equal(second.document.session.created_from, base);

  const reserved = await createSession(env, token, { name: `${base} (3)` });
  assert.equal(reserved.session.name, `${base} (3)`);
  const third = await createFromSearch();
  assert.equal(third.status, 201);
  assert.equal(third.document.session.name, `${base} (4)`);

  const explicitNull = await createSession(env, token, { name: null });
  assert.equal(explicitNull.session.name, null);

  const noCriteria = await appRequest(env, token, "/app/sessions", {
    method: "POST",
    body: { filter: { statuses: [] }, settings: { active_cap: 1 } },
  });
  assert.equal(noCriteria.status, 201);
  assert.equal(noCriteria.document.session.name, null);
  assert.equal(noCriteria.document.session.created_from, null);
});

test("a filter with no eligible birds is rejected", async () => {
  const env = makeEnv();
  const token = await tokenFor();

  const response = await appRequest(env, token, "/app/sessions", {
    method: "POST",
    body: sessionBody({
      filter: { search: "butorides-striata", statuses: ALL_STATUSES },
    }),
  });
  assert.equal(response.status, 422);
  assert.equal(response.document.error, "empty_pool");
});

test("seeded sessions are reproducible through the API", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  const first = await createSession(env, token, { name: null });
  const second = await createSession(env, token, { name: null });

  const strip = (window) =>
    window.cards.map((card) => [
      card.list,
      card.position,
      card.type,
      card.hebrew,
    ]);
  assert.deepEqual(strip(first), strip(second));
});

test("answering a history card is a redo and keeps the future", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  let view = await createSession(env, token);
  const firstUid = view.focus.uid;

  let response = await answer(env, token, view, { action: "advance" });
  view = response.window;
  const currentUid = view.focus.uid;
  const queueSize = view.session.queue_size;
  const historySize = view.session.history_size;

  const redo = await appRequest(
    env,
    token,
    `/app/sessions/${sessionId(view)}/check`,
    {
      method: "POST",
      body: { card_uid: firstUid, action: "advance" },
    },
  );
  assert.equal(redo.status, 200);
  assert.equal(redo.document.window.focus.uid, firstUid);
  assert.equal(redo.document.window.focus.list, "history");
  assert.equal(
    redo.document.window.cards.find(
      (card) => card.list === "queue" && card.position === 0,
    ).uid,
    currentUid,
  );
  assert.equal(redo.document.window.session.queue_size, queueSize);
  assert.equal(redo.document.window.session.history_size, historySize);
});

test("check centres the window on the checked card; advance moves off it", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  const view = await createSession(env, token);
  const firstUid = view.focus.uid;

  const checked = await appRequest(
    env,
    token,
    `/app/sessions/${sessionId(view)}/check`,
    { method: "POST", body: { card_uid: firstUid, action: "advance" } },
  );
  assert.equal(checked.status, 200);
  assert.equal(checked.document.window.focus.uid, firstUid);
  assert.equal(checked.document.window.focus.list, "history");
  assert.equal(checked.document.window.focus.position, 0);
  const cards = checked.document.window.cards;
  const focusPosition = cards.findIndex((card) => card.uid === firstUid);
  const next = cards[focusPosition + 1];
  assert.equal(next.list, "queue");
  assert.equal(next.position, 0);

  const advance = await appRequest(
    env,
    token,
    `/app/sessions/${sessionId(view)}/advance`,
    { method: "POST", body: { card_uid: firstUid, delta: 1 } },
  );
  assert.equal(advance.status, 200);
  assert.equal(advance.document.window.focus.uid, next.uid);
  assert.equal(advance.document.window.focus.list, "queue");
  assert.equal(advance.document.window.focus.position, 0);
});

test("advance may focus a future card; check on it is not_current", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  const view = await createSession(env, token);
  const key = `users/alice/sessions/${sessionId(view)}.json`;
  const document = await (await env.PROGRESS.get(key)).json();
  const future = document.queue[1];

  const advance = await appRequest(
    env,
    token,
    `/app/sessions/${sessionId(view)}/advance`,
    { method: "POST", body: { card_uid: future.uid, delta: 0 } },
  );
  assert.equal(advance.status, 200);
  assert.equal(advance.document.window.focus.uid, future.uid);
  assert.equal(advance.document.window.focus.list, "queue");
  assert.equal(advance.document.window.focus.position, 1);

  const check = await appRequest(
    env,
    token,
    `/app/sessions/${sessionId(view)}/check`,
    { method: "POST", body: { card_uid: future.uid, action: "advance" } },
  );
  assert.equal(check.status, 409);
  assert.equal(check.document.error, "not_current");
});

test("redo then advance returns the next timeline card, not the current card", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  let view = await createSession(env, token);
  const learnUid = view.focus.uid;
  view = (await answer(env, token, view, answerBody(view))).window;
  view = (await answer(env, token, view, answerBody(view))).window;

  const checked = await appRequest(
    env,
    token,
    `/app/sessions/${sessionId(view)}/check`,
    { method: "POST", body: { card_uid: learnUid, action: "advance" } },
  );
  assert.equal(checked.status, 200);
  assert.equal(checked.document.window.focus.uid, learnUid);
  assert.equal(checked.document.window.focus.list, "history");
  const currentCard = checked.document.window.cards.find(
    (card) => card.list === "queue" && card.position === 0,
  );
  assert.ok(currentCard);

  const advance = await appRequest(
    env,
    token,
    `/app/sessions/${sessionId(view)}/advance`,
    { method: "POST", body: { card_uid: learnUid, delta: 1 } },
  );
  assert.equal(advance.status, 200);
  assert.equal(advance.document.window.focus.type, "E");
  assert.equal(advance.document.window.focus.list, "history");
  assert.notEqual(advance.document.window.focus.uid, currentCard.uid);
});

test("a session read carries a window at the current card", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  const view = await createSession(env, token);
  const read = await appRequest(
    env,
    token,
    `/app/sessions/${sessionId(view)}`,
  );
  assert.equal(read.status, 200);
  assert.equal(read.document.focus.uid, view.focus.uid);
  assert.equal(read.document.focus.list, "queue");
  assert.equal(read.document.focus.position, 0);
});

test("a wrong redo retries first, then rewinds on the second wrong", async () => {
  const env = makeEnv();
  const token = await tokenFor();
  let view = await createSession(env, token);
  let response = await answer(env, token, view, { action: "advance" });
  view = response.window;
  response = await answer(env, token, view, answerBody(view));
  view = response.window;
  const recognizeUid = view.focus.uid;
  const wrong = view.focus.card.options.find(
    (option) => option.species_id !== view.focus.card.species_id,
  );
  response = await answer(env, token, view, answerBody(view));
  view = response.window;
  assert.equal(view.focus.type, "C");

  const body = {
    card_uid: recognizeUid,
    action: "answer",
    choice: wrong.species_id,
  };
  const first = await appRequest(
    env,
    token,
    `/app/sessions/${sessionId(view)}/check`,
    { method: "POST", body },
  );
  assert.equal(first.status, 200);
  assert.equal(first.document.feedback.kind, "retry");
  let window = first.document.window;
  assert.equal(window.focus.uid, recognizeUid);
  assert.equal(window.focus.type, "R");
  assert.equal(window.focus.attempt, 2);
  assert.equal(window.session.history_size, 3);
  let redone = window.cards.find((card) => card.uid === recognizeUid);
  assert.equal(redone.result, "correct");
  assert.equal(
    window.cards.find(
      (card) => card.list === "queue" && card.position === 0,
    ).type,
    "C",
  );

  const second = await appRequest(
    env,
    token,
    `/app/sessions/${sessionId(view)}/check`,
    { method: "POST", body },
  );
  assert.equal(second.status, 200);
  assert.equal(second.document.feedback.kind, "recognize");
  assert.equal(second.document.feedback.result.correct, false);
  window = second.document.window;
  assert.equal(window.focus.uid, recognizeUid);
  assert.equal(window.focus.attempt, 1);
  assert.equal(window.session.history_size, 3);
  redone = window.cards.find((card) => card.uid === recognizeUid);
  assert.equal(redone.result, "wrong");
  assert.equal(
    window.cards.find(
      (card) => card.list === "queue" && card.position === 0,
    ).type,
    "L",
  );
});

