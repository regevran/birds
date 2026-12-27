/* Illustration URL markup from the Worker's public media route. */

import { API_BASE, MEDIA_VERSION } from "./config.js";
import { escapeHtml } from "./format.js";

export function illustration(speciesId, alt, { eager = false } = {}) {
  if (!speciesId) {
    return "";
  }
  const file = encodeURIComponent(speciesId);
  const src =
    `${API_BASE}/media/illustrations/${encodeURIComponent(MEDIA_VERSION)}` +
    `/${file}.webp`;
  return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="${eager ? "eager" : "lazy"}" decoding="async">`;
}
