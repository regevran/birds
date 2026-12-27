import assert from "node:assert/strict";
import test from "node:test";

import { STATUS } from "../src/shared/copy.js";
import {
  elementsAllChosen,
  elementsRowModel,
  initialElementsChoices,
} from "../src/shared/cards/elements.js";
import {
  initialRecognizeChoice,
  recognizeViewModel,
} from "../src/shared/cards/recognize.js";
import {
  applyConstructKey,
  constructAnswer,
  constructLineCells,
  constructLayout,
  constructSlotWidth,
  constructComplete,
  constructTypedValues,
  constructValues,
  constructViewModel,
  constructWordWidth,
  restoreConstructState,
} from "../src/shared/cards/construct.js";
import { produceViewModel } from "../src/shared/cards/produce.js";

const CONSTRUCT_CARD = {
  hebrew: "sample",
  genus_parts: [
    { hebrew: "a", english: "tip", first_letter: "A", length: 4 },
    { hebrew: "b", english: "head", first_letter: "c", length: 8 },
  ],
  epithet_parts: [
    { hebrew: "c", english: "field", first_letter: "a", length: 4 },
    { hebrew: "d", english: "dweller", first_letter: "c", length: 4 },
  ],
};

const FULL_ANSWER = "Acrocephalus agricola";

/* Non-hint letters for FULL_ANSWER. */
function filledLetters(layout) {
  const letters = {};
  const values = constructValues(layout, FULL_ANSWER);
  for (const slot of layout.flat) {
    if (!slot.hint) {
      letters[slot.index] = values[slot.index];
    }
  }
  return letters;
}

test("E choices restore only valid draft options", () => {
  const rows = [
    { element_id: "acro", options: ["one", "two"] },
    { element_id: "cephalus", options: ["three", "four"] },
  ];
  assert.deepEqual(
    initialElementsChoices(rows, { acro: "two", cephalus: "nope" }),
    { acro: "two" },
  );
  assert.deepEqual(initialElementsChoices(rows, null), {});
  assert.equal(
    elementsAllChosen(rows, { acro: "one", cephalus: "three" }),
    true,
  );
  assert.equal(elementsAllChosen(rows, { acro: "one" }), false);
});

test("E row model marks selected, correct and wrong chips", () => {
  const row = {
    element_id: "acro",
    latin_forms: ["acro"],
    theme: "tip",
    options: ["one", "two"],
    option_glosses: ["first", "second"],
  };
  const chosen = elementsRowModel(row, { acro: "one" }, null, true);
  assert.equal(chosen.partName, "acro");
  assert.equal(chosen.options[0].selected, true);
  assert.equal(chosen.options[0].disabled, false);
  assert.equal(chosen.options[1].gloss, "second");

  const feedback = {
    kind: "elements",
    results: [
      { element_id: "acro", chosen: "one", expected: "two", correct: false },
    ],
  };
  const checked = elementsRowModel(row, {}, feedback, true);
  assert.equal(checked.options[0].selected, true);
  assert.equal(checked.options[0].wrong, true);
  assert.equal(checked.options[1].correct, true);
  assert.ok(checked.options.every((option) => option.disabled));
});

test("R draft choice is accepted only when it is an option", () => {
  const view = {
    options: [
      { species_id: "a", latin: "A a" },
      { species_id: "b", latin: "B b" },
    ],
  };
  assert.equal(initialRecognizeChoice(view, "b"), "b");
  assert.equal(initialRecognizeChoice(view, "missing"), null);
  assert.equal(initialRecognizeChoice(view, { a: 1 }), null);
});

