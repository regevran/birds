/* Shared browser configuration: Worker base, media version and storage keys. */

export const API_BASE = (
  document.querySelector('meta[name="birds-api"]')?.content ||
  "http://localhost:8787"
).replace(/\/+$/, "");
export const MEDIA_VERSION =
  document.querySelector('meta[name="birds-media-version"]')?.content || "v1";
export const TOKEN_KEY = "birds.token";
export const SESSION_KEY = "birds.session";
export const GUIDE_URL = "user-guide.html";
