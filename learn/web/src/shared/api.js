/* Worker access and stored credentials, shared by every browser client. */

import { API_BASE, TOKEN_KEY } from "./config.js";

let unauthorizedHandler = null;

/* The client installs the handler that returns the page to the login screen. */
export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function storeToken(token) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

/* The signed token carries the account name in its payload; the name is only
 * displayed, never trusted for authorization. */
export function tokenUsername() {
  const token = getToken();
  if (!token) {
    return "";
  }
  try {
    const encoded = token
      .split(".")[0]
      .replace(/-/g, "+")
      .replace(/_/g, "/");
    const padded = encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "=");
    const payload = JSON.parse(atob(padded));
    return typeof payload.u === "string" ? payload.u : "";
  } catch {
    return "";
  }
}

export async function api(path, { method = "GET", body, auth = true } = {}) {
  const headers = {};
  const token = getToken();
  if (auth && token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!response.ok) {
    const error = new Error(data?.message || `HTTP ${response.status}`);
    error.status = response.status;
    error.code = data?.error;
    if (response.status === 401 && auth) {
      unauthorizedHandler?.();
    }
    throw error;
  }
  return data;
}
