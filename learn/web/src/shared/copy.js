/* Bilingual card copy and user-facing behaviour messages, shared by both
 * browser clients so the Hebrew and English wording cannot drift. */

export const CARD_TITLES = {
  L: { he: "לימוד", en: "Learn" },
  E: { he: "יסודות", en: "Elements" },
  R: { he: "זיהוי", en: "Recognize" },
  C: { he: "הרכבה", en: "Construct" },
  F: { he: "מבחן", en: "Test" },
};

export const INSTRUCTIONS = {
  E: { he: "בחרו את המשמעות של כל חלק", en: "Choose the meaning of each part" },
  R: { he: "בחרו את השם הלטיני", en: "Choose the Latin name" },
  C: { he: "השלימו את השם הלטיני", en: "Complete the Latin name" },
  F: { he: "הקלידו את השם הלטיני", en: "Type the Latin name" },
};

export const STATUS = {
  retry: { he: "לא בדיוק — נסו שוב.", en: "Not quite — try again." },
  recognizeRetry: {
    he: "לא בדיוק — נסו שוב.",
    en: "Not quite — choose again.",
  },
  correct: { he: "נכון", en: "Correct" },
  nearMiss: {
    he: "כמעט — האיות מוצג.",
    en: "Almost — the spelling is shown.",
  },
  wrong: {
    he: "לא בדיוק — השם הנכון מוצג.",
    en: "Not quite — the correct name is shown.",
  },
  recognizeReveal: {
    he: "התשובה הנכונה מסומנת.",
    en: "Correct answer highlighted.",
  },
};

export const MESSAGES = {
  chooseAllElements: "Choose an answer for every element.",
  chooseAnswer: "Choose an answer.",
};

export function elementsScoreText(feedback) {
  return feedback
    ? `correct ${feedback.correct}/${feedback.total} נכונים`
    : "";
}

export function faceMessage(feedback) {
  if (!feedback) {
    return "";
  }
  if (feedback.kind === "elements") {
    return `Elements: ${feedback.correct}/${feedback.total} correct`;
  }
  if (feedback.kind === "retry") {
    return feedback.message;
  }
  if (feedback.kind === "latin") {
    if (feedback.result.outcome === "correct") {
      return "Correct";
    }
    const label =
      feedback.result.outcome === "near_miss" ? "Near miss" : "Wrong";
    return `${label} — ${feedback.result.expected}`;
  }
  return "";
}
