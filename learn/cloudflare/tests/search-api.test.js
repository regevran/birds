import assert from "node:assert/strict";
import test from "node:test";

import { signToken } from "../src/core.js";
import worker from "../src/index.js";
import { catalog } from "../src/trainer/dataset.js";
import { FakeBucket } from "./support/fake-bucket.js";

const SECRET = "test-secret";
const SPECIES = "acrocephalus-agricola";

function makeEnv() {
  return {
    PROGRESS: new FakeBucket(),
    AUTH_SECRET: SECRET,
    ALLOWED_ORIGINS: "https://regevran.github.io",
  };
}

async function token() {
  return signToken(
    {
      u: "alice",
      s: "profile",
      exp: Math.floor(Date.now() / 1000) + 3600,
    },
    SECRET,
  );
}

async function post(env, auth, path, body) {
  const response = await worker.fetch(
    new Request(`https://worker.test${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body ?? {}),
    }),
    env,
  );
  const text = await response.text();
  return {
    status: response.status,
    document: text ? JSON.parse(text) : null,
  };
}

test("bird search keeps the text-client matching rules", async () => {
  const env = makeEnv();
  const auth = await token();

  const one = await post(env, auth, "/app/birds", {
    q: "PADDYFIELD warbler",
  });
  assert.equal(one.status, 200);
  assert.equal(one.document.count, 1);
  const bird = one.document.birds[0];
  assert.equal(bird.species_id, SPECIES);
  assert.equal(bird.latin, "Acrocephalus agricola");
  assert.equal(bird.has_hebrew, true);
  assert.equal(bird.has_parts, true);
  assert.ok(Array.isArray(bird.status_categories));

  const all = await post(env, auth, "/app/birds", {});
  assert.equal(all.document.count, catalog.birds.length);
  assert.equal(all.document.birds.length, catalog.birds.length);

  const none = await post(env, auth, "/app/birds", {
    q: "paddyfield goose",
  });
  assert.equal(none.document.count, 0);
  assert.deepEqual(none.document.birds, []);

  const bad = await post(env, auth, "/app/birds", { q: 3 });
  assert.equal(bad.status, 400);
});

test("search also matches element meanings and reports why", async () => {
  const env = makeEnv();
  const auth = await token();

  const response = await post(env, auth, "/app/birds", { q: "summit" });
  assert.equal(response.status, 200);
  assert.equal(response.document.count, 10);
  const bird = response.document.birds.find(
    (item) => item.species_id === SPECIES,
  );
  assert.deepEqual(bird.matched, [
    {
      kind: "element",
      element_id: "acro",
      texts: [{ field: "en", text: "summit, peak" }],
    },
  ]);
  assert.deepEqual(
    response.document.elements.map((element) => element.element_id),
    ["acro"],
  );
  assert.equal(response.document.elements[0].en, "summit, peak");
  assert.equal(response.document.elements[0].he, "פסגה");
  assert.equal(response.document.elements[0].bird_count, 10);
});

test("Hebrew gloss search reports the Hebrew match text", async () => {
  const env = makeEnv();
  const auth = await token();

  const response = await post(env, auth, "/app/birds", { q: "חגב" });
  assert.equal(response.status, 200);
  assert.deepEqual(
    response.document.elements.map((element) => element.element_id),
    ["acrido", "locust"],
  );
  const myna = response.document.birds.find(
    (bird) => bird.species_id === "acridotheres-tristis",
  );
  assert.deepEqual(myna.matched, [
    {
      kind: "element",
      element_id: "acrido",
      texts: [{ field: "he", text: "חגב" }],
    },
  ]);
});

test("name matches come before element-only matches", async () => {
  const env = makeEnv();
  const auth = await token();

  const response = await post(env, auth, "/app/birds", { q: "locust" });
  const named = response.document.birds.map((bird) =>
    bird.matched.some((match) => match.kind === "name"),
  );
  const firstElementOnly = named.indexOf(false);
  assert.ok(firstElementOnly > 0);
  assert.ok(named.slice(firstElementOnly).every((value) => !value));
  const myna = response.document.birds.find(
    (bird) => bird.species_id === "acridotheres-tristis",
  );
  assert.deepEqual(myna.matched, [
    {
      kind: "element",
      element_id: "acrido",
      texts: [{ field: "en", text: "locust" }],
    },
  ]);
});

test("a bird can match through several elements", async () => {
  const env = makeEnv();
  const auth = await token();

  const response = await post(env, auth, "/app/birds", {
    q: "white head",
  });
  assert.deepEqual(response.document.elements, []);
  const goose = response.document.birds.find(
    (bird) => bird.species_id === "anser-albifrons",
  );
  const elementIds = goose.matched
    .filter((match) => match.kind === "element")
    .map((match) => match.element_id);
  assert.deepEqual(elementIds, ["alb", "frons"]);
});

test("an empty search lists every bird without match reasons", async () => {
  const env = makeEnv();
  const auth = await token();

  const response = await post(env, auth, "/app/birds", {});
  assert.deepEqual(response.document.elements, []);
  assert.ok(
    response.document.birds.every((bird) => bird.matched.length === 0),
  );
});