test("R model marks retry wrong, selection and final answer", () => {
  const view = {
    species_id: "a",
    options: [
      { species_id: "a", latin: "A a" },
      { species_id: "b", latin: "B b" },
    ],
  };
  const open = recognizeViewModel(view, {
    choice: "a",
    feedback: null,
    checkable: true,
  });
  assert.equal(open.final, false);
  assert.equal(open.hint, null);
  assert.equal(open.options[0].selected, true);
  assert.equal(open.options[0].disabled, false);

  const retry = recognizeViewModel(view, {
    choice: "b",
    feedback: { kind: "retry", chosen: "B b", message: "wrong" },
    checkable: true,
  });
  assert.equal(retry.hint, STATUS.recognizeRetry);
  assert.equal(retry.options[1].retryWrong, true);
  assert.equal(retry.options[1].selected, true);

  const wrongFinal = recognizeViewModel(view, {
    choice: "b",
    feedback: {
      kind: "recognize",
      result: {
        chosen: { species_id: "b", latin: "B b" },
        accepted: ["A a"],
        correct: false,
      },
    },
    checkable: true,
  });
  assert.equal(wrongFinal.final, true);
  assert.equal(wrongFinal.hintClass, "r-hint is-answer");
  assert.equal(wrongFinal.hint, STATUS.recognizeReveal);
  assert.equal(wrongFinal.options[0].correct, true);
  assert.equal(wrongFinal.options[1].finalWrong, true);
  assert.ok(wrongFinal.options.every((option) => option.disabled));
});

test("C scaffold layout places hints and counts letters", () => {
  const layout = constructLayout(CONSTRUCT_CARD);
  assert.equal(layout.flat.length, 20);
  assert.deepEqual(
    layout.flat.filter((slot) => slot.hint).map((slot) => slot.index),
    [0, 4, 12, 16],
  );
  assert.deepEqual(
    layout.flat
      .filter((slot) => slot.hint)
      .map((slot) => slot.hintLetter),
    ["A", "c", "a", "c"],
  );
});

test("C slot width shrinks for narrow space and floors at 12", () => {
  const layout = constructLayout(CONSTRUCT_CARD);
  const wide = constructWordWidth(layout.words[0], 20);
  assert.equal(wide, 274);
  const exact =
    constructWordWidth(layout.words[0], 20) +
    constructWordWidth(layout.words[1], 20) +
    44 +
    22;
  assert.equal(constructSlotWidth(layout, exact), 20);
  const shrunk = constructSlotWidth(layout, exact - 1);
  assert.ok(shrunk < 20 && shrunk >= 12);
  assert.equal(constructSlotWidth(layout, 10), 12);
  assert.equal(constructSlotWidth(layout, 0), 20);
});

test("C values, completion and answer agree with the scaffold", () => {
  const layout = constructLayout(CONSTRUCT_CARD);
  const values = constructValues(layout, FULL_ANSWER);
  assert.deepEqual(
    values,
    Array.from("Acrocephalusagricola".replace(/^./, "A")),
  );
  assert.deepEqual(constructTypedValues(layout, {}), [
    "A", "", "", "",
    "c", "", "", "", "", "", "", "",
    "a", "", "", "",
    "c", "", "", "",
  ]);
  const letters = filledLetters(layout);
  assert.equal(constructComplete(layout, letters), true);
  assert.equal(constructComplete(layout, { ...letters, 19: "" }), false);
  assert.equal(constructAnswer(layout, letters), FULL_ANSWER);
});

test("C draft restore fills letters and moves the caret after them", () => {
  const layout = constructLayout(CONSTRUCT_CARD);
  const full = restoreConstructState(layout, FULL_ANSWER);
  assert.equal(constructAnswer(layout, full.letters), FULL_ANSWER);
  assert.equal(full.caret, 20);

  const partial = restoreConstructState(layout, "Acrocep");
  assert.equal(partial.caret, 7);
  assert.equal(partial.letters[1], "c");
  assert.equal(partial.letters[6], "p");
  assert.equal(partial.letters[0], undefined);

  const empty = restoreConstructState(layout, null);
  assert.deepEqual(empty, { letters: {}, caret: 0 });
});

