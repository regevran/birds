/* R card behaviour: initial choice from a draft, option marks and the
 * reserved hint line for retry and final feedback. */

import { STATUS } from "../copy.js";

export function initialRecognizeChoice(view, draft) {
  if (
    typeof draft === "string" &&
    (view.options ?? []).some((option) => option.species_id === draft)
  ) {
    return draft;
  }
  return null;
}

export function recognizeViewModel(view, { choice, feedback, checkable }) {
  const retry = feedback?.kind === "retry";
  const final = Boolean(feedback && !retry);
  const chosenId =
    feedback?.kind === "recognize"
      ? feedback.result.chosen?.species_id
      : null;
  const correctId = final
    ? feedback.result.correct
      ? chosenId
      : view.species_id
    : null;
  const options = (view.options ?? []).map((option) => ({
    speciesId: option.species_id,
    latin: option.latin,
    retryWrong: Boolean(retry && option.latin === feedback.chosen),
    selected: !final && option.species_id === choice,
    correct: Boolean(final && option.species_id === correctId),
    finalWrong: Boolean(
      final &&
        option.species_id === chosenId &&
        option.species_id !== correctId,
    ),
    disabled: final || !checkable,
  }));

  let hint = null;
  if (retry) {
    hint = STATUS.recognizeRetry;
  } else if (final) {
    hint = feedback.result.correct
      ? STATUS.correct
      : STATUS.recognizeReveal;
  }
  return {
    retry,
    final,
    hint,
    hintClass: final ? "r-hint is-answer" : "r-hint",
    options,
  };
}
