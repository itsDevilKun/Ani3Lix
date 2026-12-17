import { isSafeHttpUrl } from "./config";

const WATCHLIST_KEY = "anivexa_watchlist_v1";
const HISTORY_KEY = "anivexa_history_v1";
const PREFERRED_PROVIDER_KEY = "anivexa_preferred_provider_v1";
const PLAYER_PREFS_KEY = "ani3lix_player_prefs_v1";
const WATCHED_EPS_KEY = "ani3lix_watched_eps_v1";
const LOCAL_PROFILE_KEY = "ani3lix_local_profile_v1";
const PLAYLISTS_KEY = "ani3lix_playlists_v1";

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
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("ani3lix:storage-changed"));
    }
  } catch {
    // ignore quota errors
  }
}

export const WATCHLIST_STATUSES = [
  { id: "watching", label: "Watching" },
  { id: "planning", label: "Plan to Watch" },
  { id: "completed", label: "Completed" },
  { id: "on_hold", label: "On Hold" },
];

export function getWatchlist() {
  return safeRead(WATCHLIST_KEY, []);
}

export function isInWatchlist(animeId) {
  return getWatchlist().some((item) => Number(item.id) === Number(animeId));
}

export function getWatchlistStatus(animeId) {
  const found = getWatchlist().find((item) => Number(item.id) === Number(animeId));
  return found ? found.listStatus || "watching" : "";
}

export function setWatchlistStatus(anime, listStatus = "watching") {
  const list = getWatchlist();
  const id = Number(anime.id);
  const existing = list.find((item) => Number(item.id) === id);
  const entry = {
    ...(existing || {}),
    id,
    title: anime.title,
    coverImage: anime.coverImage,
    format: anime.format,
    episodes: anime.episodes,
    averageScore: anime.averageScore,
    status: anime.status,
    listStatus,
    addedAt: existing?.addedAt || Date.now(),
  };
  const next = [entry, ...list.filter((item) => Number(item.id) !== id)];
  safeWrite(WATCHLIST_KEY, next);
  return next;
}

export function toggleWatchlist(anime, listStatus = "watching") {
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
          listStatus,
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
    titleLang: "english",
    epViewMode: "grid",
    volume: 1,
    seekSeconds: 10,
    subSize: "md",
    subColor: "#ffffff",
    subBg: "box",
    subOffset: "normal",
    videoFit: "contain",
    cinemaGlow: true,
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
    avatarUrl: "",
    ...safeRead(LOCAL_PROFILE_KEY, {}),
  };
}

export function setLocalProfile(patch) {
  const next = { ...getLocalProfile(), ...patch };
  safeWrite(LOCAL_PROFILE_KEY, next);
  return next;
}

