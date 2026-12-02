import { isSafeHttpUrl } from "./config";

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

function sanitizeImportedAnime(item) {
  if (!item || typeof item !== "object") return null;
  const id = Number(item.id);
  if (!Number.isInteger(id) || id <= 0) return null;
  const cover = item.coverImage && typeof item.coverImage === "object" ? item.coverImage : {};
  const cleanCover = {
    large: isSafeHttpUrl(cover.large) ? cover.large : "",
    extraLarge: isSafeHttpUrl(cover.extraLarge) ? cover.extraLarge : "",
  };
  const out = {
    id,
    title: item.title && typeof item.title === "object" ? item.title : { romaji: String(item.title || "Anime") },
    coverImage: cleanCover,
    format: typeof item.format === "string" ? item.format.slice(0, 24) : undefined,
    episodes: Number.isFinite(Number(item.episodes)) ? Number(item.episodes) : undefined,
    averageScore: Number.isFinite(Number(item.averageScore)) ? Number(item.averageScore) : undefined,
    status: typeof item.status === "string" ? item.status.slice(0, 24) : undefined,
    addedAt: Number.isFinite(Number(item.addedAt)) ? Number(item.addedAt) : Date.now(),
  };
  if (Number.isFinite(Number(item.episodeNumber))) {
    out.episodeNumber = Number(item.episodeNumber);
  }
  if (typeof item.provider === "string") out.provider = item.provider.slice(0, 32);
  if (item.audio === "sub" || item.audio === "dub") out.audio = item.audio;
  if (Number.isFinite(Number(item.progressSeconds))) {
    out.progressSeconds = Math.max(0, Number(item.progressSeconds));
  }
  return out;
}

export function importBackupData(data) {
  if (!data || typeof data !== "object") {
    throw new Error("Invalid backup file");
  }
  if (Array.isArray(data.watchlist)) {
    const clean = data.watchlist.map(sanitizeImportedAnime).filter(Boolean);
    const existing = getWatchlist();
    const seen = new Set(clean.map((i) => i.id));
    const merged = [...clean, ...existing.filter((i) => !seen.has(Number(i.id)))];
    safeWrite(WATCHLIST_KEY, merged);
  }
  if (Array.isArray(data.history)) {
    const clean = data.history.map(sanitizeImportedAnime).filter(Boolean);
    const existing = getHistory();
    const seen = new Set(clean.map((i) => i.id));
    const merged = [...clean, ...existing.filter((i) => !seen.has(Number(i.id)))].slice(0, 40);
    safeWrite(HISTORY_KEY, merged);
  }
  if (typeof data.preferredProvider === "string" && /^[a-z0-9_-]{1,32}$/i.test(data.preferredProvider)) {
    setPreferredProvider(data.preferredProvider);
  }
  if (data.playerPrefs && typeof data.playerPrefs === "object") {
    const p = data.playerPrefs;
    const safePrefs = {};
    if (typeof p.autoSkip === "boolean") safePrefs.autoSkip = p.autoSkip;
    if (typeof p.autoNext === "boolean") safePrefs.autoNext = p.autoNext;
    if (p.defaultAudio === "sub" || p.defaultAudio === "dub") safePrefs.defaultAudio = p.defaultAudio;
    if (p.epViewMode === "grid" || p.epViewMode === "list") safePrefs.epViewMode = p.epViewMode;
    if (["sm", "md", "lg"].includes(p.subSize)) safePrefs.subSize = p.subSize;
    if (Number.isFinite(Number(p.volume))) safePrefs.volume = Math.min(1, Math.max(0, Number(p.volume)));
    setPlayerPrefs(safePrefs);
  }
}
