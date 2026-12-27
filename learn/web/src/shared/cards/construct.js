/* C card behaviour: scaffold layout, slot sizing, typed values, caret and
 * key handling, draft restore, and the line model for feedback states. The
 * Worker owns grading and retry; views render the model in their own layout. */

import { STATUS } from "../copy.js";

export function constructLayout(view) {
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
          hintLetter:
            slotIndex === 0 ? String(part.first_letter ?? "") : "",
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

export function constructWordWidth(parts, slotWidth) {
  return (
    parts.reduce((total, { part }) => {
      const letters = Math.max(1, part.length);
      return total + letters * slotWidth + Math.max(0, letters - 1);
    }, 0) +
    24 * Math.max(0, parts.length - 1)
  );
}

/* Normal names keep the design's 20px slots; long names shrink a little
 * rather than leaving the frame, with a floor of 12px. */
export function constructSlotWidth(
  layout,
  available,
  { max = 20, min = 12 } = {},
) {
  if (!(available > 0)) {
    return max;
  }
  for (let slotWidth = max; slotWidth > min; slotWidth -= 1) {
    const width =
      constructWordWidth(layout.words[0], slotWidth) +
      constructWordWidth(layout.words[1], slotWidth) +
      44 +
      22;
    if (width <= available) {
      return slotWidth;
    }
  }
  return min;
}

/* Split a Worker answer string into per-slot values. */
export function constructValues(layout, text) {
  const chunks = String(text ?? "").trim()
    ? String(text ?? "")
        .trim()
        .split(/\s+/)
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

export function constructTypedValues(layout, letters) {
  return layout.flat.map((slot) =>
    slot.hint ? slot.hintLetter : letters[slot.index] ?? "",
  );
}

export function constructComplete(layout, letters) {
  return layout.flat.every(
    (slot) => slot.hint || Boolean(letters[slot.index]),
  );
}

export function constructAnswer(layout, letters) {
  return layout.words
    .map((parts) =>
      parts
        .map(({ slots }) =>
          slots
            .map((slot) =>
              slot.hint
                ? slot.hintLetter
                : letters[slot.index] ?? "",
            )
            .join(""),
        )
        .join(""),
    )
    .join(" ");
}

/* Restore letters and the caret from a saved draft; the caret goes to the
 * first empty slot after restored letters. */
export function restoreConstructState(layout, draft) {
  const letters = {};
  let restored = 0;
  if (typeof draft === "string" && draft) {
    const values = constructValues(layout, draft);
    for (const slot of layout.flat) {
      if (!slot.hint && values[slot.index]) {
        letters[slot.index] = values[slot.index];
        restored += 1;
      }
    }
  }
  let caret = 0;
  if (restored > 0) {
    const empty = layout.flat.find(
      (slot) => !slot.hint && !letters[slot.index],
    );
    caret = empty ? empty.index : layout.flat.length;
  }
  return { letters, caret };
}

/* Apply one key through the scaffold rules. Hinted letters are stepped over
 * and never overwritten; Enter asks for submit only when every slot is set. */
export function applyConstructKey(layout, { letters, caret }, key) {
  const next = { letters: { ...letters }, caret };
  if (key === "ArrowLeft" || key === "ArrowRight") {
    next.caret = Math.max(
      0,
      Math.min(
        layout.flat.length,
        caret + (key === "ArrowLeft" ? -1 : 1),
      ),
    );
    return { state: next, handled: true, action: null };
  }
  if (key === "Backspace") {
    const previous = caret - 1;
    if (previous >= 0) {
      const slot = layout.flat[previous];
      if (!slot.hint) {
        delete next.letters[slot.index];
      }
      next.caret = previous;
    }
    return { state: next, handled: true, action: null };
  }
  if (key === "Enter") {
    return {
      state: next,
      handled: true,
      action: constructComplete(layout, next.letters) ? "submit" : null,
    };
  }
  if (key.length !== 1) {
    return { state: next, handled: false, action: null };
  }
  /* Whitespace is ignored everywhere, including at a hinted slot, so typing
   * a space between the genus and epithet never skips over a hint. */
  if (/\s/.test(key)) {
    return { state: next, handled: true, action: null };
  }
  const slot = layout.flat[next.caret];
  if (!slot) {
    return { state: next, handled: true, action: null };
  }
  if (slot.hint) {
    next.caret = Math.min(layout.flat.length, next.caret + 1);
  } else {
    next.letters[slot.index] = key;
    next.caret = Math.min(layout.flat.length, next.caret + 1);
  }
  return { state: next, handled: true, action: null };
}

/* Per-slot display cells for one scaffold line: value and CSS classes
 * (hint/user, empty, active caret, near-miss diff marks). */
export function constructLineCells(layout, line) {
  if (!line?.present) {
    return [];
  }
  return layout.flat.map((slot) => {
    const value = slot.hint
      ? slot.hintLetter
      : line.values?.[slot.index] ?? "";
    const classes = ["c-slot", slot.hint ? "is-hint" : "is-user"];
    if (!value) {
      classes.push("is-empty");
    }
    if (
      line.activeIndex !== null &&
      line.activeIndex !== undefined &&
      slot.index === line.activeIndex
    ) {
      classes.push("is-active");
    }
    if (line.diff && !slot.hint) {
      const differs =
        String(value).toLowerCase() !==
        String(line.diff[slot.index] ?? "").toLowerCase();
      if (differs) {
        classes.push(
          line.diffSide === "attempt" ? "is-wrong" : "is-correct",
        );
      }
    }
    return { index: slot.index, value, classes };
  });
}

function emptyLine() {
  return {
    present: false,
    className: "",
    values: null,
    activeIndex: null,
    diff: null,
    diffSide: null,
  };
}

/* All three scaffold lines (top wrong, middle input/result, bottom expected)
 * and the bilingual status for the current card state. */
export function constructViewModel(
  layout,
  { letters, caret, feedback, firstAttempt, checkable },
) {
  const typedValues = constructTypedValues(layout, letters);
  const retry = feedback?.kind === "retry";
  const final = Boolean(feedback && !retry);
  const result = feedback?.kind === "latin" ? feedback.result : null;
  const expectedValues = result
    ? constructValues(layout, result.expected)
    : null;
  const attemptValues = result
    ? constructValues(layout, result.response)
    : null;
  const firstValues = firstAttempt
    ? constructValues(layout, firstAttempt)
    : null;
  const active = checkable && !final;

  const top =
    firstValues && (retry || final)
      ? {
          present: true,
          className: "is-wrong",
          values: firstValues,
          activeIndex: null,
          diff: null,
          diffSide: null,
        }
      : emptyLine();

  let middle;
  if (!feedback || retry) {
    middle = {
      present: true,
      className: active ? "is-active" : "",
      values: typedValues,
      activeIndex: active ? caret : null,
      diff: null,
      diffSide: null,
    };
  } else if (result.outcome === "correct") {
    middle = {
      present: true,
      className: "is-correct",
      values: expectedValues,
      activeIndex: null,
      diff: null,
      diffSide: null,
    };
  } else if (result.outcome === "near_miss") {
    middle = {
      present: true,
      className: "is-near",
      values: attemptValues,
      activeIndex: null,
      diff: expectedValues,
      diffSide: "attempt",
    };
  } else {
    middle = {
      present: true,
      className: "is-wrong",
      values: attemptValues,
      activeIndex: null,
      diff: null,
      diffSide: null,
    };
  }

  let bottom = emptyLine();
  if (
    result &&
    (result.outcome === "near_miss" || result.outcome === "wrong")
  ) {
    bottom = {
      present: true,
      className:
        result.outcome === "near_miss" ? "is-near-correct" : "is-correct",
      values: expectedValues,
      activeIndex: null,
      diff: result.outcome === "near_miss" ? attemptValues : null,
      diffSide: result.outcome === "near_miss" ? "expected" : null,
    };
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
    complete: constructComplete(layout, letters),
    status,
    statusCorrect,
    top,
    middle,
    bottom,
  };
}
