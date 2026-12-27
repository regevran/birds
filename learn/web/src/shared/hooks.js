/* View hooks installed by the active browser client. Shared behaviour calls
 * these instead of touching the DOM, so desktop and mobile render the same
 * state in their own layouts. */

export const hooks = {
  renderSession() {}, // ({ shift }) -> redraw the session bar and focused card
  focusNext() {}, // move keyboard focus to Next when enabled
  showStatus() {}, // (message) -> transient status line
  clearStatus() {}, // hide the status line
  renderResults() {}, // redraw the search result list
  renderPanel() {}, // redraw the selected bird detail
  updateQueryActions() {}, // enable/disable the query Session action
  renderEmptySearch() {}, // redraw the empty-search state
  sessionCreated() {}, // (query) -> client-specific follow-up after create
};

export function setHooks(next) {
  Object.assign(hooks, next);
}