export function getAllWatchedEpisodesMap() {
  const all = safeRead(WATCHED_EPS_KEY, {});
  return all && typeof all === "object" ? all : {};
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

export function toggleEpisodeWatched(animeId, epNumber) {
  const key = String(animeId);
  const num = Number(epNumber);
  if (!Number.isFinite(num)) return [];
  const all = safeRead(WATCHED_EPS_KEY, {});
  const current = Array.isArray(all[key]) ? all[key] : [];
  const next = current.includes(num) ? current.filter((n) => n !== num) : [...current, num];
  all[key] = next;
  safeWrite(WATCHED_EPS_KEY, all);
  return next;
}

export function markEpisodesUpTo(animeId, epNumbers = []) {
  const key = String(animeId);
  const all = safeRead(WATCHED_EPS_KEY, {});
  const current = Array.isArray(all[key]) ? all[key] : [];
  const set = new Set(current);
  for (const n of epNumbers) {
    const num = Number(n);
    if (Number.isFinite(num)) set.add(num);
  }
  const next = Array.from(set);
  all[key] = next;
  safeWrite(WATCHED_EPS_KEY, all);
  return next;
}

export function getPlaylists() {
  const list = safeRead(PLAYLISTS_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function createPlaylist(name) {
  const cleanName = String(name || "").trim().slice(0, 40);
  if (!cleanName) return getPlaylists();
  const list = getPlaylists();
  if (list.length >= 20) return list;
  const next = [
    {
      id: `pl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      items: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    ...list,
  ];
  safeWrite(PLAYLISTS_KEY, next);
  return next;
}

export function deletePlaylist(playlistId) {
  const next = getPlaylists().filter((p) => p.id !== playlistId);
  safeWrite(PLAYLISTS_KEY, next);
  return next;
}

export function toggleAnimeInPlaylist(playlistId, anime) {
  const id = Number(anime?.id);
  if (!id) return getPlaylists();
  const list = getPlaylists();
  const next = list.map((p) => {
    if (p.id !== playlistId) return p;
    const items = Array.isArray(p.items) ? p.items : [];
    const exists = items.some((i) => Number(i.id) === id);
    const updatedItems = exists
      ? items.filter((i) => Number(i.id) !== id)
      : [
          {
            id,
            title: anime.title,
            coverImage: anime.coverImage,
            format: anime.format,
            episodes: anime.episodes,
            averageScore: anime.averageScore,
          },
          ...items,
        ].slice(0, 100);
    return { ...p, items: updatedItems, updatedAt: Date.now() };
  });
  safeWrite(PLAYLISTS_KEY, next);
  return next;
}

export function exportBackupData() {
  return {
    app: "Ani3Lix",
    exportedAt: new Date().toISOString(),
    watchlist: getWatchlist(),
    history: getHistory(),
    watchedEps: safeRead(WATCHED_EPS_KEY, {}),
    localProfile: getLocalProfile(),
    preferredProvider: getPreferredProvider(),
    playerPrefs: getPlayerPrefs(),
    playlists: getPlaylists(),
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
    listStatus: ["watching", "planning", "completed", "on_hold"].includes(item.listStatus)
      ? item.listStatus
      : "watching",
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
  if (Number.isFinite(Number(item.durationSeconds))) {
    out.durationSeconds = Math.max(0, Number(item.durationSeconds));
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
  if (data.watchedEps && typeof data.watchedEps === "object" && !Array.isArray(data.watchedEps)) {
    const existingAll = safeRead(WATCHED_EPS_KEY, {});
    const mergedAll = { ...existingAll };
    for (const [k, list] of Object.entries(data.watchedEps)) {
      if (!/^\d+$/.test(k) || !Array.isArray(list)) continue;
      const prev = Array.isArray(mergedAll[k]) ? mergedAll[k] : [];
      const set = new Set([...prev, ...list.map(Number).filter(Number.isFinite)]);
      mergedAll[k] = Array.from(set);
    }
    safeWrite(WATCHED_EPS_KEY, mergedAll);
  }
  if (data.localProfile && typeof data.localProfile === "object") {
    setLocalProfile({
      displayName: String(data.localProfile.displayName || "Otaku Guest").slice(0, 32),
      bio: String(data.localProfile.bio || "Streaming anime on Ani3Lix").slice(0, 80),
    });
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
    if (p.titleLang === "english" || p.titleLang === "romaji") safePrefs.titleLang = p.titleLang;
    if (p.epViewMode === "grid" || p.epViewMode === "list") safePrefs.epViewMode = p.epViewMode;
    if ([5, 10, 15, 30].includes(Number(p.seekSeconds))) safePrefs.seekSeconds = Number(p.seekSeconds);
    if (["sm", "md", "lg"].includes(p.subSize)) safePrefs.subSize = p.subSize;
    if (["#ffffff", "#fde047", "#67e8f9", "#6ee7b7"].includes(p.subColor)) safePrefs.subColor = p.subColor;
    if (["box", "outline"].includes(p.subBg)) safePrefs.subBg = p.subBg;
    if (["normal", "raised"].includes(p.subOffset)) safePrefs.subOffset = p.subOffset;
    if (["contain", "cover", "fill"].includes(p.videoFit)) safePrefs.videoFit = p.videoFit;
    if (typeof p.cinemaGlow === "boolean") safePrefs.cinemaGlow = p.cinemaGlow;
    if (Number.isFinite(Number(p.volume))) safePrefs.volume = Math.min(1, Math.max(0, Number(p.volume)));
    setPlayerPrefs(safePrefs);
  }
  if (Array.isArray(data.playlists)) {
    const cleanPls = data.playlists
      .filter((pl) => pl && typeof pl === "object" && typeof pl.name === "string")
      .slice(0, 20)
      .map((pl) => ({
        id: typeof pl.id === "string" && pl.id ? pl.id.slice(0, 32) : `pl-${Date.now().toString(36)}`,
        name: String(pl.name).trim().slice(0, 40) || "Playlist",
        items: Array.isArray(pl.items) ? pl.items.map(sanitizeImportedAnime).filter(Boolean).slice(0, 100) : [],
        createdAt: Number.isFinite(Number(pl.createdAt)) ? Number(pl.createdAt) : Date.now(),
        updatedAt: Date.now(),
      }));
    if (cleanPls.length > 0) safeWrite(PLAYLISTS_KEY, cleanPls);
  }
}
