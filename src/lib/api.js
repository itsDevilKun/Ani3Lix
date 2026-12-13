import { getPlayerPrefs } from "./storage";

export const PROVIDER_META = {
  reanime: { label: "Reanime", badge: "Multi-Server" },
  anihq: { label: "AniHQ", badge: "Sub / Dub" },
  anizone: { label: "AniZone", badge: "HLS + Subs" },
  aniwaves: { label: "AniWaves", badge: "HLS / MP4" },
  anikoto: { label: "AniKoto", badge: "Broad" },
  animegg: { label: "AnimeGG", badge: "Fast" },
  animenosub: { label: "AnimeNoSub", badge: "Sub / Dub" },
  kaa: { label: "KickassAnime", badge: "Multi" },
  animedunya: { label: "AnimeDunya", badge: "HLS + Subs" },
  animeonsen: { label: "AnimeOnsen", badge: "Sub + Subs" },
  anipm: { label: "Ani.pm", badge: "Soft / Hard" },
  animeheaven: { label: "AnimeHeaven", badge: "Multi" },
  mmani: { label: "MMani", badge: "HD / Donghua" },
};

export function pickTitle(titleObj) {
  if (!titleObj) return "Untitled Anime";
  const lang = getPlayerPrefs().titleLang;
  if (lang === "romaji") {
    return titleObj.romaji || titleObj.english || titleObj.native || "Untitled Anime";
  }
  return titleObj.english || titleObj.romaji || titleObj.native || "Untitled Anime";
}

export async function checkApiHealth() {
  const res = await fetch("/api/health");
  if (!res.ok) throw new Error("Proxy offline");
  const health = await res.json();
  // Also ping stream engine root
  try {
    const apiRes = await fetch("/api/engine/");
    if (!apiRes.ok) return { ...health, apiOnline: false };
    return { ...health, apiOnline: true, apiName: "Ani3Lix Engine" };
  } catch {
    return { ...health, apiOnline: false };
  }
}

export async function fetchHome() {
  const res = await fetch("/api/anilist/home");
  if (!res.ok) throw new Error(`Failed to load home (${res.status})`);
  return res.json();
}

export async function searchAnime(params = {}) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  }
  const res = await fetch(`/api/anilist/search?${qs.toString()}`);
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  return res.json();
}

export async function fetchAnimeDetail(id) {
  const res = await fetch(`/api/anilist/anime/${id}`);
  if (!res.ok) throw new Error(`Anime not found (${res.status})`);
  return res.json();
}

export async function fetchSchedule() {
  const res = await fetch("/api/anilist/schedule");
  if (!res.ok) throw new Error(`Failed to load schedule (${res.status})`);
  return res.json();
}

export async function fetchAniZip(id) {
  try {
    const res = await fetch(`/api/anizip/${id}`);
    if (!res.ok) return { episodes: {} };
    return await res.json();
  } catch {
    return { episodes: {} };
  }
}

export async function fetchMappings(id) {
  const res = await fetch(`/api/engine/map/${id}`);
  if (!res.ok) return null;
  return res.json();
}

export const FAST_PROVIDERS = ["reanime", "anikoto", "kaa", "animegg", "anihq"];
export const REST_PROVIDERS = [
  "anipm",
  "animeheaven",
  "mmani",
  "anizone",
  "aniwaves",
  "animenosub",
  "animeonsen",
  "animedunya",
];

export async function fetchUpdates() {
  const res = await fetch("/api/updates");
  if (!res.ok) return { latestSha: "", commits: [] };
  return res.json();
}

