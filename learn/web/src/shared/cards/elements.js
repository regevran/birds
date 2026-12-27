/* E card behaviour: one choice per element row, bilingual gloss options and
 * per-chip feedback flags. DOM rendering stays in each client. */

/* Restore valid choices from a Worker draft; unknown options are dropped. */
export function initialElementsChoices(rows, draft) {
  const choices = {};
  if (draft && typeof draft === "object") {
    for (const row of rows) {
      const chosen = draft[row.element_id];
      if ((row.options ?? []).includes(chosen)) {
        choices[row.element_id] = chosen;
      }
    }
  }
  return choices;
}

export function elementsAllChosen(rows, choices) {
  return rows.every((row) => choices[row.element_id]);
}

/* One row's options with the selected, correct and wrong marks for the
 * current choices or checked feedback. */
export function elementsRowModel(row, choices, feedback, checkable) {
  const result =
    (feedback?.results ?? []).find(
      (item) => item.element_id === row.element_id,
    ) ?? null;
  const selectedOption = result ? result.chosen : choices[row.element_id];
  const options = (row.options ?? []).map((option, index) => {
    const selected = result
      ? option === result.chosen
      : option === selectedOption;
    const correct = Boolean(result && option === result.expected);
    const wrong = Boolean(
      result && option === result.chosen && !result.correct,
    );
    return {
      value: option,
      gloss: row.option_glosses?.[index] ?? "",
      selected,
      correct,
      wrong,
      pressed: selected,
      disabled: Boolean(feedback || !checkable),
    };
  });
  return {
    elementId: row.element_id,
    partName: (row.latin_forms ?? []).join(" / "),
    theme: row.theme ?? "",
    options,
  };
}
