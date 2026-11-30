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

export async function pushEpisodeProgressToAniList(mediaId, episodeNumber) {
  const auth = getAniListAuth();
  if (!auth?.token) return false;
  try {
    await alSyncFetch(
      auth.token,
      `mutation ($mediaId: Int, $progress: Int) {
        SaveMediaListEntry(mediaId: $mediaId, progress: $progress, status: CURRENT) {
          id
          progress
        }
      }`,
      { mediaId: Number(mediaId), progress: Math.floor(Number(episodeNumber)) }
    );
    return true;
  } catch {
    return false;
  }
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
