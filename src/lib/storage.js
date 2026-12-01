const WATCHLIST_KEY = "anivexa_watchlist_v1";
const HISTORY_KEY = "anivexa_history_v1";
const PREFERRED_PROVIDER_KEY = "anivexa_preferred_provider_v1";
const PLAYER_PREFS_KEY = "ani3lix_player_prefs_v1";
const WATCHED_EPS_KEY = "ani3lix_watched_eps_v1";
const LOCAL_PROFILE_KEY = "ani3lix_local_profile_v1";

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
  try {
    if (!provider) {
      localStorage.removeItem(PREFERRED_PROVIDER_KEY);
    } else {
      localStorage.setItem(PREFERRED_PROVIDER_KEY, provider);
    }
  } catch {
    // ignore storage errors
  }
}

export function getPlayerPrefs() {
  return {
    autoSkip: false,
    autoNext: true,
    defaultAudio: "sub",
    epViewMode: "grid",
    volume: 1,
    subSize: "md",
    ...safeRead(PLAYER_PREFS_KEY, {}),
  };
}

export function setPlayerPrefs(patch) {
  const next = { ...getPlayerPrefs(), ...patch };
  safeWrite(PLAYER_PREFS_KEY, next);
  return next;
}

export function resetPlayerPrefs() {
  try {
    localStorage.removeItem(PLAYER_PREFS_KEY);
    localStorage.removeItem(PREFERRED_PROVIDER_KEY);
  } catch {}
  return getPlayerPrefs();
}

export function getLocalProfile() {
  return {
    displayName: "Otaku Guest",
    bio: "Streaming anime on Ani3Lix",
    ...safeRead(LOCAL_PROFILE_KEY, {}),
  };
}

export function setLocalProfile(patch) {
  const next = { ...getLocalProfile(), ...patch };
  safeWrite(LOCAL_PROFILE_KEY, next);
  return next;
}

export function getTotalWatchedEpisodesCount() {
  const all = safeRead(WATCHED_EPS_KEY, {});
  let total = 0;
  for (const list of Object.values(all)) {
    if (Array.isArray(list)) total += list.length;
  }
  return total;
}

export function getWatchedEpisodes(animeId) {
  const all = safeRead(WATCHED_EPS_KEY, {});
  const list = all[String(animeId)];
  return Array.isArray(list) ? list : [];
}

export function markEpisodeWatched(animeId, epNumber) {
  const key = String(animeId);
  const num = Number(epNumber);
  if (!Number.isFinite(num)) return [];
  const all = safeRead(WATCHED_EPS_KEY, {});
  const current = Array.isArray(all[key]) ? all[key] : [];
  if (current.includes(num)) return current;
  const next = [...current, num];
  all[key] = next;
  safeWrite(WATCHED_EPS_KEY, all);
  return next;
}

export function exportBackupData() {
  return {
    app: "Ani3Lix",
    exportedAt: new Date().toISOString(),
    watchlist: getWatchlist(),
    history: getHistory(),
    preferredProvider: getPreferredProvider(),
    playerPrefs: getPlayerPrefs(),
  };
}

export function importBackupData(data) {
  if (!data || typeof data !== "object") {
    throw new Error("Invalid backup file");
  }
  if (Array.isArray(data.watchlist)) {
    const existing = getWatchlist();
    const seen = new Set(data.watchlist.map((i) => Number(i.id)));
    const merged = [...data.watchlist, ...existing.filter((i) => !seen.has(Number(i.id)))];
    safeWrite(WATCHLIST_KEY, merged);
  }
  if (Array.isArray(data.history)) {
    const existing = getHistory();
    const seen = new Set(data.history.map((i) => Number(i.id)));
    const merged = [...data.history, ...existing.filter((i) => !seen.has(Number(i.id)))].slice(0, 40);
    safeWrite(HISTORY_KEY, merged);
  }
  if (typeof data.preferredProvider === "string" && data.preferredProvider) {
    setPreferredProvider(data.preferredProvider);
  }
  if (data.playerPrefs && typeof data.playerPrefs === "object") {
    setPlayerPrefs(data.playerPrefs);
  }
}
