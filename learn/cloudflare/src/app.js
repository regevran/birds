/* Session API on top of the scheduler and the private R2 store. */

import {
  HttpError,
  jsonResponse,
  readJson,
  revisionOf,
  scopeBase,
} from "./core.js";
import { gradeAnswer } from "./trainer/answers.js";
import { catalog } from "./trainer/dataset.js";
import { GradeError } from "./trainer/grading.js";
import { searchBirds } from "./trainer/search.js";
import {
  SchedulerError,
  activeCapOf,
  advanceView,
  cardFor,
  classifyCard,
  consume,
  completionPercent,
  createProfile,
  createSession,
  redo,
  restartSession,
  windowView,
} from "./trainer/scheduler.js";
import { ViewError } from "./trainer/views.js";

function requireObjectBody(body) {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "invalid_request", "a JSON object body is required");
  }
  return body;
}

function profileKey(identity) {
  return `${scopeBase(identity.scope, identity.username)}profile.json`;
}

function sessionKey(identity, sessionId) {
  return `${scopeBase(
    identity.scope,
    identity.username,
  )}sessions/${sessionId}.json`;
}

function sessionsPrefix(identity) {
  return `${scopeBase(identity.scope, identity.username)}sessions/`;
}

const DEFAULT_SESSION_ID = "default";
const DEFAULT_SESSION_NAME = "default";

function sessionNameKey(name) {
  return typeof name === "string" ? name.trim().toLowerCase() : null;
}

function requestSessionName(value) {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== "string") {
    throw new HttpError(400, "invalid_request", "name must be a string");
  }
  const name = value.trim();
  if (!name) {
    throw new HttpError(400, "invalid_request", "name must not be empty");
  }
  return name;
}

function isDefaultSession(session) {
  return (
    session.session_id === DEFAULT_SESSION_ID ||
    sessionNameKey(session.name) === DEFAULT_SESSION_NAME
  );
}

function sessionLabel(session) {
  return session.name
    ? `${session.session_id} '${session.name}'`
    : session.session_id;
}

function duplicateNameMessage(name, existing) {
  return (
    `session name '${name}' is taken by: ${sessionLabel(existing.document)} ` +
    "(case-insensitive name collision)"
  );
}

/* Default names reuse the formatted created_from text; duplicates get a
 * numeric suffix: 'search "acro"', 'search "acro" (2)', ... */