test("C typing the full answer with a space completes and round-trips a draft", () => {
  const layout = constructLayout(CONSTRUCT_CARD);
  let state = { letters: {}, caret: 0 };
  for (const char of Array.from(FULL_ANSWER)) {
    const result = applyConstructKey(layout, state, char);
    assert.equal(result.handled, true);
    state = result.state;
  }
  assert.equal(constructComplete(layout, state.letters), true);
  assert.equal(state.caret, 20);
  assert.equal(constructAnswer(layout, state.letters), FULL_ANSWER);
  const model = constructViewModel(layout, {
    letters: state.letters,
    caret: state.caret,
    feedback: null,
    firstAttempt: null,
    checkable: true,
  });
  assert.equal(model.complete, true);

  /* Leaving the card saves this answer as the Worker draft; returning
   * restores the letters and the caret and must keep Check enabled. */
  const draft = constructAnswer(layout, state.letters);
  const restored = restoreConstructState(layout, draft);
  assert.deepEqual(restored.letters, state.letters);
  assert.equal(restored.caret, 20);
  assert.equal(
    constructViewModel(layout, {
      letters: restored.letters,
      caret: restored.caret,
      feedback: null,
      firstAttempt: null,
      checkable: true,
    }).complete,
    true,
  );
});

test("C key handling skips hints, edits slots and submits on Enter", () => {
  const layout = constructLayout(CONSTRUCT_CARD);
  let state = { letters: {}, caret: 0 };

  let step = applyConstructKey(layout, state, "x");
  assert.equal(step.handled, true);
  assert.equal(step.state.caret, 1);
  assert.deepEqual(step.state.letters, {});

  state = applyConstructKey(layout, step.state, "c").state;
  assert.equal(state.letters[1], "c");
  assert.equal(state.caret, 2);

  state = applyConstructKey(layout, state, " ").state;
  assert.equal(state.letters[2], undefined);
  assert.equal(state.caret, 2);

  /* A space typed at a hinted slot must not skip past the hint. */
  const atHint = applyConstructKey(layout, { letters: {}, caret: 4 }, " ");
  assert.equal(atHint.state.caret, 4);
  assert.deepEqual(atHint.state.letters, {});

  step = applyConstructKey(layout, state, "Backspace");
  assert.equal(step.state.letters[1], undefined);
  assert.equal(step.state.caret, 1);

  step = applyConstructKey(layout, step.state, "Backspace");
  assert.equal(step.state.caret, 0);

  step = applyConstructKey(layout, state, "ArrowRight");
  assert.equal(step.state.caret, 3);
  step = applyConstructKey(layout, step.state, "ArrowLeft");
  assert.equal(step.state.caret, 2);

  step = applyConstructKey(
    layout,
    { letters: filledLetters(layout), caret: 20 },
    "Enter",
  );
  assert.equal(step.action, "submit");

  step = applyConstructKey(
    layout,
    { letters: {}, caret: 0 },
    "Enter",
  );
  assert.equal(step.action, null);
  assert.equal(applyConstructKey(layout, state, "Shift").handled, false);
  assert.equal(applyConstructKey(layout, state, "Control").handled, false);
});

