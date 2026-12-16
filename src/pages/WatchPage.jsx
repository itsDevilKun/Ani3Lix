import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  Check,
  Loader2,
  Server,
  Star,
  AlertCircle,
  RefreshCw,
  ExternalLink,
  Layers,
  Film,
  X,
  Clock,
  LayoutGrid,
  List,
  Users,
  Share2,
  CheckCheck,
  Lightbulb,
  ListPlus,
  Plus,
} from "lucide-react";
import {
  PROVIDER_META,
  FAST_PROVIDERS,
  REST_PROVIDERS,
  fetchAnimeDetail,
  fetchAniZip,
  fetchEpisodes,
  fetchWatchSources,
  prefetchWatchSources,
  preloadNextStream,
  fetchSkipTimes,
  normalizeWatchPayload,
  pickTitle,
} from "../lib/api";
import {
  WATCHLIST_STATUSES,
  getHistory,
  getPlayerPrefs,
  getPreferredProvider,
  getWatchedEpisodes,
  getWatchlistStatus,
  isInWatchlist,
  markEpisodeWatched,
  markEpisodesUpTo,
  saveWatchProgress,
  setPlayerPrefs,
  setPreferredProvider,
  setWatchlistStatus,
  toggleEpisodeWatched,
  toggleWatchlist,
  getLocalProfile,
  getPlaylists,
  createPlaylist,
  toggleAnimeInPlaylist,
} from "../lib/storage";
import { getCloudAuth } from "../lib/cloudSync";
import { useSiteConfig } from "../lib/config";
import { updatePageSeo } from "../lib/seo";
import { getAniListAuth, pushEpisodeProgressToAniList } from "../lib/anilistSync";
import { getTelegramUser } from "../lib/telegram";
import VideoPlayer from "../components/VideoPlayer";
import AnimeCard from "../components/AnimeCard";
import AdSlot from "../components/AdSlot";
import CommentsSection from "../components/CommentsSection";
import ReviewsSection from "../components/ReviewsSection";

const EPISODES_PER_PAGE = 50;

