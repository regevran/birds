/* F card behaviour: three fixed answer rows (first wrong, input, expected)
 * and the bilingual status line. DOM rendering stays in each client. */

import { STATUS } from "../copy.js";
import { alignChars } from "../format.js";

export function produceViewModel({
  feedback,
  firstAttempt,
  text,
  checkable,
}) {
  const retry = feedback?.kind === "retry";
  const final = Boolean(feedback && !retry);
  const result = feedback?.kind === "latin" ? feedback.result : null;
  const nearParts =
    result?.outcome === "near_miss"
      ? alignChars(result.response, result.expected)
      : null;
  const active = checkable && !final;
  const first = firstAttempt;

  const top =
    first && (retry || final)
      ? {
          present: true,
          kind: "text",
          text: first,
          className: `is-wrong${retry ? " is-enter-up" : ""}`,
        }
      : { present: false, className: "" };

  let middle;
  if (!feedback || retry) {
    middle = { kind: "input", className: "is-active", value: text };
  } else if (result.outcome === "correct") {
    middle = {
      kind: "text",
      className: "is-correct",
      text: result.expected,
    };
  } else if (result.outcome === "near_miss") {
    middle = {
      kind: "diff",
      className: "is-near",
      parts: nearParts.attemptParts,
    };
  } else {
    middle = {
      kind: "text",
      className: "is-wrong",
      text: result.response,
    };
  }

  let bottom = { present: false, className: "" };
  if (
    result &&
    (result.outcome === "near_miss" || result.outcome === "wrong")
  ) {
    if (result.outcome === "near_miss") {
      bottom = {
        present: true,
        kind: "diff",
        className: "is-near-correct is-enter-down",
        parts: nearParts.expectedParts,
      };
    } else {
      bottom = {
        present: true,
        kind: "text",
        className: "is-correct is-enter-down",
        text: result.expected,
      };
    }
  }

  let status = null;
  let statusCorrect = false;
  if (retry) {
    status = STATUS.retry;
  } else if (result?.outcome === "correct") {
    status = STATUS.correct;
    statusCorrect = true;
  } else if (result?.outcome === "near_miss") {
    status = STATUS.nearMiss;
  } else if (result) {
    status = STATUS.wrong;
  }

  return {
    retry,
    final,
    active,
    result,
    top,
    middle,
    bottom,
    status,
    statusCorrect,
  };
}