test("C view model covers live, retry, correct, near miss and wrong", () => {
  const layout = constructLayout(CONSTRUCT_CARD);
  const letters = filledLetters(layout);

  const live = constructViewModel(layout, {
    letters: { 1: "c" },
    caret: 2,
    feedback: null,
    firstAttempt: null,
    checkable: true,
  });
  assert.equal(live.middle.className, "is-active");
  assert.equal(live.middle.activeIndex, 2);
  assert.equal(live.top.present, false);
  assert.equal(live.bottom.present, false);
  assert.equal(live.status, null);
  assert.equal(live.complete, false);
  assert.equal(
    constructViewModel(layout, {
      letters,
      caret: 20,
      feedback: null,
      firstAttempt: null,
      checkable: true,
    }).complete,
    true,
  );

  const retry = constructViewModel(layout, {
    letters: {},
    caret: 0,
    feedback: { kind: "retry", response: FULL_ANSWER, message: "wrong" },
    firstAttempt: FULL_ANSWER,
    checkable: true,
  });
  assert.equal(retry.top.present, true);
  assert.equal(retry.top.className, "is-wrong");
  assert.equal(retry.middle.className, "is-active");
  assert.equal(retry.status, STATUS.retry);

  const correct = constructViewModel(layout, {
    letters,
    caret: 20,
    feedback: {
      kind: "latin",
      result: {
        outcome: "correct",
        expected: FULL_ANSWER,
        response: FULL_ANSWER,
      },
    },
    firstAttempt: null,
    checkable: true,
  });
  assert.equal(correct.final, true);
  assert.equal(correct.middle.className, "is-correct");
  assert.equal(correct.status, STATUS.correct);
  assert.equal(correct.statusCorrect, true);
  assert.equal(correct.bottom.present, false);

  const near = constructViewModel(layout, {
    letters,
    caret: 20,
    feedback: {
      kind: "latin",
      result: {
        outcome: "near_miss",
        expected: FULL_ANSWER,
        response: "Acrocephalus agricol",
      },
    },
    firstAttempt: null,
    checkable: true,
  });
  assert.equal(near.middle.className, "is-near");
  assert.equal(near.middle.diffSide, "attempt");
  assert.equal(near.bottom.present, true);
  assert.equal(near.bottom.className, "is-near-correct");
  assert.equal(near.bottom.diffSide, "expected");
  const nearCells = constructLineCells(layout, near.middle);
  assert.ok(nearCells[19].classes.includes("is-wrong"));
  assert.ok(live.middle && constructLineCells(layout, live.middle)[2].classes.includes("is-active"));

  const wrong = constructViewModel(layout, {
    letters,
    caret: 20,
    feedback: {
      kind: "latin",
      result: {
        outcome: "wrong",
        expected: FULL_ANSWER,
        response: "Wrong answer",
      },
    },
    firstAttempt: null,
    checkable: true,
  });
  assert.equal(wrong.middle.className, "is-wrong");
  assert.equal(wrong.bottom.className, "is-correct");
  assert.equal(wrong.status, STATUS.wrong);
  assert.equal(wrong.statusCorrect, false);
});

test("F view model covers input, retry, correct, near miss and wrong", () => {
  const open = produceViewModel({
    feedback: null,
    firstAttempt: null,
    text: "Acro",
    checkable: true,
  });
  assert.equal(open.middle.kind, "input");
  assert.equal(open.middle.value, "Acro");
  assert.equal(open.active, true);
  assert.equal(open.status, null);

  const retry = produceViewModel({
    feedback: { kind: "retry", response: "Acro", message: "wrong" },
    firstAttempt: "Acro",
    text: "",
    checkable: true,
  });
  assert.equal(retry.top.present, true);
  assert.equal(retry.top.className, "is-wrong is-enter-up");
  assert.equal(retry.middle.kind, "input");
  assert.equal(retry.status, STATUS.retry);

  const correct = produceViewModel({
    feedback: {
      kind: "latin",
      result: {
        outcome: "correct",
        expected: FULL_ANSWER,
        response: FULL_ANSWER,
      },
    },
    firstAttempt: null,
    text: "",
    checkable: true,
  });
  assert.equal(correct.final, true);
  assert.equal(correct.middle.kind, "text");
  assert.equal(correct.middle.className, "is-correct");
  assert.equal(correct.statusCorrect, true);

  const near = produceViewModel({
    feedback: {
      kind: "latin",
      result: {
        outcome: "near_miss",
        expected: FULL_ANSWER,
        response: "Acrocephalus agricol",
      },
    },
    firstAttempt: null,
    text: "",
    checkable: true,
  });
  assert.equal(near.middle.kind, "diff");
  assert.equal(near.middle.className, "is-near");
  assert.equal(near.bottom.kind, "diff");
  assert.equal(near.bottom.className, "is-near-correct is-enter-down");
  assert.equal(near.bottom.parts.at(-1).marked, true);
  assert.equal(near.status, STATUS.nearMiss);

  const wrong = produceViewModel({
    feedback: {
      kind: "latin",
      result: {
        outcome: "wrong",
        expected: FULL_ANSWER,
        response: "Wrong",
      },
    },
    firstAttempt: "First wrong",
    text: "",
    checkable: true,
  });
  assert.equal(wrong.top.present, true);
  assert.equal(wrong.top.className, "is-wrong");
  assert.equal(wrong.middle.className, "is-wrong");
  assert.equal(wrong.bottom.present, true);
  assert.equal(wrong.bottom.className, "is-correct is-enter-down");
  assert.equal(wrong.status, STATUS.wrong);
});