export async function fetchEpisodes(id, providers = [], includeMap = true) {
  const base =
    providers.length > 0
      ? `/api/engine/episodes/${providers.join("/")}/${id}`
      : `/api/engine/episodes/${id}`;
  const path = includeMap ? base : `${base}?map=false`;
  const res = await fetch(path);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to load episodes (${res.status})`);
  }
  return res.json();
}

const watchRequestCache = new Map();

function buildWatchPath(provider, animeId, audio, episode) {
  if (episode?.id && String(episode.id).startsWith(`${provider}-`)) {
    return `/api/engine/watch/${provider}/${animeId}/${audio}/${episode.id}`;
  }
  const epNum = episode?.number ?? episode;
  return `/api/engine/watch/${provider}/${animeId}/${audio}/${provider}-${epNum}`;
}

export async function fetchWatchSources(provider, animeId, audio, episode) {
  const path = buildWatchPath(provider, animeId, audio, episode);
  if (watchRequestCache.has(path)) {
    return watchRequestCache.get(path);
  }

  const promise = fetch(path)
    .then(async (res) => {
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Watch route failed (${res.status})`);
      }
      return data;
    })
    .catch((err) => {
      watchRequestCache.delete(path);
      throw err;
    });

  if (watchRequestCache.size > 30) {
    const oldest = watchRequestCache.keys().next().value;
    watchRequestCache.delete(oldest);
  }
  watchRequestCache.set(path, promise);
  return promise;
}

export function prefetchWatchSources(provider, animeId, audio, episode) {
  if (!provider || !animeId || !episode) return;
  fetchWatchSources(provider, animeId, audio, episode).catch(() => {});
}

const preloadedStreams = new Set();

/**
 * Prefetches the next episode's watch sources and warms up its primary HLS
 * manifest (and first variant playlist) or MP4 header range at 85% progress.
 */
export async function preloadNextStream(provider, animeId, audio, episode) {
  if (!provider || !animeId || !episode) return;
  const key = `${provider}:${animeId}:${audio}:${episode?.number || episode}`;
  if (preloadedStreams.has(key)) return;
  preloadedStreams.add(key);

  try {
    const payload = await fetchWatchSources(provider, animeId, audio, episode);
    const { playableSources } = normalizeWatchPayload(payload, provider);
    const primary = playableSources.find((s) => s.isM3U8) || playableSources[0];
    if (!primary?.url) return;

    const proxied = buildProxiedUrl(primary.url, primary.headers, primary.playlistKey);
    if (primary.isM3U8) {
      const res = await fetch(proxied);
      if (!res.ok) return;
      const text = await res.text();
      const firstLine = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l && !l.startsWith("#"));
      if (firstLine && firstLine.startsWith("/api/proxy/")) {
        fetch(firstLine).catch(() => {});
      }
    } else {
      fetch(proxied, { headers: { Range: "bytes=0-131071" } }).catch(() => {});
    }
  } catch {
    preloadedStreams.delete(key);
  }
}

export async function fetchSkipTimes(malId, episodeNumber) {
  if (!malId || !episodeNumber) return { intro: null, outro: null };
  try {
    const res = await fetch(`/api/aniskip/${malId}/${episodeNumber}`);
    if (!res.ok) return { intro: null, outro: null };
    return await res.json();
  } catch {
    return { intro: null, outro: null };
  }
}

export function buildProxyStreamUrl(url, headers = {}, playlistKey = "") {
  if (!url) return "";
  if (url.startsWith("/api/")) return url;
  const referer = headers?.Referer || headers?.referer || "";
  const origin = headers?.Origin || headers?.origin || "";
  const params = new URLSearchParams({ url });
  if (referer) params.set("referer", referer);
  if (origin) params.set("origin", origin);

  if (playlistKey) {
    params.set("key", playlistKey);
    return `/api/proxy/flix?${params.toString()}`;
  }
  return `/api/proxy/stream?${params.toString()}`;
}

/**
 * Normalizes the heterogeneous watch payloads returned by the engine's providers
 * into a uniform list of playable HLS/MP4 sources, embed fallbacks, and subtitles.
 */
