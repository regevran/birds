/* Search behaviour shared by the browser clients: executing the Worker
 * search, selection and session creation. Result, panel and action rendering
 * are per-client hooks. */

import { api } from "./api.js";
import { hooks } from "./hooks.js";
import { state } from "./state.js";
import { loadSession, persistSessionId } from "./session.js";

export const PART_KINDS = new Set(["part"]);
export const HEBREW_KINDS = new Set(["hebrew", "hebrew_word", "family_he"]);

export function resetSearch() {
  state.searchRequest += 1;
  state.search = { query: "", birds: [], elements: [], selected: null };
  state.selectedToken = null;
  hooks.renderEmptySearch();
}

export async function runSearch(query) {
  hooks.clearStatus();
  const request = (state.searchRequest += 1);
  try {
    const data = await api("/app/birds", {
      method: "POST",
      body: { q: query },
    });
    if (request !== state.searchRequest) {
      return;
    }
    state.search = {
      query,
      birds: data.birds,
      elements: data.elements,
      selected: data.birds[0] ?? null,
    };
    state.selectedToken = state.search.selected?.tokens?.[0] ?? null;
    hooks.renderResults();
    hooks.renderPanel();
    hooks.updateQueryActions();
  } catch (error) {
    if (request === state.searchRequest) {
      hooks.showStatus(error.message);
    }
  }
}

export function selectSearchBird(bird) {
  state.search.selected = bird;
  state.selectedToken = bird?.tokens?.[0] ?? null;
  hooks.renderResults();
  hooks.renderPanel();
}

export function selectSearchToken(token) {
  state.selectedToken = token;
  hooks.renderPanel();
}

let creatingSession = false;

export async function createSessionFromSearch(text) {
  const query = String(text ?? "").trim();
  if (!query || creatingSession) {
    return;
  }
  creatingSession = true;
  hooks.clearStatus();
  try {
    const result = await api("/app/sessions", {
      method: "POST",
      body: { filter: { search: query } },
    });
    persistSessionId(result.session.session_id);
    await loadSession();
    hooks.showStatus(`Session created from “${query}”.`);
    hooks.sessionCreated(query);
  } catch (error) {
    hooks.showStatus(error.message);
  } finally {
    creatingSession = false;
  }
}
