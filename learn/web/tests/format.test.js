import assert from "node:assert/strict";
import test from "node:test";

import {
  alignChars,
  escapeHtml,
  factline,
  groupParts,
  highlight,
  matchNote,
  searchTerms,
} from "../src/shared/format.js";
import {
  nextDrawerSort,
  orderedSessions,
} from "../src/shared/drawer.js";

test("escapeHtml covers the markup characters", () => {
  assert.equal(
    escapeHtml(`<a href="x">'&'</a>`),
    "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;",
  );
});

test("groupParts splits parts at word boundaries", () => {
  const groups = groupParts(
    [
      { latin: "Acro" },
      { latin: "cephalus" },
      { latin: "agri" },
      { latin: "cola" },
    ],
    "Acrocephalus agricola",
  );
  assert.deepEqual(
    groups.map((group) => group.map((part) => part.latin)),
    [
      ["Acro", "cephalus"],
      ["agri", "cola"],
    ],
  );
});

test("factline joins order, status and status categories", () => {
  assert.equal(
    factline({
      order: "Passeriformes",
      status: "accidental",
      status_categories: ["rare", "winter"],
    }),
    "Passeriformes · accidental · rare, winter",
  );
  assert.equal(factline({ order: "Passeriformes" }), "Passeriformes");
});

test("alignChars marks only the missing or extra letter", () => {
  const missing = alignChars("agricol", "agricola");
  assert.deepEqual(
    missing.attemptParts.map((part) => part.char).join(""),
    "agricol",
  );
  assert.equal(
    missing.attemptParts.filter((part) => part.marked).length,
    0,
  );
  assert.equal(
    missing.expectedParts.filter((part) => part.marked).length,
    1,
  );
  assert.equal(missing.expectedParts.at(-1).marked, true);

  const extra = alignChars("agricolaa", "agricola");
  assert.equal(
    extra.attemptParts.filter((part) => part.marked).length,
    1,
  );
  assert.equal(
    extra.expectedParts.filter((part) => part.marked).length,
    0,
  );

  const caseOnly = alignChars("A", "a");
  assert.equal(
    caseOnly.attemptParts.filter((part) => part.marked).length,
    0,
  );
});

test("highlight marks every query term and leaves text escaped", () => {
  const terms = searchTerms("  Acro AGRI ");
  assert.deepEqual(terms, ["acro", "agri"]);
  assert.equal(
    highlight("Acrocephalus agricola", terms),
    `<mark class="match">Acro</mark>cephalus <mark class="match">agri</mark>cola`,
  );
  assert.equal(highlight("<b>", terms), "&lt;b&gt;");
});

test("matchNote explains hidden etymology matches only", () => {
  const visible = {
    matched: [
      { kind: "name", texts: [{ field: "latin", text: "Acrocephalus" }] },
    ],
  };
  assert.equal(matchNote(visible, ["acro"]), "");
  const hidden = {
    matched: [
      {
        kind: "element",
        element_id: "acro",
        texts: [{ text: "tip" }],
      },
    ],
  };
  assert.match(
    matchNote(hidden, ["tip"]),
    /r-why.*element.*<mark class="match">tip<\/mark>.*\(acro\)/s,
  );
});

test("drawer ordering pins default and groups named before unnamed", () => {
  const sessions = [
    { session_id: "default", name: null, updated_at: "2026-01-01" },
    { session_id: "u2", name: null, updated_at: "2026-01-03" },
    { session_id: "u1", name: null, updated_at: "2026-01-02" },
    { session_id: "n2", name: "Beta", updated_at: "2026-01-04" },
    { session_id: "n1", name: "alpha", updated_at: "2026-01-05" },
  ];
  assert.deepEqual(
    orderedSessions(sessions, { key: "name", dir: "asc" }).map(
      (session) => session.session_id,
    ),
    ["default", "n1", "n2", "u1", "u2"],
  );
  assert.deepEqual(
    orderedSessions(sessions, { key: "visited", dir: "desc" }).map(
      (session) => session.session_id,
    ),
    ["default", "n1", "n2", "u2", "u1"],
  );
});

test("drawer sort toggles direction on the active key only", () => {
  assert.deepEqual(
    nextDrawerSort({ key: "name", dir: "asc" }, "name"),
    { key: "name", dir: "desc" },
  );
  assert.deepEqual(
    nextDrawerSort({ key: "name", dir: "asc" }, "visited"),
    { key: "visited", dir: "desc" },
  );
  assert.deepEqual(
    nextDrawerSort({ key: "visited", dir: "desc" }, "name"),
    { key: "name", dir: "asc" },
  );
});
