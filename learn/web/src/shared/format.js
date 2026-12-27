/* Formatting helpers shared by the browser clients: escaping, names, dates,
 * search highlighting and spelling alignment. */

export function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char],
  );
}

export function factline(view) {
  const parts = [view.order];
  if (view.status) {
    parts.push(view.status);
  }
  const categories = view.status_categories ?? [];
  if (categories.length > 0) {
    parts.push(categories.join(", "));
  }
  return parts.filter(Boolean).join(" · ");
}

export function groupParts(parts, latin) {
  const words = String(latin ?? "").trim().split(/\s+/);
  const groups = [];
  let index = 0;
  for (const word of words) {
    const group = [];
    let length = 0;
    while (index < parts.length && length < word.length) {
      group.push(parts[index]);
      length += parts[index].latin.length;
      index += 1;
    }
    groups.push(group);
  }
  if (index < parts.length) {
    groups.push(parts.slice(index));
  }
  return groups;
}

export function formatDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return (
    `${date.getFullYear()}-` +
    `${String(date.getMonth() + 1).padStart(2, "0")}-` +
    `${String(date.getDate()).padStart(2, "0")}`
  );
}

export function formatVisited(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  const days = Math.floor((Date.now() - date.getTime()) / 86400000);
  if (days <= 0) {
    return "today";
  }
  if (days === 1) {
    return "yesterday";
  }
  if (days < 30) {
    return `${days} days ago`;
  }
  return formatDate(iso);
}

export function searchTerms(query) {
  return String(query ?? "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

/* Mark every occurrence of the query terms, so a result explains itself. */
export function highlight(value, terms) {
  const text = String(value ?? "");
  if (!text || terms.length === 0) {
    return escapeHtml(text);
  }
  const lowered = text.toLowerCase();
  const ranges = [];
  for (const term of terms) {
    let from = 0;
    let at = lowered.indexOf(term, from);
    while (at !== -1) {
      ranges.push({ start: at, end: at + term.length });
      from = at + term.length;
      at = lowered.indexOf(term, from);
    }
  }
  if (ranges.length === 0) {
    return escapeHtml(text);
  }
  ranges.sort((left, right) => left.start - right.start);
  const merged = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end) {
      last.end = Math.max(last.end, range.end);
    } else {
      merged.push({ ...range });
    }
  }
  let out = "";
  let cursor = 0;
  for (const range of merged) {
    out += escapeHtml(text.slice(cursor, range.start));
    out += `<mark class="match">${escapeHtml(text.slice(range.start, range.end))}</mark>`;
    cursor = range.end;
  }
  return out + escapeHtml(text.slice(cursor));
}

/* A row that matched only on etymology or on the species id has nothing to
 * highlight; say why it is here. */
const DISPLAYED_FIELDS = new Set([
  "latin",
  "order",
  "family",
  "family_he",
  "english",
  "hebrew",
]);

export function matchNote(bird, terms) {
  const visibleName = bird.matched.some(
    (match) =>
      match.kind === "name" &&
      match.texts.some((text) => DISPLAYED_FIELDS.has(text.field)),
  );
  if (visibleName) {
    return "";
  }
  const parts = [];
  for (const match of bird.matched) {
    if (match.kind === "name") {
      for (const text of match.texts) {
        parts.push(
          `<span class="why-label">${escapeHtml(text.field)}</span> ${highlight(text.text, terms)}`,
        );
      }
    } else if (match.kind === "element") {
      const texts = [
        ...new Set(match.texts.map((text) => text.text).filter(Boolean)),
      ];
      if (texts.length > 0) {
        parts.push(
          `<span class="why-label">element</span> ${highlight(texts.join(", "), terms)} <span class="why-id">(${escapeHtml(match.element_id)})</span>`,
        );
      }
    }
  }
  if (parts.length === 0) {
    return "";
  }
  return `<span class="r-why" dir="auto">${parts.join(" · ")}</span>`;
}

/* Align the attempt against the expected spelling with a longest-common-
 * subsequence diff. A single missing/extra letter must not mark the whole
 * shifted tail. */
export function alignChars(attempt, expected) {
  const left = Array.from(String(attempt ?? ""));
  const right = Array.from(String(expected ?? ""));
  const rows = Array.from({ length: left.length + 1 }, () =>
    new Array(right.length + 1).fill(0),
  );
  for (let i = 1; i <= left.length; i += 1) {
    for (let j = 1; j <= right.length; j += 1) {
      rows[i][j] =
        left[i - 1].toLowerCase() === right[j - 1].toLowerCase()
          ? rows[i - 1][j - 1] + 1
          : Math.max(rows[i - 1][j], rows[i][j - 1]);
    }
  }

  const attemptParts = [];
  const expectedParts = [];
  let i = left.length;
  let j = right.length;
  while (i > 0 || j > 0) {
    if (
      i > 0 &&
      j > 0 &&
      left[i - 1].toLowerCase() === right[j - 1].toLowerCase()
    ) {
      attemptParts.push({ char: left[i - 1], marked: false });
      expectedParts.push({ char: right[j - 1], marked: false });
      i -= 1;
      j -= 1;
    } else if (j > 0 && (i === 0 || rows[i][j - 1] >= rows[i - 1][j])) {
      expectedParts.push({ char: right[j - 1], marked: true });
      j -= 1;
    } else {
      attemptParts.push({ char: left[i - 1], marked: true });
      i -= 1;
    }
  }
  attemptParts.reverse();
  expectedParts.reverse();
  return { attemptParts, expectedParts };
}