function formatAiringCountdown(airingAt) {
  const diff = Number(airingAt) - Math.floor(Date.now() / 1000);
  if (!Number.isFinite(diff) || diff <= 0) return "Airing soon";
  const d = Math.floor(diff / 86400);
  const h = Math.floor((diff % 86400) / 3600);
  const m = Math.floor((diff % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function stripHtml(text = "") {
  return text.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

function textOf(val, fallback = "") {
  if (val == null) return fallback;
  if (typeof val === "string" || typeof val === "number") return String(val);
  if (typeof val === "object") {
    const picked = val.en || val.english || val.romaji || val["x-jat"] || val.ja || val.native;
    return typeof picked === "string" || typeof picked === "number" ? String(picked) : fallback;
  }
  return fallback;
}

function extractProvidersMap(epResponse) {
  const result = {};
  if (!epResponse || typeof epResponse !== "object") return result;

  for (const key of Object.keys(PROVIDER_META)) {
    const entry = epResponse[key];
    if (!entry || entry.error) continue;
    const episodes = entry.episodes || entry.data?.episodes;
    if (!episodes || typeof episodes !== "object") continue;
    const sub = Array.isArray(episodes.sub) ? episodes.sub : [];
    const dub = Array.isArray(episodes.dub) ? episodes.dub : [];
    if (sub.length > 0 || dub.length > 0) {
      result[key] = { sub, dub };
    }
  }
  return result;
}

export default function WatchPage({ animeId, queryParams, navigate, onMinimize, onCloseMiniPlayer }) {
  const siteConfig = useSiteConfig();
  const [anime, setAnime] = useState(null);
  const [mappings, setMappings] = useState(null);
  const [providersMap, setProvidersMap] = useState({});
  const [epLoading, setEpLoading] = useState(true);
  const [restLoading, setRestLoading] = useState(true);
  const [epError, setEpError] = useState(null);

  const initialPlayerPrefs = useMemo(() => getPlayerPrefs(), []);
  const [selectedProvider, setSelectedProvider] = useState(queryParams.get("provider") || "");
  const selectedProviderRef = useRef(selectedProvider);
  selectedProviderRef.current = selectedProvider;
  const [audio, setAudio] = useState(() => {
    const qAudio = queryParams.get("audio");
    if (qAudio === "dub" || qAudio === "sub") return qAudio;
    return initialPlayerPrefs.defaultAudio === "dub" ? "dub" : "sub";
  });
  const [selectedEp, setSelectedEp] = useState(null);

  const [watchData, setWatchData] = useState(null);
  const [watchLoading, setWatchLoading] = useState(false);
  const [watchError, setWatchError] = useState(null);
  const [sourceIdx, setSourceIdx] = useState(0);
  const [useEmbedIdx, setUseEmbedIdx] = useState(-1);

  const [autoNext, setAutoNext] = useState(() => initialPlayerPrefs.autoNext !== false);
  const [theaterMode, setTheaterMode] = useState(false);
  const [lightsOff, setLightsOff] = useState(false);
  const [epViewMode, setEpViewMode] = useState(() =>
    initialPlayerPrefs.epViewMode === "list" ? "list" : "grid"
  );
  const [epMeta, setEpMeta] = useState({});
  const [watchedEps, setWatchedEps] = useState(() => getWatchedEpisodes(animeId));
  const [epFilter, setEpFilter] = useState("");
  const [hideFillers, setHideFillers] = useState(false);
  const [epPage, setEpPage] = useState(0);
  const [bookmarked, setBookmarked] = useState(() => isInWatchlist(animeId));
  const [listStatus, setListStatus] = useState(() => getWatchlistStatus(animeId) || "watching");
  const [playlists, setPlaylists] = useState(() => getPlaylists());
  const [showPlaylistMenu, setShowPlaylistMenu] = useState(false);
  const [newPlName, setNewPlName] = useState("");
  const [aniSkip, setAniSkip] = useState({ intro: null, outro: null });
  const preloadedNextRef = useRef("");

  useEffect(() => {
    onCloseMiniPlayer?.();
  }, [animeId]);

  useEffect(() => {
    if (!anime) return;
    const titleStr = pickTitle(anime.title);
    const epPart = selectedEp?.number ? ` Episode ${selectedEp.number}` : "";
    const desc = stripHtml(anime.description || "").slice(0, 155) || `Watch ${titleStr}${epPart} in HD Sub & Dub on Ani3Lix.`;
    const img = anime.bannerImage || anime.coverImage?.extraLarge || anime.coverImage?.large;
    updatePageSeo({
      title: `Watch ${titleStr}${epPart} — Ani3Lix`,
      description: desc,
      path: `/watch/${animeId}`,
      image: img,
      jsonLd: {
        "@context": "https://schema.org",
        "@type": anime.format === "MOVIE" ? "Movie" : "TVSeries",
        name: titleStr,
        description: desc,
        image: img,
        genre: Array.isArray(anime.genres) ? anime.genres : undefined,
        numberOfEpisodes: anime.episodes || undefined,
      },
    });
  }, [anime, selectedEp?.number, animeId]);
  const [showTrailer, setShowTrailer] = useState(false);
  const [shareMsg, setShareMsg] = useState("");
  const [reactions, setReactions] = useState({ fire: 0, love: 0, feels: 0, peak: 0 });
  const [reactedSet, setReactedSet] = useState({});
  const [pollCounts, setPollCounts] = useState({ masterpiece: 0, great: 0, good: 0, mid: 0 });
  const [pollChoice, setPollChoice] = useState("");

  const lastSavedRef = useRef(0);
  const latestSecRef = useRef(0);
  const pulseSentRef = useRef({ key: "", at: 0 });
  const syncedEpRef = useRef(null);
  const urlTimestamp = useMemo(() => {
    const t = Number(queryParams.get("t"));
    return Number.isFinite(t) && t > 0 ? Math.floor(t) : 0;
  }, [queryParams]);

  const savedHistory = useMemo(
    () => getHistory().find((h) => Number(h.id) === Number(animeId)),
    [animeId]
  );

  useEffect(() => {
    let cancelled = false;
    setAnime(null);
    setProvidersMap({});
    setSelectedEp(null);
    setWatchData(null);
    setWatchError(null);
    setEpLoading(true);
    setRestLoading(true);
    setEpError(null);
    setBookmarked(isInWatchlist(animeId));
    setListStatus(getWatchlistStatus(animeId) || "watching");
    setWatchedEps(getWatchedEpisodes(animeId));
    setEpMeta({});

    fetchAnimeDetail(animeId)
      .then((detail) => {
        if (!cancelled) setAnime(detail);
      })
      .catch(() => {});

    fetchAniZip(animeId).then((res) => {
      if (!cancelled) setEpMeta(res?.episodes || {});
    });

    const reqProvider = queryParams.get("provider");
    const savedProvider = getPreferredProvider();
    const priorityProviders = [reqProvider, savedProvider].filter(
      (p) => p && PROVIDER_META[p] && !FAST_PROVIDERS.includes(p)
    );
    const fastBatch = [...new Set([...priorityProviders, ...FAST_PROVIDERS])];
    const restBatch = REST_PROVIDERS.filter((p) => !fastBatch.includes(p));

    const applySelectionIfNeeded = (map) => {
      const availableKeys = Object.keys(map);
      if (availableKeys.length === 0) return;

      const cur = selectedProviderRef.current;
      if (cur && map[cur]) return;
      const savedProvider = getPreferredProvider();
      const initialProvider =
        reqProvider && map[reqProvider]
          ? reqProvider
          : savedProvider && map[savedProvider]
          ? savedProvider
          : availableKeys[0];
      const pData = map[initialProvider];
      const reqAudio = queryParams.get("audio") === "dub" ? "dub" : "sub";
      const initialAudio =
        pData[reqAudio]?.length > 0
          ? reqAudio
          : pData.sub?.length > 0
          ? "sub"
          : "dub";
      setAudio(initialAudio);

      const list = pData[initialAudio] || [];
      const reqEpNum = Number(queryParams.get("ep")) || savedHistory?.episodeNumber || 1;
      const match =
        list.find((e) => Number(e.number) === reqEpNum) || list[0] || null;
      selectedProviderRef.current = initialProvider;
      setSelectedProvider(initialProvider);
      setSelectedEp(match);
    };

    // Stage 1: Fast providers first so playback begins immediately
    fetchEpisodes(animeId, fastBatch, true)
      .then((res) => {
        if (cancelled) return;
        setMappings(res.mappings || null);
        const fastMap = extractProvidersMap(res);
        setProvidersMap(fastMap);
        applySelectionIfNeeded(fastMap);
      })
      .catch((err) => {
        if (!cancelled) setEpError(err.message);
      })
      .finally(() => {
        if (!cancelled) setEpLoading(false);
      });

    // Stage 2: Load remaining providers in background without blocking playback
    if (restBatch.length > 0) {
      fetchEpisodes(animeId, restBatch, false)
        .then((res) => {
          if (cancelled) return;
          const restMap = extractProvidersMap(res);
          if (Object.keys(restMap).length > 0) {
            setProvidersMap((prev) => ({ ...prev, ...restMap }));
            applySelectionIfNeeded(restMap);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setRestLoading(false);
        });
    } else {
      setRestLoading(false);
    }

    return () => {
      cancelled = true;
    };
  }, [animeId]);

  const currentEpisodes = useMemo(() => {
    const pData = providersMap[selectedProvider];
    if (!pData) return [];
    const list = pData[audio] || [];
    return [...list].sort((a, b) => Number(a.number) - Number(b.number));
  }, [providersMap, selectedProvider, audio]);

  useEffect(() => {
    const reqEp = Number(queryParams.get("ep"));
    if (!reqEp || !currentEpisodes.length) return;
    if (Number(selectedEp?.number) === reqEp) return;
    const match = currentEpisodes.find((e) => Number(e.number) === reqEp);
    if (match) setSelectedEp(match);
  }, [queryParams.get("ep"), currentEpisodes]);

  useEffect(() => {
    if (!currentEpisodes.length) return;
    if (selectedEp) {
      const sameNum = currentEpisodes.find(
        (e) => Number(e.number) === Number(selectedEp.number)
      );
      if (sameNum && sameNum.id === selectedEp.id) return;
      if (sameNum) {
        setSelectedEp(sameNum);
        return;
      }
    }
    setSelectedEp(currentEpisodes[0]);
  }, [selectedProvider, audio, currentEpisodes]);

  useEffect(() => {
    if (!selectedProvider || !selectedEp) return;
    let cancelled = false;
    setWatchLoading(true);
    setWatchError(null);
    setWatchData(null);
    setSourceIdx(0);
    setUseEmbedIdx(-1);

    fetchWatchSources(selectedProvider, animeId, audio, selectedEp)
      .then((raw) => {
        if (cancelled) return;
        const normalized = normalizeWatchPayload(raw, selectedProvider);
        if (
          normalized.playableSources.length === 0 &&
          normalized.embeds.length === 0
        ) {
          setWatchError("No playable streams returned by this provider for this episode.");
        } else {
          if (normalized.playableSources.length === 0 && normalized.embeds.length > 0) {
            setUseEmbedIdx(0);
          }
          setPreferredProvider(selectedProvider);
          setWatchData(normalized);
        }
      })
      .catch((err) => {
        if (!cancelled) setWatchError(err.message);
      })
      .finally(() => {
        if (!cancelled) setWatchLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [animeId, selectedProvider, audio, selectedEp?.id, selectedEp?.number]);

  function handleSourceError() {
    if (!watchData) return false;
    if (useEmbedIdx === -1 && sourceIdx + 1 < watchData.playableSources.length) {
      setSourceIdx((i) => i + 1);
      return true;
    }
    if (useEmbedIdx === -1 && watchData.embeds.length > 0) {
      setUseEmbedIdx(0);
      return true;
    }
    return false;
  }

  const epIndex = currentEpisodes.findIndex(
    (e) => Number(e.number) === Number(selectedEp?.number)
  );
  const hasPrev = epIndex > 0;
  const hasNext = epIndex >= 0 && epIndex < currentEpisodes.length - 1;

  // Desktop WatchPage hotkeys: N (Next), P (Prev), T (Theater), L (Lights Off)
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === "n" && hasNext) {
        e.preventDefault();
        setSelectedEp(currentEpisodes[epIndex + 1]);
      } else if (key === "p" && hasPrev) {
        e.preventDefault();
        setSelectedEp(currentEpisodes[epIndex - 1]);
      } else if (key === "t") {
        e.preventDefault();
        setTheaterMode((v) => !v);
      } else if (key === "l") {
        e.preventDefault();
        setLightsOff((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hasNext, hasPrev, epIndex, currentEpisodes]);

  // Fetch AniSkip intro/outro timestamps when MAL ID & episode are available
  const malId = anime?.idMal || mappings?.mal || null;
  useEffect(() => {
    if (!malId || !selectedEp?.number) {
      setAniSkip({ intro: null, outro: null });
      return;
    }
    let cancelled = false;
    fetchSkipTimes(malId, selectedEp.number).then((res) => {
      if (!cancelled) setAniSkip(res);
    });
    return () => {
      cancelled = true;
    };
  }, [malId, selectedEp?.number]);

  // Pre-fetch next episode sources once current episode finishes loading
  useEffect(() => {
    if (!watchLoading && watchData && hasNext && selectedProvider) {
      const nextEp = currentEpisodes[epIndex + 1];
      prefetchWatchSources(selectedProvider, animeId, audio, nextEp);
    }
  }, [watchLoading, watchData, hasNext, epIndex, selectedProvider, animeId, audio]);

  // Fetch live episode reactions when cloudEnabled
  useEffect(() => {
    const epNum = selectedEp?.number;
    if (!epNum || !siteConfig.cloudEnabled) {
      setReactions({ fire: 0, love: 0, feels: 0, peak: 0 });
      setReactedSet({});
      return;
    }
    try {
      const saved = JSON.parse(localStorage.getItem(`ani3lix_react_${animeId}_${epNum}`) || "{}");
      setReactedSet(saved && typeof saved === "object" ? saved : {});
    } catch {
      setReactedSet({});
    }
    try {
      setPollChoice(localStorage.getItem(`ani3lix_poll_${animeId}_${epNum}`) || "");
    } catch {
      setPollChoice("");
    }
    let cancelled = false;
    fetch(`/api/reactions/${animeId}/${epNum}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.counts) setReactions(d.counts);
      })
      .catch(() => {});
    fetch(`/api/poll/${animeId}/${epNum}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.counts) setPollCounts(d.counts);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [animeId, selectedEp?.number, siteConfig.cloudEnabled]);

  const hasFillers = useMemo(() => currentEpisodes.some((e) => Boolean(e.filler)), [currentEpisodes]);

  const filteredEpisodes = useMemo(() => {
    let list = hideFillers ? currentEpisodes.filter((e) => !e.filler) : currentEpisodes;
    if (!epFilter.trim()) return list;
    const q = epFilter.trim().toLowerCase();
    return list.filter(
      (e) =>
        String(e.number).includes(q) ||
        textOf(e.title).toLowerCase().includes(q)
    );
  }, [currentEpisodes, epFilter, hideFillers]);

  const totalPages = Math.max(1, Math.ceil(filteredEpisodes.length / EPISODES_PER_PAGE));
  const pagedEpisodes = filteredEpisodes.slice(
    epPage * EPISODES_PER_PAGE,
    (epPage + 1) * EPISODES_PER_PAGE
  );

  function handleProgress(time, duration) {
    if (Number.isFinite(time)) latestSecRef.current = Math.floor(time);
    if (!anime || !selectedEp) return;
    const now = Date.now();
    if (now - lastSavedRef.current < 4000) return;
    lastSavedRef.current = now;

    saveWatchProgress({
      id: anime.id,
      title: anime.title,
      coverImage: anime.coverImage,
      format: anime.format,
      episodes: anime.episodes,
      averageScore: anime.averageScore,
      status: anime.status,
      episodeNumber: selectedEp.number,
      provider: selectedProvider,
      audio,
      progressSeconds: Math.floor(time),
      durationSeconds: Number.isFinite(duration) ? Math.floor(duration) : 0,
    });

    if (
      hasNext &&
      selectedProvider &&
      Number.isFinite(duration) &&
      duration > 60 &&
      time / duration >= 0.85
    ) {
      const nextEp = currentEpisodes[epIndex + 1];
      const preloadKey = `${anime.id}:${selectedEp.number}->${nextEp?.number}`;
      if (nextEp && preloadedNextRef.current !== preloadKey) {
        preloadedNextRef.current = preloadKey;
        preloadNextStream(selectedProvider, animeId, audio, nextEp);
      }
    }

    const epKey = `${anime.id}:${selectedEp.number}`;
    if (
      siteConfig.cloudEnabled &&
      time >= 3 &&
      (pulseSentRef.current.key !== epKey || now - pulseSentRef.current.at > 180_000)
    ) {
      pulseSentRef.current = { key: epKey, at: now };
      const token = getCloudAuth()?.token;
      const localName = getLocalProfile()?.displayName;
      const resolvedAuthor =
        (localName && localName !== "Otaku Guest" ? localName : "") ||
        getAniListAuth()?.viewer?.name ||
        getTelegramUser()?.first_name ||
        "Viewer";
      const pulseHeaders = { "Content-Type": "application/json" };
      if (token) pulseHeaders.Authorization = `Bearer ${token}`;
      fetch("/api/pulse", {
        method: "POST",
        headers: pulseHeaders,
        body: JSON.stringify({
          animeId: anime.id,
          title: pickTitle(anime.title),
          coverImage: anime.coverImage?.large || "",
          episodeNumber: selectedEp.number,
          author: resolvedAuthor,
        }),
      }).catch(() => {});
    }

    if (time >= 20 && syncedEpRef.current !== epKey) {
      syncedEpRef.current = epKey;
      setWatchedEps(markEpisodeWatched(anime.id, selectedEp.number));
      pushEpisodeProgressToAniList(anime.id, selectedEp.number);
      if (siteConfig.cloudEnabled) {
        fetch(`/api/view/${anime.id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: anime.id,
            title: anime.title,
            coverImage: anime.coverImage,
            format: anime.format,
            episodes: anime.episodes,
            averageScore: anime.averageScore,
          }),
        }).catch(() => {});
      }
    }
  }

  const activeSource =
    useEmbedIdx >= 0 ? null : watchData?.playableSources?.[sourceIdx] || null;
  const activeEmbed =
    useEmbedIdx >= 0 ? watchData?.embeds?.[useEmbedIdx] || null : null;

  const providerKeys = Object.keys(providersMap);

  function handleRetryNextServer() {
    if (handleSourceError()) return;
    if (providerKeys.length > 1) {
      const idx = providerKeys.indexOf(selectedProvider);
      const nextProvider = providerKeys[(idx + 1) % providerKeys.length];
      if (nextProvider && nextProvider !== selectedProvider) {
        setSelectedProvider(nextProvider);
        setPreferredProvider(nextProvider);
      }
    }
  }

  async function handleReact(type) {
    const epNum = selectedEp?.number;
    if (!epNum || !siteConfig.cloudEnabled || reactedSet[type]) return;
    const nextReacted = { ...reactedSet, [type]: true };
    setReactedSet(nextReacted);
    setReactions((prev) => ({ ...prev, [type]: (prev[type] || 0) + 1 }));
    try {
      localStorage.setItem(`ani3lix_react_${animeId}_${epNum}`, JSON.stringify(nextReacted));
      const res = await fetch(`/api/reactions/${animeId}/${epNum}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.counts) setReactions(data.counts);
    } catch {}
  }

  async function handleVotePoll(choice) {
    const epNum = selectedEp?.number;
    if (!epNum || !siteConfig.cloudEnabled || pollChoice) return;
    setPollChoice(choice);
    setPollCounts((prev) => ({ ...prev, [choice]: (prev[choice] || 0) + 1 }));
    try {
      localStorage.setItem(`ani3lix_poll_${animeId}_${epNum}`, choice);
      const res = await fetch(`/api/poll/${animeId}/${epNum}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ choice }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.counts) setPollCounts(data.counts);
    } catch {}
  }

  async function handleShareEpisode() {
    const titleText = anime ? pickTitle(anime.title) : `Anime #${animeId}`;
    const epNum = selectedEp?.number || 1;
    const tQuery = latestSecRef.current > 10 ? `&t=${latestSecRef.current}` : "";
    const url = `${window.location.origin}/watch/${animeId}?ep=${epNum}&audio=${audio}${tQuery}`;
    const shareTitle = `${titleText} — Episode ${epNum} on Ani3Lix`;
    try {
      if (navigator.share) {
        await navigator.share({ title: shareTitle, text: shareTitle, url });
        return;
      }
    } catch {
      // User cancelled or share unsupported; fall back to clipboard
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareMsg("Copied!");
      setTimeout(() => setShareMsg(""), 2500);
    } catch {}
  }

  return (
    <div className="space-y-5 sm:space-y-8">
      {lightsOff && (
        <div
          onClick={() => setLightsOff(false)}
          className="fixed inset-0 z-30 bg-black/85 backdrop-blur-sm transition-opacity"
          aria-label="Turn lights back on"
        />
      )}
      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-12">
        {/* Player & Controls */}
        <div
          className={`space-y-3 sm:space-y-4 ${
            lightsOff ? "relative z-40" : ""
          } ${theaterMode ? "lg:col-span-12" : "lg:col-span-8"}`}
        >
          <VideoPlayer
            source={activeSource}
            embed={activeEmbed}
            preferredAudio={audio}
            subtitles={watchData?.subtitles || []}
            intro={watchData?.intro || aniSkip.intro}
            outro={watchData?.outro || aniSkip.outro}
            hasPrev={hasPrev}
            hasNext={hasNext}
            nextEpisodeNumber={hasNext ? currentEpisodes[epIndex + 1]?.number : null}
            onPrev={() => hasPrev && setSelectedEp(currentEpisodes[epIndex - 1])}
            onNext={() => hasNext && setSelectedEp(currentEpisodes[epIndex + 1])}
            autoNext={autoNext}
            onToggleAutoNext={(val) => {
              setAutoNext(val);
              setPlayerPrefs({ autoNext: val });
            }}
            theaterMode={theaterMode}
            onToggleTheater={() => setTheaterMode((v) => !v)}
            initialTime={
              urlTimestamp > 0
                ? urlTimestamp
                : savedHistory && Number(savedHistory.episodeNumber) === Number(selectedEp?.number)
                ? savedHistory.progressSeconds || 0
                : 0
            }
            onProgress={handleProgress}
            onSourceError={handleSourceError}
            onRetryNext={handleRetryNextServer}
            onMinimize={
              onMinimize && activeSource && selectedEp
                ? (curTime) => {
                    onMinimize({
                      animeId,
                      animeTitle: anime ? pickTitle(anime.title) : `Anime #${animeId}`,
                      episodeNumber: selectedEp.number,
                      source: activeSource,
                      currentTime: curTime || 0,
                    });
                    navigate("/");
                  }
                : null
            }
            loading={watchLoading || ((epLoading || restLoading) && !selectedEp)}
            error={watchError}
          />

          {/* Live Episode Reactions & Poll */}
          {siteConfig.cloudEnabled && selectedEp && (
            <div className="rounded-2xl glass-panel px-4 py-2.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-400">
                  Episode {selectedEp.number} Vibes
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { id: "fire", emoji: "🔥", label: "Fire" },
                    { id: "love", emoji: "❤️", label: "Love" },
                    { id: "feels", emoji: "😭", label: "Feels" },
                    { id: "peak", emoji: "🤯", label: "Peak" },
                  ].map((r) => {
                    const active = Boolean(reactedSet[r.id]);
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => handleReact(r.id)}
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition ${
                          active
                            ? "glass-pill-active text-white"
                            : "glass-pill text-zinc-200 hover:text-white active:scale-95"
                        }`}
                      >
                        <span>{r.emoji}</span>
                        <span className="hidden sm:inline">{r.label}</span>
                        <span className="text-[11px] opacity-80">{reactions[r.id] || 0}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {(() => {
                const totalVotes = Object.values(pollCounts).reduce((a, b) => a + (Number(b) || 0), 0);
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2">
                    <span className="text-[11px] font-semibold text-zinc-400">
                      Rate Ep {selectedEp.number}{totalVotes > 0 ? ` (${totalVotes})` : ""}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[
                        { id: "masterpiece", label: "🤩 Masterpiece" },
                        { id: "great", label: "🔥 Great" },
                        { id: "good", label: "👍 Good" },
                        { id: "mid", label: "😐 Mid" },
                      ].map((opt) => {
                        const count = Number(pollCounts[opt.id]) || 0;
                        const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                        const picked = pollChoice === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={Boolean(pollChoice)}
                            onClick={() => handleVotePoll(opt.id)}
                            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                              picked
                                ? "glass-pill-active text-white"
                                : "glass-pill text-zinc-300 hover:text-white disabled:opacity-75"
                            }`}
                          >
                            {opt.label}{pollChoice ? ` ${pct}%` : ""}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Compact Title, Audio, Provider & Server Bar */}
          <div className="space-y-3 rounded-2xl glass-panel p-3.5 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <h1 className="truncate text-sm sm:text-lg font-bold text-white">
                  {anime ? pickTitle(anime.title) : `AniList #${animeId}`}
                </h1>
                {selectedEp && (
                  <p className="truncate text-xs font-medium text-violet-400">
                    Episode {selectedEp.number}
                    {textOf(selectedEp.title) ? ` — ${textOf(selectedEp.title)}` : ""}
                    {textOf(epMeta[String(selectedEp.number)]?.airdate)
                      ? ` • ${textOf(epMeta[String(selectedEp.number)].airdate)}`
                      : ""}
                    {epMeta[String(selectedEp.number)]?.length
                      ? ` • ${epMeta[String(selectedEp.number)].length}m`
                      : ""}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setLightsOff((v) => !v)}
                  title={lightsOff ? "Turn lights on" : "Lights off focus mode"}
                  className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition ${
                    lightsOff ? "glass-pill-active text-white" : "glass-pill text-zinc-300 hover:text-white"
                  }`}
                >
                  <Lightbulb className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{lightsOff ? "Lights On" : "Lights Off"}</span>
                </button>
                {providersMap[selectedProvider] && (
                  <div className="flex shrink-0 items-center rounded-xl border border-white/10 bg-obsidian p-0.5">
                    {["sub", "dub"].map((mode) => {
                      const count = providersMap[selectedProvider]?.[mode]?.length || 0;
                      return (
                        <button
                          key={mode}
                          disabled={count === 0}
                          onClick={() => setAudio(mode)}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-bold uppercase transition ${
                            audio === mode
                              ? "bg-violet-600 text-white"
                              : "text-zinc-400 hover:text-white disabled:opacity-30 disabled:pointer-events-none"
                          }`}
                        >
                          {mode} ({count})
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {selectedEp && textOf(epMeta[String(selectedEp.number)]?.overview) && (
              <p className="rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs leading-relaxed text-zinc-300">
                {textOf(epMeta[String(selectedEp.number)].overview)}
              </p>
            )}

            {/* Horizontal scrollable Providers on mobile */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-zinc-400">
                <span className="flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 text-violet-500" />
                  Providers ({providerKeys.length})
                </span>
                {(epLoading || restLoading) && (
                  <span className="flex items-center gap-1">
                    <Loader2 className="h-3 w-3 animate-spin" />{" "}
                    {providerKeys.length === 0 ? "Checking providers..." : "Loading more..."}
                  </span>
                )}
              </div>

              {epError ? (
                <div className="flex items-center justify-between rounded-xl border border-violet-500/30 bg-violet-950/20 p-2.5 text-xs text-violet-300">
                  <span className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    {epError}
                  </span>
                  <button
                    onClick={() => window.location.reload()}
                    className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 font-semibold text-white"
                  >
                    <RefreshCw className="h-3 w-3" /> Retry
                  </button>
                </div>
              ) : !epLoading && !restLoading && providerKeys.length === 0 ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 p-2.5 text-xs text-zinc-400">
                  <span>No providers returned episodes for this title yet.</span>
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 font-semibold text-white hover:bg-white/15"
                  >
                    <RefreshCw className="h-3 w-3" /> Retry
                  </button>
                </div>
              ) : (
                <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap">
                  {providerKeys.map((key) => {
                    const meta = PROVIDER_META[key] || { label: key };
                    const pData = providersMap[key];
                    const totalEps = Math.max(pData.sub.length, pData.dub.length);
                    const active = selectedProvider === key;
                    return (
                      <button
                        key={key}
                        onClick={() => {
                          setSelectedProvider(key);
                          setPreferredProvider(key);
                        }}
                        className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                          active
                            ? "glass-pill-active text-white"
                            : "glass-pill text-zinc-200"
                        }`}
                      >
                        {meta.label}
                        <span className="ml-1 text-[10px] text-zinc-400">({totalEps})</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Horizontal scrollable Servers on mobile */}
            {watchData && (watchData.playableSources.length > 0 || watchData.embeds.length > 0) && (
              <div className="space-y-1.5 border-t border-white/10 pt-2.5">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-400">
                  <Server className="h-3.5 w-3.5 text-violet-500" />
                  Servers
                </span>
                <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap">
                  {watchData.playableSources.map((src, i) => (
                    <button
                      key={`src-${i}`}
                      onClick={() => {
                        setUseEmbedIdx(-1);
                        setSourceIdx(i);
                      }}
                      className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                        useEmbedIdx === -1 && sourceIdx === i
                          ? "border-violet-500 bg-violet-600 text-white"
                          : "border-white/10 bg-obsidian text-zinc-300 hover:bg-white/10"
                      }`}
                    >
                      {src.label} {src.playlistKey ? "(Flix)" : src.isM3U8 ? "(HLS)" : ""}
                    </button>
                  ))}
                  {watchData.embeds.map((emb, i) => (
                    <button
                      key={`emb-${i}`}
                      onClick={() => setUseEmbedIdx(i)}
                      className={`flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                        useEmbedIdx === i
                          ? "border-violet-500 bg-violet-600 text-white"
                          : "border-white/10 bg-obsidian text-zinc-300 hover:bg-white/10"
                      }`}
                    >
                      <ExternalLink className="h-3 w-3" />
                      {emb.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Episode List */}
        <aside
          className={`flex flex-col rounded-2xl glass-panel p-3.5 sm:p-4 ${
            theaterMode ? "lg:col-span-12 lg:max-h-[420px]" : "lg:col-span-4 lg:max-h-[680px]"
          }`}
        >
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <h2 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-zinc-200">
                Episodes ({currentEpisodes.length})
              </h2>
              {selectedEp && Number(selectedEp.number) > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const upTo = currentEpisodes
                      .filter((e) => Number(e.number) <= Number(selectedEp.number))
                      .map((e) => e.number);
                    setWatchedEps(markEpisodesUpTo(animeId, upTo));
                  }}
                  title={`Mark Episodes 1-${selectedEp.number} as watched`}
                  className="inline-flex items-center gap-1 rounded-md glass-pill px-1.5 py-0.5 text-[10px] font-semibold text-zinc-300 hover:text-white"
                >
                  <CheckCheck className="h-3 w-3 text-emerald-400" />
                  1-{selectedEp.number}
                </button>
              )}
              {hasFillers && (
                <button
                  type="button"
                  onClick={() => {
                    setHideFillers((v) => !v);
                    setEpPage(0);
                  }}
                  title="Hide filler episodes"
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold transition ${
                    hideFillers
                      ? "glass-pill-active text-white"
                      : "glass-pill text-amber-300 hover:text-white"
                  }`}
                >
                  {hideFillers ? "Show All" : "Skip Fillers"}
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setEpViewMode((m) => {
                    const next = m === "grid" ? "list" : "grid";
                    setPlayerPrefs({ epViewMode: next });
                    return next;
                  })
                }
                title={epViewMode === "grid" ? "Switch to detailed list" : "Switch to compact grid"}
                className="rounded-lg glass-pill p-1.5 text-zinc-300 hover:text-white"
              >
                {epViewMode === "grid" ? (
                  <List className="h-3.5 w-3.5" />
                ) : (
                  <LayoutGrid className="h-3.5 w-3.5" />
                )}
              </button>
              <input
                type="text"
                value={epFilter}
                onChange={(e) => {
                  setEpFilter(e.target.value);
                  setEpPage(0);
                }}
                placeholder="Jump to ep..."
                className="w-24 sm:w-28 rounded-lg border border-white/10 bg-obsidian px-2.5 py-1 text-xs text-white placeholder-zinc-500 outline-none focus:border-violet-500/60"
              />
            </div>
          </div>

          {anime?.nextAiringEpisode && (
            <div className="mb-2.5 flex items-center justify-between rounded-xl border border-violet-500/25 bg-violet-500/10 px-3 py-1.5 text-[11px]">
              <span className="flex items-center gap-1.5 font-semibold text-violet-200">
                <Clock className="h-3.5 w-3.5 text-violet-400" />
                Ep {anime.nextAiringEpisode.episode} airing
              </span>
              <span className="font-bold text-amber-300">
                in {formatAiringCountdown(anime.nextAiringEpisode.airingAt)}
              </span>
            </div>
          )}

          {totalPages > 1 && (
            <div className="mb-2.5 flex gap-1 overflow-x-auto no-scrollbar sm:flex-wrap">
              {Array.from({ length: totalPages }).map((_, idx) => {
                const start = idx * EPISODES_PER_PAGE + 1;
                const end = Math.min((idx + 1) * EPISODES_PER_PAGE, filteredEpisodes.length);
                return (
                  <button
                    key={idx}
                    onClick={() => setEpPage(idx)}
                    className={`shrink-0 rounded-md px-2 py-1 text-[11px] font-semibold ${
                      epPage === idx
                        ? "bg-violet-600 text-white"
                        : "bg-white/5 text-zinc-400 hover:text-white"
                    }`}
                  >
                    {start}-{end}
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex-1 overflow-y-auto max-h-[280px] lg:max-h-none pr-0.5">
            {epLoading ? (
              <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-6 lg:grid-cols-3">
                {Array.from({ length: 10 }).map((_, i) => (
                  <div key={i} className="h-9 animate-pulse rounded-lg bg-zinc-900" />
                ))}
              </div>
            ) : pagedEpisodes.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-500">No episodes found.</div>
            ) : epViewMode === "list" ? (
              <div className="space-y-1.5">
                {pagedEpisodes.map((ep) => {
                  const active = Number(selectedEp?.number) === Number(ep.number);
                  const watched = watchedEps.includes(Number(ep.number));
                  const meta = epMeta[String(ep.number)];
                  const epTitle = textOf(meta?.title) || textOf(ep.title) || `Episode ${ep.number}`;
                  return (
                    <button
                      key={`${ep.id}-${ep.number}`}
                      onClick={() => setSelectedEp(ep)}
                      className={`flex w-full items-center gap-2.5 rounded-xl p-1.5 text-left transition ${
                        active
                          ? "glass-pill-active text-white"
                          : watched
                          ? "glass-pill opacity-60 text-zinc-300 hover:opacity-100"
                          : "glass-pill text-zinc-200"
                      }`}
                    >
                      {meta?.image ? (
                        <img
                          src={meta.image}
                          alt={epTitle}
                          loading="lazy"
                          className="h-11 w-20 shrink-0 rounded-lg object-cover bg-zinc-900"
                        />
                      ) : (
                        <div className="flex h-11 w-14 shrink-0 items-center justify-center rounded-lg bg-black/40 text-xs font-bold">
                          EP {ep.number}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-xs font-bold">
                            {ep.number}. {epTitle}
                          </p>
                          {ep.filler && (
                            <span className="shrink-0 rounded bg-amber-500/20 border border-amber-400/30 px-1.5 py-0.2 text-[9px] font-bold uppercase text-amber-300">
                              Filler
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setWatchedEps(toggleEpisodeWatched(animeId, ep.number));
                          }}
                          className={`mt-0.5 text-[10px] font-semibold ${
                            watched ? "text-emerald-400" : "text-zinc-500 hover:text-zinc-300"
                          }`}
                        >
                          {watched ? "Watched ✓" : "Mark watched"}
                        </button>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-6 lg:grid-cols-4">
                {pagedEpisodes.map((ep) => {
                  const active = Number(selectedEp?.number) === Number(ep.number);
                  const watched = watchedEps.includes(Number(ep.number));
                  const meta = epMeta[String(ep.number)];
                  return (
                    <button
                      key={`${ep.id}-${ep.number}`}
                      onClick={() => setSelectedEp(ep)}
                      title={`${textOf(meta?.title) || textOf(ep.title) || `Episode ${ep.number}`}${ep.filler ? " (Filler)" : ""}`}
                      className={`relative flex items-center justify-center rounded-xl py-2 text-xs font-bold transition ${
                        active
                          ? "glass-pill-active text-white"
                          : watched
                          ? "glass-pill opacity-55 text-zinc-300 hover:opacity-100"
                          : ep.filler
                          ? "glass-pill border border-amber-400/35 text-amber-200"
                          : "glass-pill text-zinc-200"
                      }`}
                    >
                      {ep.number}
                      {ep.filler && !active && (
                        <span className="absolute left-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-400" />
                      )}
                      {watched && !active && (
                        <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Anime Details */}
      {anime && (
        <section className="rounded-2xl glass-panel p-4 sm:p-7">
          <div className="flex flex-col gap-5 sm:flex-row">
            <div className="flex gap-4 sm:block">
              <img
                src={anime.coverImage?.extraLarge || anime.coverImage?.large}
                alt={pickTitle(anime.title)}
                className="h-36 w-24 sm:h-64 sm:w-44 shrink-0 rounded-xl object-cover shadow-xl ring-1 ring-white/10"
              />
              <div className="sm:hidden flex-1 space-y-2">
                <h2 className="text-lg font-extrabold text-white leading-snug">
                  {pickTitle(anime.title)}
                </h2>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {anime.averageScore && (
                    <span className="flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 font-bold text-amber-300">
                      <Star className="h-3 w-3 fill-amber-300" /> {anime.averageScore}%
                    </span>
                  )}
                  {anime.format && (
                    <span className="rounded bg-white/5 px-2 py-0.5 text-zinc-200">{anime.format}</span>
                  )}
                  {anime.episodes && (
                    <span className="rounded bg-white/5 px-2 py-0.5 text-zinc-200">
                      {anime.episodes} Eps
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => setBookmarked(toggleWatchlist(anime, listStatus))}
                    className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                      bookmarked
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                        : "border-white/15 bg-white/5 text-white"
                    }`}
                  >
                    {bookmarked ? <Check className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
                    {bookmarked ? "In List" : "Add to List"}
                  </button>
                  {bookmarked && (
                    <select
                      value={listStatus}
                      onChange={(e) => {
                        setListStatus(e.target.value);
                        setWatchlistStatus(anime, e.target.value);
                      }}
                      className="rounded-xl border border-white/15 bg-black/60 px-2 py-1 text-[11px] font-semibold text-zinc-200 outline-none"
                    >
                      {WATCHLIST_STATUSES.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={handleShareEpisode}
                    className="flex items-center gap-1.5 rounded-xl glass-pill px-3 py-1.5 text-xs font-bold text-white"
                  >
                    <Share2 className="h-3.5 w-3.5" /> {shareMsg || "Share"}
                  </button>
                  {anime.trailer?.id && anime.trailer?.site === "youtube" && (
                    <button
                      onClick={() => setShowTrailer(true)}
                      className="flex items-center gap-1.5 rounded-xl glass-pill px-3 py-1.5 text-xs font-bold text-white"
                    >
                      <Film className="h-3.5 w-3.5" /> Trailer
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex-1 space-y-3 sm:space-y-4">
              <div className="hidden sm:flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-extrabold text-white">{pickTitle(anime.title)}</h2>
                  {anime.title?.romaji && anime.title.romaji !== pickTitle(anime.title) && (
                    <p className="text-sm text-zinc-400">{anime.title.romaji}</p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleShareEpisode}
                    className="flex items-center gap-1.5 rounded-xl glass-pill px-3.5 py-2 text-xs font-bold text-white transition"
                  >
                    <Share2 className="h-4 w-4" />
                    {shareMsg || "Share"}
                  </button>
                  {anime.trailer?.id && anime.trailer?.site === "youtube" && (
                    <button
                      onClick={() => setShowTrailer(true)}
                      className="flex items-center gap-1.5 rounded-xl glass-pill px-4 py-2 text-xs font-bold text-white transition"
                    >
                      <Film className="h-4 w-4" />
                      Watch Trailer
                    </button>
                  )}
                  <button
                    onClick={() => setBookmarked(toggleWatchlist(anime, listStatus))}
                    className={`flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition ${
                      bookmarked
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                        : "border-white/15 bg-white/5 text-white hover:bg-white/10"
                    }`}
                  >
                    {bookmarked ? <Check className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
                    {bookmarked ? "In My List" : "Add to List"}
                  </button>
                  {bookmarked && (
                    <select
                      value={listStatus}
                      onChange={(e) => {
                        setListStatus(e.target.value);
                        setWatchlistStatus(anime, e.target.value);
                      }}
                      className="rounded-xl border border-white/15 bg-black/60 px-2.5 py-2 text-xs font-semibold text-zinc-200 outline-none"
                    >
                      {WATCHLIST_STATUSES.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  )}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        setPlaylists(getPlaylists());
                        setShowPlaylistMenu((v) => !v);
                      }}
                      title="Save to Playlist"
                      className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10"
                    >
                      <ListPlus className="h-4 w-4 text-violet-300" />
                      <span className="hidden sm:inline">Playlist</span>
                    </button>
                    {showPlaylistMenu && (
                      <div className="absolute right-0 top-full mt-2 w-60 rounded-2xl glass-menu p-3 shadow-2xl z-40 space-y-2.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                          Save to Playlist
                        </p>
                        <div className="max-h-40 overflow-y-auto space-y-1">
                          {playlists.length === 0 ? (
                            <p className="text-xs text-zinc-500">No playlists yet.</p>
                          ) : (
                            playlists.map((pl) => {
                              const added = (pl.items || []).some((i) => Number(i.id) === Number(anime.id));
                              return (
                                <button
                                  key={pl.id}
                                  type="button"
                                  onClick={() => setPlaylists(toggleAnimeInPlaylist(pl.id, anime))}
                                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
                                    added
                                      ? "glass-pill-active text-white"
                                      : "bg-white/5 text-zinc-200 hover:bg-white/10"
                                  }`}
                                >
                                  <span className="truncate">{pl.name}</span>
                                  {added && <Check className="h-3.5 w-3.5 shrink-0" />}
                                </button>
                              );
                            })
                          )}
                        </div>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (!newPlName.trim()) return;
                            const updated = createPlaylist(newPlName);
                            const created = updated[0];
                            if (created) {
                              setPlaylists(toggleAnimeInPlaylist(created.id, anime));
                            } else {
                              setPlaylists(updated);
                            }
                            setNewPlName("");
                          }}
                          className="flex items-center gap-1.5 border-t border-white/10 pt-2"
                        >
                          <input
                            type="text"
                            value={newPlName}
                            onChange={(e) => setNewPlName(e.target.value)}
                            maxLength={40}
                            placeholder="New playlist..."
                            className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/50 px-2.5 py-1 text-xs text-white placeholder-zinc-500 outline-none focus:border-violet-400"
                          />
                          <button
                            type="submit"
                            aria-label="Create playlist"
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg glass-pill-active text-white"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </form>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="hidden sm:flex flex-wrap items-center gap-2 text-xs">
                {anime.averageScore && (
                  <span className="flex items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 py-1 font-bold text-amber-300">
                    <Star className="h-3.5 w-3.5 fill-amber-300" /> {anime.averageScore}%
                  </span>
                )}
                {anime.format && (
                  <span className="rounded-lg bg-white/5 px-2.5 py-1 font-medium text-zinc-200">
                    {anime.format}
                  </span>
                )}
                {anime.status && (
                  <span className="rounded-lg bg-white/5 px-2.5 py-1 font-medium text-zinc-200">
                    {anime.status.replace(/_/g, " ")}
                  </span>
                )}
                {anime.episodes && (
                  <span className="rounded-lg bg-white/5 px-2.5 py-1 font-medium text-zinc-200">
                    {anime.episodes} Episodes
                  </span>
                )}
                {anime.studios?.nodes?.[0] && (
                  <span className="rounded-lg bg-white/5 px-2.5 py-1 font-medium text-zinc-300">
                    Studio: {anime.studios.nodes[0].name}
                  </span>
                )}
              </div>

              <p className="text-xs sm:text-sm leading-relaxed text-zinc-300">
                {stripHtml(anime.description)}
              </p>

              {anime.genres?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {anime.genres.map((g) => (
                    <button
                      key={g}
                      onClick={() => navigate(`/browse?genre=${encodeURIComponent(g)}`)}
                      className="rounded-md border border-white/10 bg-obsidian px-2.5 py-1 text-[11px] sm:text-xs text-zinc-300 hover:border-violet-500/50 hover:text-white"
                    >
                      {g}
                    </button>
                  ))}
                </div>
              )}

              {mappings && (
                <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-zinc-400">
                  <span className="font-semibold text-zinc-500">IDs:</span>
                  <span>AniList {anime.id}</span>
                  {mappings.mal && <span>• MAL {mappings.mal}</span>}
                  {mappings.kitsu && <span>• Kitsu {mappings.kitsu}</span>}
                  {mappings.anidb && <span>• AniDB {mappings.anidb}</span>}
                  {mappings.tmdb && <span>• TMDB {mappings.tmdb}</span>}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {anime && (
        <AdSlot html={siteConfig.bannerTopHtml || siteConfig.nativeHtml} />
      )}

      {anime?.characters?.edges?.length > 0 && (
        <section className="space-y-3">
          <h3 className="flex items-center gap-2 text-base sm:text-lg font-bold text-white">
            <Users className="h-4 w-4 sm:h-5 sm:w-5 text-violet-400" />
            Characters & Voice Actors
          </h3>
          <div className="flex gap-3 overflow-x-auto snap-x no-scrollbar -mx-4 px-4 pb-1 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {anime.characters.edges.map((edge, idx) => {
              const char = edge.node;
              const va = edge.voiceActors?.[0];
              if (!char) return null;
              return (
                <div
                  key={`${char.id}-${idx}`}
                  className="flex w-[250px] shrink-0 snap-start sm:w-auto items-center justify-between gap-2 rounded-2xl glass-panel p-2.5 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={char.image?.medium || char.image?.large}
                      alt={char.name?.full}
                      loading="lazy"
                      className="h-12 w-10 shrink-0 rounded-lg object-cover bg-zinc-900"
                    />
                    <div className="min-w-0">
                      <p className="truncate font-bold text-white">{char.name?.full}</p>
                      <p className="text-[10px] text-zinc-400 capitalize">
                        {edge.role?.toLowerCase()}
                      </p>
                    </div>
                  </div>
                  {va && (
                    <div className="flex items-center gap-2 min-w-0 text-right">
                      <div className="min-w-0 hidden sm:block">
                        <p className="truncate text-[11px] font-medium text-zinc-200">
                          {va.name?.full}
                        </p>
                        <p className="text-[10px] text-zinc-500">JP</p>
                      </div>
                      <img
                        src={va.image?.medium}
                        alt={va.name?.full}
                        loading="lazy"
                        className="h-12 w-10 shrink-0 rounded-lg object-cover bg-zinc-900"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      <ReviewsSection animeId={animeId} cloudEnabled={siteConfig.cloudEnabled} />

      <CommentsSection
        animeId={animeId}
        episodeNumber={selectedEp?.number || 1}
        animeTitle={anime ? pickTitle(anime.title) : ""}
      />

      {anime?.relations?.edges?.filter((e) => e?.node?.type === "ANIME").length > 0 && (
        <section className="space-y-3">
          <h3 className="text-base sm:text-lg font-bold text-white">Seasons & Related</h3>
          <div className="flex gap-3 overflow-x-auto snap-x no-scrollbar -mx-4 px-4 pb-1 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-3 md:grid-cols-5">
            {anime.relations.edges
              .filter((e) => e?.node?.type === "ANIME")
              .slice(0, 10)
              .map((edge) => (
                <div key={`${edge.relationType}-${edge.node.id}`} className="w-[136px] shrink-0 snap-start sm:w-auto">
                  <AnimeCard
                    anime={edge.node}
                    subtitle={edge.relationType?.replace(/_/g, " ")}
                    onClick={() => navigate(`/watch/${edge.node.id}`)}
                  />
                </div>
              ))}
          </div>
        </section>
      )}

      {anime?.recommendations?.nodes?.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-base sm:text-lg font-bold text-white">Recommended Next</h3>
          <div className="flex gap-3 overflow-x-auto snap-x no-scrollbar -mx-4 px-4 pb-1 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-3 md:grid-cols-5">
            {anime.recommendations.nodes
              .map((n) => n.mediaRecommendation)
              .filter(Boolean)
              .slice(0, 10)
              .map((rec) => (
                <div key={rec.id} className="w-[136px] shrink-0 snap-start sm:w-auto">
                  <AnimeCard anime={rec} onClick={() => navigate(`/watch/${rec.id}`)} />
                </div>
              ))}
          </div>
        </section>
      )}
      {showTrailer && anime?.trailer?.id && /^[A-Za-z0-9_-]{6,20}$/.test(anime.trailer.id) && (
        <div
          onClick={() => setShowTrailer(false)}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl overflow-hidden rounded-3xl glass-menu"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <span className="text-sm font-bold text-white">
                {pickTitle(anime.title)} — Official Trailer
              </span>
              <button
                onClick={() => setShowTrailer(false)}
                className="rounded-full glass-pill p-1.5 text-zinc-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="aspect-video w-full bg-black">
              <iframe
                src={`https://www.youtube.com/embed/${encodeURIComponent(anime.trailer.id)}?autoplay=1`}
                title="Anime Trailer"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
                allow="autoplay; encrypted-media"
                className="h-full w-full border-0"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
