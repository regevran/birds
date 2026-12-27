/* Shared client state. Each browser page runs one client, so a module-level
 * object is the single shared state; views read it and shared behaviour
 * mutates it. */

export const state = {
  sessionId: null, // "20261122-1831-3c34", the selected Worker session
  window: null, // { session, focus, cards } from the Worker
  feedback: null, // { uid, feedback } for the checked card, or null
  sessions: [], // [{ session_id, name, ... }] from /app/sessions
  search: { query: "", birds: [], elements: [], selected: null },
  selectedToken: null, // { kind: "hebrew", text: "קנית אורז" } from the panel
  searchRequest: 0, // monotonic guard against stale search responses
  elementsChoices: {}, // { element_id: option } for the focused E card
  elementsChoiceUid: null, // card uid the choices belong to
  rChoice: null, // species_id selected on the focused R card
  rChoiceUid: null, // card uid the R choice belongs to
  cUid: null, // card uid the scaffold letters belong to
  cLetters: {}, // { slotIndex: letter } typed into the C scaffold
  cCaret: 0, // active scaffold slot index
  cFirstAttempt: null, // first wrong C response kept for the top line
  fUid: null, // card uid the F input belongs to
  fText: "", // current text in the F answer input
  fFirstAttempt: null, // first wrong F response kept for the top line
};
