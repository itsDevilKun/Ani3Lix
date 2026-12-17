import { getAllWatchedEpisodesMap, getHistory, getWatchlist } from "./storage";

const AL_AUTH_KEY = "ani3lix_anilist_auth_v1";

export function getAniListAuth() {
  try {
    const raw = localStorage.getItem(AL_AUTH_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveAniListAuth(auth) {
  try {
    if (!auth) localStorage.removeItem(AL_AUTH_KEY);
    else localStorage.setItem(AL_AUTH_KEY, JSON.stringify(auth));
  } catch {
    // ignore storage errors
  }
}

async function alSyncFetch(token, query, variables = {}) {
  const res = await fetch("/api/anilist/sync", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors?.length) {
    throw new Error(json.errors?.[0]?.message || `AniList sync error (${res.status})`);
  }
  return json.data;
}

export async function fetchAniListViewer(token) {
  const data = await alSyncFetch(
    token,
    `query { Viewer { id name avatar { medium } } }`
  );
  return data?.Viewer || null;
}

export async function fetchAniListWatchlist(token, userId) {
  const data = await alSyncFetch(
    token,
    `query ($userId: Int) {
      MediaListCollection(userId: $userId, type: ANIME, status_in: [CURRENT, PLANNING]) {
        lists {
          status
          entries {
            progress
            media {
              id
              title { romaji english native }
              coverImage { large extraLarge }
              format
              episodes
              averageScore
              status
            }
          }
        }
      }
    }`,
    { userId: Number(userId) }
  );
  const items = [];
  for (const list of data?.MediaListCollection?.lists || []) {
    for (const entry of list.entries || []) {
      if (entry?.media) items.push({ ...entry.media, _alProgress: entry.progress });
    }
  }
  return items;
}

export async function pushEpisodeProgressToAniList(mediaId, episodeNumber, status = "CURRENT") {
  const auth = getAniListAuth();
  if (!auth?.token) return false;
  try {
    await alSyncFetch(
      auth.token,
      `mutation ($mediaId: Int, $progress: Int, $status: MediaListStatus) {
        SaveMediaListEntry(mediaId: $mediaId, progress: $progress, status: $status) {
          id
          progress
          status
        }
      }`,
      { mediaId: Number(mediaId), progress: Math.floor(Number(episodeNumber)), status }
    );
    return true;
  } catch {
    return false;
  }
}

export async function pushAllWatchedToAniList(onProgress) {
  const auth = getAniListAuth();
  if (!auth?.token) throw new Error("Connect your AniList account first.");

  const watchedMap = getAllWatchedEpisodesMap();
  const history = getHistory();
  const watchlist = getWatchlist();
  const metaById = new Map();

  for (const item of [...watchlist, ...history]) {
    const id = Number(item?.id);
    if (!Number.isFinite(id) || id <= 0) continue;
    const prev = metaById.get(id) || {};
    metaById.set(id, {
      episodes: Number(item?.episodes) || prev.episodes || 0,
      title:
        item?.title?.english ||
        item?.title?.romaji ||
        item?.title?.native ||
        prev.title ||
        `Anime #${id}`,
    });
  }

  const entries = new Map();
  for (const [rawId, eps] of Object.entries(watchedMap)) {
    const id = Number(rawId);
    if (!Number.isFinite(id) || id <= 0 || !Array.isArray(eps) || eps.length === 0) continue;
    const nums = eps.map(Number).filter((n) => Number.isFinite(n) && n > 0);
    if (nums.length === 0) continue;
    entries.set(id, Math.floor(Math.max(...nums)));
  }

  for (const item of history) {
    const id = Number(item?.id);
    const ep = Math.floor(Number(item?.episodeNumber || 0));
    if (!Number.isFinite(id) || id <= 0 || !Number.isFinite(ep) || ep <= 0) continue;
    entries.set(id, Math.max(entries.get(id) || 0, ep));
  }

  const list = Array.from(entries.entries());
  if (list.length === 0) {
    return { synced: 0, failed: 0, total: 0 };
  }

  let synced = 0;
  let failed = 0;
  for (let i = 0; i < list.length; i++) {
    const [mediaId, progress] = list[i];
    const meta = metaById.get(mediaId);
    const totalEps = meta?.episodes || 0;
    const status = totalEps > 0 && progress >= totalEps ? "COMPLETED" : "CURRENT";
    onProgress?.({ done: i, total: list.length, title: meta?.title || `Anime #${mediaId}` });

    const ok = await pushEpisodeProgressToAniList(mediaId, progress, status);
    if (ok) synced++;
    else failed++;

    if (i < list.length - 1) {
      await new Promise((r) => setTimeout(r, 350));
    }
  }
  onProgress?.({ done: list.length, total: list.length, title: "" });
  return { synced, failed, total: list.length };
}

export async function consumeOAuthHashIfPresent() {
  if (!window.location.hash || !window.location.hash.includes("access_token=")) {
    return null;
  }
  const params = new URLSearchParams(window.location.hash.slice(1));
  const token = params.get("access_token");
  if (!token) return null;

  window.history.replaceState({}, "", window.location.pathname + window.location.search);
  const viewer = await fetchAniListViewer(token);
  if (!viewer) return null;
  const auth = { token, viewer, connectedAt: Date.now() };
  saveAniListAuth(auth);
  return auth;
}