function unusedDefaultName(base, sessions) {
  const taken = new Set(
    sessions
      .map(({ document }) => sessionNameKey(document.name))
      .filter(Boolean),
  );
  if (!taken.has(base.toLowerCase())) {
    return base;
  }
  for (let counter = 2; ; counter += 1) {
    const candidate = `${base} (${counter})`;
    if (!taken.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
}

async function readJsonObject(bucket, key) {
  const object = await bucket.get(key);
  if (!object) {
    return null;
  }
  const document = await object.json();
  return { document, revision: revisionOf(object.etag) };
}

async function writeJsonObject(bucket, key, document, revision) {
  const bytes = new TextEncoder().encode(
    JSON.stringify(document, null, 2) + "\n",
  );
  const options = { httpMetadata: { contentType: "application/json" } };
  if (revision) {
    options.onlyIf = { etagMatches: revision };
  }
  const result = await bucket.put(key, bytes, options);
  if (result === null || result === undefined) {
    throw new HttpError(
      412,
      "revision_conflict",
      "state changed; reload the session",
    );
  }
  return revisionOf(result.etag);
}

async function loadProfile(env, identity) {
  const key = profileKey(identity);
  const existing = await readJsonObject(env.PROGRESS, key);
  if (existing) {
    return existing;
  }
  const document = createProfile({
    profileId: identity.username,
    name: identity.username,
  });
  document.updated_at = new Date().toISOString();
  const revision = await writeJsonObject(
    env.PROGRESS,
    key,
    document,
  );
  return { document, revision };
}

async function loadSession(env, identity, sessionId) {
  const object = await readJsonObject(
    env.PROGRESS,
    sessionKey(identity, sessionId),
  );
  if (!object) {
    throw new HttpError(404, "session_not_found", "session not found");
  }
  return object;
}

async function listKeys(bucket, prefix) {
  const keys = [];
  let cursor;
  do {
    const page = await bucket.list({ prefix, cursor, limit: 1000 });
    keys.push(...page.objects.map((object) => object.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return keys;
}

async function loadSessions(env, identity) {
  const keys = await listKeys(env.PROGRESS, sessionsPrefix(identity));
  const sessions = [];
  for (const key of keys) {
    const object = await readJsonObject(env.PROGRESS, key);
    if (object) {
      sessions.push(object);
    }
  }
  return sessions;
}

async function ensureDefaultSession(env, identity, profile) {
  let defaultSession = await readJsonObject(
    env.PROGRESS,
    sessionKey(identity, DEFAULT_SESSION_ID),
  );
  if (!defaultSession) {
    const document = createSession(catalog, profile.document, {
      name: DEFAULT_SESSION_NAME,
      filter: { statuses: [] },
      settings: {},
      sessionId: DEFAULT_SESSION_ID,
    });
    const revision = await writeJsonObject(
      env.PROGRESS,
      sessionKey(identity, DEFAULT_SESSION_ID),
      document,
    );
    defaultSession = { document, revision };
  }
  return defaultSession;
}

function profileSummary(profile) {
  return {
    profile_id: profile.profile_id,
    name: profile.name,
    global_counter: profile.global_counter,
    settings: profile.settings,
    created_at: profile.created_at,
    updated_at: profile.updated_at,
  };
}

function sessionSummary(session) {
  return {
    session_id: session.session_id,
    name: session.name,
    status: session.status,
    session_card_count: session.session_card_count,
    percent_completed: completionPercent(session),
    initial_pool_size: session.initial_pool_size,
    queue_size: session.queue.length,
    pending_size: session.pending.length,
    history_size: session.history.length,
    created_from: session.created_from || null,
    active_cap: activeCapOf(session),
    created_at: session.created_at,
    updated_at: session.updated_at,
  };
}

function mapError(error) {
  if (error instanceof HttpError) {
    return error;
  }
  if (error instanceof GradeError || error instanceof ViewError) {
    return new HttpError(400, error.code ?? "invalid_request", error.message);
  }
  if (error instanceof SchedulerError) {
    const status =
      error.code === "stale_card" ||
      error.code === "no_current_card"
        ? 409
        : 400;
    return new HttpError(status, error.code, error.message);
  }
  return error;
}

export async function handleApp(request, env, url, cors, identity) {
  try {
    return await routeApp(request, env, url, cors, identity);
  } catch (error) {
    throw mapError(error);
  }
}

async function routeApp(request, env, url, cors, identity) {
  const method = request.method;

  if (url.pathname === "/app/birds") {
    if (method !== "POST") {
      throw new HttpError(405, "method_not_allowed", "method not allowed");
    }
    return await searchRequest(request, cors);
  }

  if (url.pathname === "/app/profile") {
    if (method !== "GET") {
      throw new HttpError(405, "method_not_allowed", "method not allowed");
    }
    const profile = await loadProfile(env, identity);
    await ensureDefaultSession(env, identity, profile);
    return jsonResponse(profileSummary(profile.document), 200, cors);
  }

  if (url.pathname === "/app/sessions") {
    if (method === "GET") {
      return await listSessions(env, identity, cors);
    }
    if (method === "POST") {
      return await createSessionRequest(env, identity, request, cors);
    }
    throw new HttpError(405, "method_not_allowed", "method not allowed");
  }

  if (url.pathname === "/app/sessions/resolve") {
    if (method !== "POST") {
      throw new HttpError(405, "method_not_allowed", "method not allowed");
    }
    return await resolveSessionRequest(env, identity, request, cors);
  }

  const match = url.pathname.match(
    /^\/app\/sessions\/([A-Za-z0-9_-]+)(?:\/(check|advance|rename|restart))?$/,
  );
  if (!match) {
    throw new HttpError(404, "not_found", "not found");
  }
  const [, sessionId, action] = match;

  if (!action) {
    if (method === "GET") {
      const profile = await loadProfile(env, identity);
      const session = await loadSession(env, identity, sessionId);
      return jsonResponse(
        windowView(catalog, profile.document, session.document),
        200,
        cors,
      );
    }
    if (method === "DELETE") {
      return await deleteSession(env, identity, sessionId, cors);
    }
    throw new HttpError(405, "method_not_allowed", "method not allowed");
  }

  if (action === "rename") {
    if (method !== "POST") {
      throw new HttpError(405, "method_not_allowed", "method not allowed");
    }
    return await renameSession(env, identity, sessionId, request, cors);
  }

  if (action === "restart") {
    if (method !== "POST") {
      throw new HttpError(405, "method_not_allowed", "method not allowed");
    }
    return await restartSessionRequest(env, identity, sessionId, cors);
  }

  if (action === "check") {
    if (method !== "POST") {
      throw new HttpError(405, "method_not_allowed", "method not allowed");
    }
    return await checkRequest(env, identity, sessionId, request, cors);
  }

  if (action === "advance") {
    if (method !== "POST") {
      throw new HttpError(405, "method_not_allowed", "method not allowed");
    }
    return await advanceRequest(env, identity, sessionId, request, cors);
  }

  throw new HttpError(404, "not_found", "not found");
}

async function searchRequest(request, cors) {
  const body = requireObjectBody(await readJson(request));
  const query = body.q ?? "";
  if (typeof query !== "string") {
    throw new HttpError(400, "invalid_request", "q must be a string");
  }
  const { birds, elements } = searchBirds(catalog, query);
  return jsonResponse(
    { birds, elements, count: birds.length },
    200,
    cors,
  );
}

function ambiguityError(subject, entries, advice) {
  const lines = entries.map(({ document }) => `  ${sessionLabel(document)}`);
  return new HttpError(
    409,
    "session_ambiguous",
    `${subject}; ${advice}:\n${lines.join("\n")}`,
  );
}

async function resolveSessionRequest(env, identity, request, cors) {
  const body = requireObjectBody(await readJson(request));
  if (typeof body.handle !== "string" || !body.handle.trim()) {
    throw new HttpError(400, "invalid_request", "handle is required");
  }
  if (body.by_name !== undefined && typeof body.by_name !== "boolean") {
    throw new HttpError(400, "invalid_request", "by_name must be a boolean");
  }
  const handle = body.handle.trim();
  const byName = body.by_name === true;
  const wanted = handle.toLowerCase();
  const profile = await loadProfile(env, identity);
  await ensureDefaultSession(env, identity, profile);
  const sessions = await loadSessions(env, identity);

  const bySessionName = sessions.filter(
    ({ document }) => sessionNameKey(document.name) === wanted,
  );
  if (byName) {
    if (bySessionName.length === 0) {
      throw new HttpError(
        404,
        "session_not_found",
        `no session named '${handle}'`,
      );
    }
    if (bySessionName.length > 1) {
      throw ambiguityError(
        `session name '${handle}' is ambiguous`,
        bySessionName,
        "use an id",
      );
    }
    return jsonResponse(
      { session: sessionSummary(bySessionName[0].document) },
      200,
      cors,
    );
  }

  if (bySessionName.length > 1) {
    throw ambiguityError(
      `session name '${handle}' is ambiguous`,
      bySessionName,
      "use an id",
    );
  }
  if (bySessionName.length === 1) {
    return jsonResponse(
      { session: sessionSummary(bySessionName[0].document) },
      200,
      cors,
    );
  }

  const exactId = sessions.filter(
    ({ document }) => document.session_id.toLowerCase() === wanted,
  );
  if (exactId.length > 1) {
    throw ambiguityError(
      `session id '${handle}' is ambiguous`,
      exactId,
      "use a different id",
    );
  }
  if (exactId.length === 1) {
    return jsonResponse(
      { session: sessionSummary(exactId[0].document) },
      200,
      cors,
    );
  }

  const byPrefix = sessions.filter(({ document }) =>
    document.session_id.toLowerCase().startsWith(wanted),
  );
  if (byPrefix.length === 0) {
    throw new HttpError(
      404,
      "session_not_found",
      `no session matches '${handle}'`,
    );
  }
  if (byPrefix.length > 1) {
    throw ambiguityError(
      `session id prefix '${handle}' is ambiguous`,
      byPrefix,
      "use a longer prefix or an id",
    );
  }
  return jsonResponse(
    { session: sessionSummary(byPrefix[0].document) },
    200,
    cors,
  );
}

async function listSessions(env, identity, cors) {
  const profile = await loadProfile(env, identity);
  await ensureDefaultSession(env, identity, profile);
  const entries = await loadSessions(env, identity);
  const sessions = entries.map(({ document }) => sessionSummary(document));
  sessions.sort((left, right) => {
    const leftDefault = left.session_id === DEFAULT_SESSION_ID ? 0 : 1;
    const rightDefault = right.session_id === DEFAULT_SESSION_ID ? 0 : 1;
    if (leftDefault !== rightDefault) {
      return leftDefault - rightDefault;
    }
    return left.session_id.localeCompare(right.session_id);
  });
  return jsonResponse({ sessions }, 200, cors);
}

async function createSessionRequest(env, identity, request, cors) {
  const body = requireObjectBody(await readJson(request));
  const requestedName = requestSessionName(body.name);
  const useDefaultName = body.name === undefined;
  let seed;
  if (body.seed !== undefined) {
    seed = Number(body.seed);
    if (!Number.isInteger(seed) || seed < 0) {
      throw new HttpError(400, "invalid_request", "seed must be an integer");
    }
  }
  const profile = await loadProfile(env, identity);
  await ensureDefaultSession(env, identity, profile);

  const existingSessions = await loadSessions(env, identity);
  if (requestedName !== null) {
    const wanted = requestedName.toLowerCase();
    const existing = existingSessions.find(
      ({ document }) => sessionNameKey(document.name) === wanted,
    );
    if (existing) {
      throw new HttpError(
        409,
        "session_name_taken",
        duplicateNameMessage(requestedName, existing),
      );
    }
  }

  const session = createSession(catalog, profile.document, {
    name: requestedName,
    filter: body.filter,
    settings: body.settings ?? profile.document.settings,
    seed,
  });

  if (session.queue.length === 0) {
    throw new HttpError(
      422,
      "empty_pool",
      "no eligible birds match this filter",
    );
  }

  if (useDefaultName && session.created_from) {
    session.name = unusedDefaultName(session.created_from, existingSessions);
  }

  await writeJsonObject(
    env.PROGRESS,
    sessionKey(identity, session.session_id),
    session,
  );
  return jsonResponse(
    windowView(catalog, profile.document, session),
    201,
    cors,
  );
}

async function renameSession(env, identity, sessionId, request, cors) {
  const body = requireObjectBody(await readJson(request));
  if (!Object.hasOwn(body, "name")) {
    throw new HttpError(
      400,
      "invalid_request",
      "name is required (use null to clear it)",
    );
  }
  const name = body.name === null ? null : requestSessionName(body.name);
  const profile = await loadProfile(env, identity);
  await ensureDefaultSession(env, identity, profile);
  const session = await loadSession(env, identity, sessionId);
  if (isDefaultSession(session.document)) {
    throw new HttpError(
      409,
      "session_default",
      `the default session cannot be renamed: ${sessionLabel(session.document)} (protected)`,
    );
  }
  if (name !== null) {
    const wanted = name.toLowerCase();
    const existing = (await loadSessions(env, identity)).find(
      ({ document }) =>
        document.session_id !== sessionId &&
        sessionNameKey(document.name) === wanted,
    );
    if (existing) {
      throw new HttpError(
        409,
        "session_name_taken",
        duplicateNameMessage(name, existing),
      );
    }
  }
  session.document.name = name;
  session.document.updated_at = new Date().toISOString();
  await writeJsonObject(
    env.PROGRESS,
    sessionKey(identity, sessionId),
    session.document,
    session.revision,
  );
  return jsonResponse(
    windowView(catalog, profile.document, session.document),
    200,
    cors,
  );
}

async function restartSessionRequest(env, identity, sessionId, cors) {
  const profile = await loadProfile(env, identity);
  const session = await loadSession(env, identity, sessionId);
  if (session.document.status !== "completed") {
    throw new HttpError(
      409,
      "session_not_completed",
      "only a completed session can be restarted",
    );
  }
  const restarted = restartSession(catalog, profile.document, session.document);
  await writeJsonObject(
    env.PROGRESS,
    sessionKey(identity, sessionId),
    restarted,
    session.revision,
  );
  return jsonResponse(windowView(catalog, profile.document, restarted), 200, cors);
}

async function deleteSession(env, identity, sessionId, cors) {
  const profile = await loadProfile(env, identity);
  await ensureDefaultSession(env, identity, profile);
  const session = await loadSession(env, identity, sessionId);
  if (isDefaultSession(session.document)) {
    throw new HttpError(
      409,
      "session_default",
      `the default session cannot be deleted: ${sessionLabel(session.document)} (protected)`,
    );
  }
  await env.PROGRESS.delete(sessionKey(identity, sessionId));
  return new Response(null, { status: 204, headers: cors });
}

async function submitAnswer(env, identity, sessionId, request) {
  const body = requireObjectBody(await readJson(request));
  const profile = await loadProfile(env, identity);
  const session = await loadSession(env, identity, sessionId);
  const cardUid = String(body.card_uid ?? "");
  const position = classifyCard(session.document, cardUid);
  if (position.kind === "missing") {
    throw new HttpError(
      409,
      "stale_card",
      "the submitted card is not in this session",
    );
  }
  if (position.kind === "future") {
    throw new HttpError(
      409,
      "not_current",
      "only the current card can be checked",
    );
  }
  const card = position.card;
  const view = cardFor(catalog, card);
  const action = String(body.action ?? "");
  const previousRetry = session.document.pending_retry ?? null;
  const attempt = previousRetry?.card_uid === cardUid ? 2 : 1;
  // Any check replaces the previous active card. A retry puts it back below.
  session.document.pending_retry = null;
  const drafts = session.document.drafts ?? (session.document.drafts = {});
  if (previousRetry && previousRetry.card_uid !== cardUid) {
    delete drafts[previousRetry.card_uid];
  }
  delete drafts[cardUid];

  let feedback = null;

  if (position.kind === "history") {
    if (card.type === "L") {
      requireAction(action, "advance");
      redo(catalog, profile.document, session.document, cardUid, "advance");
    } else {
      requireAction(action, "answer");
      const graded = gradeAnswer(
        catalog,
        card.species_id,
        card.type,
        view,
        body,
        attempt,
      );
      feedback = graded.feedback;
      if (graded.outcome === "retry") {
        session.document.pending_retry = { card_uid: cardUid, feedback };
      } else {
        // Only "wrong" invalidates; the rest are recorded by redo().
        redo(
          catalog,
          profile.document,
          session.document,
          cardUid,
          graded.outcome,
        );
      }
    }
  } else if (card.type === "L") {
    requireAction(action, "advance");
    consume(catalog, profile.document, session.document, "advance");
  } else {
    requireAction(action, "answer");
    const graded = gradeAnswer(
      catalog,
      card.species_id,
      card.type,
      view,
      body,
      attempt,
    );
    feedback = graded.feedback;
    if (graded.outcome === "correct") {
      consume(catalog, profile.document, session.document, "correct");
    } else if (graded.outcome === "near_miss") {
      consume(catalog, profile.document, session.document, "near_miss");
    } else if (graded.outcome === "retry") {
      session.document.pending_retry = { card_uid: cardUid, feedback };
    } else if (graded.outcome === "wrong") {
      consume(catalog, profile.document, session.document, "wrong");
    } else if (graded.outcome === "graded") {
      consume(catalog, profile.document, session.document, "advance");
    } else {
      throw new HttpError(
        500,
        "invalid_outcome",
        "grading returned an unknown outcome",
      );
    }
  }

  if (
    session.document.queue.length === 0 &&
    session.document.pending.length === 0
  ) {
    session.document.drafts = {};
  }
  session.document.updated_at = new Date().toISOString();
  profile.document.updated_at = new Date().toISOString();
  await writeJsonObject(
    env.PROGRESS,
    sessionKey(identity, sessionId),
    session.document,
    session.revision,
  );
  await writeJsonObject(
    env.PROGRESS,
    profileKey(identity),
    profile.document,
    profile.revision,
  );

  return { feedback, cardUid, profile, session };
}

async function checkRequest(env, identity, sessionId, request, cors) {
  const outcome = await submitAnswer(env, identity, sessionId, request);
  return jsonResponse(
    {
      feedback: outcome.feedback,
      window: windowView(
        catalog,
        outcome.profile.document,
        outcome.session.document,
        outcome.cardUid,
      ),
    },
    200,
    cors,
  );
}

function normalizeDraft(card, view, value) {
  if (value === null || value === undefined) {
    return null;
  }
  if (card.type === "C" || card.type === "F" || card.type === "R") {
    if (typeof value !== "string") {
      throw new HttpError(
        400,
        "invalid_request",
        "draft must be a string for this card",
      );
    }
    const text = value.trim();
    if (text.length > 200) {
      throw new HttpError(400, "invalid_request", "draft is too long");
    }
    if (card.type === "R") {
      return view.options.some((option) => option.species_id === text)
        ? text
        : null;
    }
    return text || null;
  }
  if (card.type === "E") {
    if (typeof value !== "object" || Array.isArray(value)) {
      throw new HttpError(
        400,
        "invalid_request",
        "draft must be an object for an E card",
      );
    }
    const draft = {};
    for (const row of view.rows) {
      const chosen = value[row.element_id];
      if (typeof chosen === "string" && row.options.includes(chosen)) {
        draft[row.element_id] = chosen;
      }
    }
    return Object.keys(draft).length > 0 ? draft : null;
  }
  return null;
}

function sameDraft(left, right) {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
}

async function advanceRequest(env, identity, sessionId, request, cors) {
  const body = requireObjectBody(await readJson(request));
  const cardUid = String(body.card_uid ?? "");
  if (!cardUid) {
    throw new HttpError(400, "invalid_request", "card_uid is required");
  }
  const delta = body.delta;
  if (!Number.isInteger(delta)) {
    throw new HttpError(400, "invalid_request", "delta must be an integer");
  }
  const profile = await loadProfile(env, identity);
  const session = await loadSession(env, identity, sessionId);

  if (Object.hasOwn(body, "draft")) {
    const position = classifyCard(session.document, cardUid);
    if (position.kind !== "missing" && position.kind !== "future") {
      const view = cardFor(catalog, position.card);
      const draft = normalizeDraft(position.card, view, body.draft);
      const drafts = session.document.drafts ?? (session.document.drafts = {});
      const existing = Object.hasOwn(drafts, cardUid)
        ? drafts[cardUid]
        : null;
      if (!sameDraft(existing, draft)) {
        if (draft === null) {
          delete drafts[cardUid];
        } else {
          drafts[cardUid] = draft;
        }
        session.document.updated_at = new Date().toISOString();
        await writeJsonObject(
          env.PROGRESS,
          sessionKey(identity, sessionId),
          session.document,
          session.revision,
        );
      }
    }
  }

  return jsonResponse(
    {
      window: advanceView(
        catalog,
        profile.document,
        session.document,
        cardUid,
        delta,
      ),
    },
    200,
    cors,
  );
}

function requireAction(actual, expected) {
  if (actual !== expected) {
    throw new HttpError(
      400,
      "invalid_action",
      `expected action ${JSON.stringify(expected)}`,
    );
  }
}
