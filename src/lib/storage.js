const WATCHLIST_KEY = "anivexa_watchlist_v1";
const HISTORY_KEY = "anivexa_history_v1";
const PREFERRED_PROVIDER_KEY = "anivexa_preferred_provider_v1";

function safeRead(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function safeWrite(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

export function getWatchlist() {
  return safeRead(WATCHLIST_KEY, []);
}

export function isInWatchlist(animeId) {
  return getWatchlist().some((item) => Number(item.id) === Number(animeId));
}

export function toggleWatchlist(anime) {
  const list = getWatchlist();
  const id = Number(anime.id);
  const exists = list.some((item) => Number(item.id) === id);
  const next = exists
    ? list.filter((item) => Number(item.id) !== id)
    : [
        {
          id,
          title: anime.title,
          coverImage: anime.coverImage,
          format: anime.format,
          episodes: anime.episodes,
          averageScore: anime.averageScore,
          status: anime.status,
          addedAt: Date.now(),
        },
        ...list,
      ];
  safeWrite(WATCHLIST_KEY, next);
  return !exists;
}

export function getHistory() {
  return safeRead(HISTORY_KEY, []);
}

export function saveWatchProgress(entry) {
  const list = getHistory().filter((item) => Number(item.id) !== Number(entry.id));
  const next = [{ ...entry, updatedAt: Date.now() }, ...list].slice(0, 40);
  safeWrite(HISTORY_KEY, next);
}

export function removeHistoryItem(animeId) {
  const next = getHistory().filter((item) => Number(item.id) !== Number(animeId));
  safeWrite(HISTORY_KEY, next);
  return next;
}

export function clearHistory() {
  safeWrite(HISTORY_KEY, []);
}

export function getPreferredProvider() {
  try {
    return localStorage.getItem(PREFERRED_PROVIDER_KEY) || "";
  } catch {
    return "";
  }
}

export function setPreferredProvider(provider) {
  if (!provider) return;
  try {
    localStorage.setItem(PREFERRED_PROVIDER_KEY, provider);
  } catch {
    // ignore storage errors
  }
}