export function normalizeWatchPayload(payload, provider) {
  const playableSources = [];
  const embeds = [];
  const subtitles = [];

  const topHeaders = {
    ...(payload?.headers || {}),
    ...(payload?.referer ? { Referer: payload.referer } : {}),
    ...(payload?.origin ? { Origin: payload.origin } : {}),
  };
  const topKey = payload?.playlistKey || payload?.playlist_key || payload?.key || "";

  const pushSubtitles = (rawList) => {
    if (!Array.isArray(rawList)) return;
    rawList.forEach((sub, idx) => {
      const url = sub?.url || sub?.file || sub?.src;
      if (!url) return;
      subtitles.push({
        url,
        label: sub.lang || sub.label || sub.language || `Subtitle ${idx + 1}`,
        lang: (sub.lang || sub.label || sub.language || "en").slice(0, 2).toLowerCase(),
        isDefault: Boolean(sub.default) || /eng/i.test(sub.lang || sub.label || sub.language || ""),
        headers: sub.headers || (sub.referer ? { Referer: sub.referer } : null),
      });
    });
  };

  const pushSource = (item, fallbackLabel) => {
    if (!item) return;
    if (typeof item === "string") {
      playableSources.push({
        label: fallbackLabel || "Default",
        url: item,
        isM3U8: /\.m3u8(\?|$)/i.test(item),
        headers: topHeaders,
        playlistKey: topKey,
      });
      return;
    }

    pushSubtitles(item.subtitles || item.tracks);

    const url =
      item.url ||
      item.file ||
      item.src ||
      item.stream_url ||
      item.streamUrl ||
      item.hls ||
      item.dash ||
      null;

    const embedUrl = item.embed || item.embedUrl || item.embed_url || null;
    const headers = {
      ...topHeaders,
      ...(item.headers || {}),
      ...(item.referer ? { Referer: item.referer } : {}),
      ...(item.origin ? { Origin: item.origin } : {}),
    };
    const playlistKey = item.playlistKey || item.playlist_key || item.key || topKey || "";

    if (url && typeof url === "string") {
      if (item.type === "embed") {
        embeds.push({
          label: item.server || item.name || item.quality || fallbackLabel || "Embed Player",
          url,
        });
      } else {
        const isM3U8 =
          Boolean(item.isM3U8) ||
          item.type === "hls" ||
          /\.m3u8(\?|$)/i.test(url) ||
          Boolean(playlistKey);

        playableSources.push({
          label: item.server || item.quality || item.label || item.name || fallbackLabel || "Auto",
          url,
          isM3U8,
          isDash: item.type === "dash" || /\.mpd(\?|$)/i.test(url),
          headers,
          playlistKey,
        });
      }
    }

    if (embedUrl && typeof embedUrl === "string") {
      embeds.push({
        label: `${item.server || item.name || fallbackLabel || "Server"} Embed`,
        url: embedUrl,
      });
    }
  };

  if (Array.isArray(payload?.sources)) {
    payload.sources.forEach((s, i) => pushSource(s, `Source ${i + 1}`));
  }
  if (Array.isArray(payload?.streams)) {
    payload.streams.forEach((s, i) => pushSource(s, `Stream ${i + 1}`));
  }
  if (Array.isArray(payload?.servers)) {
    payload.servers.forEach((s, i) => pushSource(s, `Server ${i + 1}`));
  }
  if (payload?.source) pushSource(payload.source, "Primary");
  if (payload?.url || payload?.hls || payload?.file) pushSource(payload, "Primary");
  if (payload?.embed || payload?.embedUrl || payload?.embed_url) {
    embeds.push({
      label: `${PROVIDER_META[provider]?.label || provider} Embed`,
      url: payload.embed || payload.embedUrl || payload.embed_url,
    });
  }

  pushSubtitles(payload?.subtitles || payload?.tracks);

  // Deduplicate by URL
  const seenUrls = new Set();
  const dedupedSources = playableSources.filter((s) => {
    if (seenUrls.has(s.url)) return false;
    seenUrls.add(s.url);
    return true;
  });

  const seenEmbeds = new Set();
  const dedupedEmbeds = embeds.filter((e) => {
    if (seenEmbeds.has(e.url)) return false;
    seenEmbeds.add(e.url);
    return true;
  });

  return {
    playableSources: dedupedSources,
    embeds: dedupedEmbeds,
    subtitles,
    intro: payload?.intro || null,
    outro: payload?.outro || null,
  };
}
