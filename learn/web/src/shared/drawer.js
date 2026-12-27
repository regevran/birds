/* Session drawer ordering, sort preference and sort toggling. The drawer's
 * markup and open/closed state stay in each client. */

const DRAWER_SORT_KEY = "birds.drawerSort";

export function defaultDrawerSort() {
  return { key: "name", dir: "asc" };
}

export function readDrawerSort() {
  try {
    const value = JSON.parse(localStorage.getItem(DRAWER_SORT_KEY));
    if (
      (value?.key === "name" || value?.key === "visited") &&
      (value?.dir === "asc" || value?.dir === "desc")
    ) {
      return value;
    }
  } catch {
    // ignore malformed storage
  }
  return defaultDrawerSort();
}

export function saveDrawerSort(sort) {
  localStorage.setItem(DRAWER_SORT_KEY, JSON.stringify(sort));
}

/* default first, then named and unnamed groups, each sorted by the chosen
 * key and direction. */
export function orderedSessions(sessions, sort) {
  const pinned = sessions.find((session) => session.session_id === "default");
  const rest = sessions.filter(
    (session) => session.session_id !== "default",
  );
  const named = rest.filter((session) => session.name);
  const unnamed = rest.filter((session) => !session.name);
  const sign = sort.dir === "asc" ? 1 : -1;
  const compare = (a, b) => {
    if (sort.key === "name") {
      const av = (a.name ?? a.session_id).toLowerCase();
      const bv = (b.name ?? b.session_id).toLowerCase();
      return av.localeCompare(bv) * sign;
    }
    const av = new Date(a.updated_at ?? 0).getTime();
    const bv = new Date(b.updated_at ?? 0).getTime();
    return (av - bv) * sign;
  };
  named.sort(compare);
  unnamed.sort(compare);
  return [...(pinned ? [pinned] : []), ...named, ...unnamed];
}

export function nextDrawerSort(current, key) {
  if (current.key === key) {
    return {
      key: current.key,
      dir: current.dir === "asc" ? "desc" : "asc",
    };
  }
  return { key, dir: key === "name" ? "asc" : "desc" };
}
