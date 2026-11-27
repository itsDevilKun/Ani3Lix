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
} from "lucide-react";
import {
  PROVIDER_META,
  fetchAnimeDetail,
  fetchEpisodes,
  fetchWatchSources,
  normalizeWatchPayload,
  pickTitle,
} from "../lib/api";
import { getHistory, isInWatchlist, saveWatchProgress, toggleWatchlist } from "../lib/storage";
import VideoPlayer from "../components/VideoPlayer";
import AnimeCard from "../components/AnimeCard";

const EPISODES_PER_PAGE = 50;

function stripHtml(text = "") {
  return text.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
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

export default function WatchPage({ animeId, queryParams, navigate }) {
  const [anime, setAnime] = useState(null);
  const [mappings, setMappings] = useState(null);
  const [providersMap, setProvidersMap] = useState({});
  const [epLoading, setEpLoading] = useState(true);
  const [epError, setEpError] = useState(null);

  const [selectedProvider, setSelectedProvider] = useState(queryParams.get("provider") || "");
  const [audio, setAudio] = useState(queryParams.get("audio") === "dub" ? "dub" : "sub");
  const [selectedEp, setSelectedEp] = useState(null);

  const [watchData, setWatchData] = useState(null);
  const [watchLoading, setWatchLoading] = useState(false);
  const [watchError, setWatchError] = useState(null);
  const [sourceIdx, setSourceIdx] = useState(0);
  const [useEmbedIdx, setUseEmbedIdx] = useState(-1);

  const [autoNext, setAutoNext] = useState(true);
  const [epFilter, setEpFilter] = useState("");
  const [epPage, setEpPage] = useState(0);
  const [bookmarked, setBookmarked] = useState(() => isInWatchlist(animeId));

  const lastSavedRef = useRef(0);

  const savedHistory = useMemo(
    () => getHistory().find((h) => Number(h.id) === Number(animeId)),
    [animeId]
  );

  // Load AniList detail + Anivexa episodes
  useEffect(() => {
    let cancelled = false;
    setAnime(null);
    setProvidersMap({});
    setSelectedEp(null);
    setWatchData(null);
    setWatchError(null);
    setEpLoading(true);
    setEpError(null);
    setBookmarked(isInWatchlist(animeId));

    fetchAnimeDetail(animeId)
      .then((detail) => {
        if (!cancelled) setAnime(detail);
      })
      .catch(() => {});

    fetchEpisodes(animeId)
      .then((res) => {
        if (cancelled) return;
        setMappings(res.mappings || null);
        const map = extractProvidersMap(res);
        setProvidersMap(map);

        const availableKeys = Object.keys(map);
        if (availableKeys.length > 0) {
          const reqProvider = queryParams.get("provider");
          const initialProvider =
            reqProvider && map[reqProvider] ? reqProvider : availableKeys[0];
          setSelectedProvider(initialProvider);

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
          setSelectedEp(match);
        }
      })
      .catch((err) => {
        if (!cancelled) setEpError(err.message);
      })
      .finally(() => {
        if (!cancelled) setEpLoading(false);
      });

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

  // Keep selectedEp synced when switching provider or sub/dub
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

  // Fetch stream sources when episode/provider/audio changes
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

  const epIndex = currentEpisodes.findIndex(
    (e) => Number(e.number) === Number(selectedEp?.number)
  );
  const hasPrev = epIndex > 0;
  const hasNext = epIndex >= 0 && epIndex < currentEpisodes.length - 1;

  const filteredEpisodes = useMemo(() => {
    if (!epFilter.trim()) return currentEpisodes;
    const q = epFilter.trim().toLowerCase();
    return currentEpisodes.filter(
      (e) =>
        String(e.number).includes(q) ||
        (e.title && e.title.toLowerCase().includes(q))
    );
  }, [currentEpisodes, epFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredEpisodes.length / EPISODES_PER_PAGE));
  const pagedEpisodes = filteredEpisodes.slice(
    epPage * EPISODES_PER_PAGE,
    (epPage + 1) * EPISODES_PER_PAGE
  );

  function handleProgress(time, duration) {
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
  }

  const activeSource =
    useEmbedIdx >= 0 ? null : watchData?.playableSources?.[sourceIdx] || null;
  const activeEmbed =
    useEmbedIdx >= 0 ? watchData?.embeds?.[useEmbedIdx] || null : null;

  const providerKeys = Object.keys(providersMap);

  return (
    <div className="space-y-8">
      {/* Top Player + Sidebar Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Video Player & Server Controls */}
        <div className="space-y-4 lg:col-span-8">
          <VideoPlayer
            source={activeSource}
            embed={activeEmbed}
            subtitles={watchData?.subtitles || []}
            intro={watchData?.intro}
            outro={watchData?.outro}
            hasPrev={hasPrev}
            hasNext={hasNext}
            onPrev={() => hasPrev && setSelectedEp(currentEpisodes[epIndex - 1])}
            onNext={() => hasNext && setSelectedEp(currentEpisodes[epIndex + 1])}
            autoNext={autoNext}
            onToggleAutoNext={setAutoNext}
            initialTime={
              savedHistory && Number(savedHistory.episodeNumber) === Number(selectedEp?.number)
                ? savedHistory.progressSeconds || 0
                : 0
            }
            onProgress={handleProgress}
            loading={watchLoading || (epLoading && !selectedEp)}
            error={watchError}
          />

          {/* Provider, Audio & Server Selection Panel */}
          <div className="space-y-4 rounded-2xl border border-white/10 bg-surface p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Now Playing
                </p>
                <h1 className="text-base sm:text-lg font-bold text-white">
                  {anime ? pickTitle(anime.title) : `AniList #${animeId}`}
                  {selectedEp && (
                    <span className="ml-2 text-rose-400">
                      — Episode {selectedEp.number}
                      {selectedEp.title ? `: ${selectedEp.title}` : ""}
                    </span>
                  )}
                </h1>
              </div>

              {providersMap[selectedProvider] && (
                <div className="flex items-center rounded-xl border border-white/10 bg-obsidian p-1">
                  {["sub", "dub"].map((mode) => {
                    const count = providersMap[selectedProvider]?.[mode]?.length || 0;
                    return (
                      <button
                        key={mode}
                        disabled={count === 0}
                        onClick={() => setAudio(mode)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-bold uppercase transition ${
                          audio === mode
                            ? "bg-rose-600 text-white"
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

            {/* Providers */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-400">
                  <Layers className="h-3.5 w-3.5 text-rose-500" />
                  Providers ({providerKeys.length} available)
                </span>
                {epLoading && (
                  <span className="flex items-center gap-1 text-xs text-zinc-400">
                    <Loader2 className="h-3 w-3 animate-spin" /> Querying 12 providers...
                  </span>
                )}
              </div>

              {epError ? (
                <div className="flex items-center justify-between rounded-xl border border-rose-500/30 bg-rose-950/20 p-3 text-xs text-rose-300">
                  <span className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    {epError}
                  </span>
                  <button
                    onClick={() => window.location.reload()}
                    className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 font-semibold text-white hover:bg-white/20"
                  >
                    <RefreshCw className="h-3 w-3" /> Retry
                  </button>
                </div>
              ) : !epLoading && providerKeys.length === 0 ? (
                <p className="text-xs text-zinc-400">
                  No providers returned episodes for this title yet.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {providerKeys.map((key) => {
                    const meta = PROVIDER_META[key] || { label: key };
                    const pData = providersMap[key];
                    const totalEps = Math.max(pData.sub.length, pData.dub.length);
                    const active = selectedProvider === key;
                    return (
                      <button
                        key={key}
                        onClick={() => setSelectedProvider(key)}
                        className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                          active
                            ? "border-rose-500 bg-rose-600/20 text-white"
                            : "border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
                        }`}
                      >
                        {meta.label}
                        <span className="ml-1.5 text-[10px] text-zinc-400">({totalEps})</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Stream Servers / Embeds */}
            {watchData && (watchData.playableSources.length > 0 || watchData.embeds.length > 0) && (
              <div className="space-y-2 border-t border-white/10 pt-3">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-400">
                  <Server className="h-3.5 w-3.5 text-rose-500" />
                  Stream Servers
                </span>
                <div className="flex flex-wrap gap-2">
                  {watchData.playableSources.map((src, i) => (
                    <button
                      key={`src-${i}`}
                      onClick={() => {
                        setUseEmbedIdx(-1);
                        setSourceIdx(i);
                      }}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                        useEmbedIdx === -1 && sourceIdx === i
                          ? "border-rose-500 bg-rose-600 text-white"
                          : "border-white/10 bg-obsidian text-zinc-300 hover:bg-white/10"
                      }`}
                    >
                      {src.label} {src.playlistKey ? "(FlixCloud)" : src.isM3U8 ? "(HLS)" : "(Direct)"}
                    </button>
                  ))}
                  {watchData.embeds.map((emb, i) => (
                    <button
                      key={`emb-${i}`}
                      onClick={() => setUseEmbedIdx(i)}
                      className={`flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                        useEmbedIdx === i
                          ? "border-rose-500 bg-rose-600 text-white"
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

        {/* Right: Episode List Sidebar */}
        <aside className="flex flex-col rounded-2xl border border-white/10 bg-surface p-4 lg:col-span-4 lg:max-h-[680px]">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-200">
              Episodes ({currentEpisodes.length})
            </h2>
            <input
              type="text"
              value={epFilter}
              onChange={(e) => {
                setEpFilter(e.target.value);
                setEpPage(0);
              }}
              placeholder="Jump to ep..."
              className="w-28 rounded-lg border border-white/10 bg-obsidian px-2.5 py-1 text-xs text-white placeholder-zinc-500 outline-none focus:border-rose-500/60"
            />
          </div>

          {totalPages > 1 && (
            <div className="mb-3 flex flex-wrap gap-1">
              {Array.from({ length: totalPages }).map((_, idx) => {
                const start = idx * EPISODES_PER_PAGE + 1;
                const end = Math.min((idx + 1) * EPISODES_PER_PAGE, filteredEpisodes.length);
                return (
                  <button
                    key={idx}
                    onClick={() => setEpPage(idx)}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                      epPage === idx
                        ? "bg-rose-600 text-white"
                        : "bg-white/5 text-zinc-400 hover:text-white"
                    }`}
                  >
                    {start}-{end}
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex-1 overflow-y-auto pr-1">
            {epLoading ? (
              <div className="space-y-2">
                {Array.from({ length: 10 }).map((_, i) => (
                  <div key={i} className="h-10 animate-pulse rounded-xl bg-zinc-900" />
                ))}
              </div>
            ) : pagedEpisodes.length === 0 ? (
              <div className="py-10 text-center text-xs text-zinc-500">
                No episodes found.
              </div>
            ) : (
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-5 lg:grid-cols-3">
                {pagedEpisodes.map((ep) => {
                  const active = Number(selectedEp?.number) === Number(ep.number);
                  return (
                    <button
                      key={`${ep.id}-${ep.number}`}
                      onClick={() => setSelectedEp(ep)}
                      title={ep.title || `Episode ${ep.number}`}
                      className={`flex flex-col items-center justify-center rounded-xl border px-2 py-2.5 text-center transition ${
                        active
                          ? "border-rose-500 bg-rose-600 text-white shadow-md shadow-rose-950/50"
                          : "border-white/10 bg-obsidian text-zinc-300 hover:border-white/25 hover:bg-white/5"
                      }`}
                    >
                      <span className="text-xs font-bold">EP {ep.number}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Anime Details & Metadata */}
      {anime && (
        <section className="rounded-2xl border border-white/10 bg-surface p-5 sm:p-7">
          <div className="flex flex-col gap-6 md:flex-row">
            <img
              src={anime.coverImage?.extraLarge || anime.coverImage?.large}
              alt={pickTitle(anime.title)}
              className="h-64 w-44 shrink-0 self-center md:self-start rounded-xl object-cover shadow-xl ring-1 ring-white/10"
            />

            <div className="flex-1 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-extrabold text-white">
                    {pickTitle(anime.title)}
                  </h2>
                  {anime.title?.romaji && anime.title.romaji !== pickTitle(anime.title) && (
                    <p className="text-sm text-zinc-400">{anime.title.romaji}</p>
                  )}
                </div>

                <button
                  onClick={() => setBookmarked(toggleWatchlist(anime))}
                  className={`flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition ${
                    bookmarked
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                      : "border-white/15 bg-white/5 text-white hover:bg-white/10"
                  }`}
                >
                  {bookmarked ? <Check className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
                  {bookmarked ? "In My List" : "Add to List"}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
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

              <p className="text-sm leading-relaxed text-zinc-300">
                {stripHtml(anime.description)}
              </p>

              {anime.genres?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {anime.genres.map((g) => (
                    <button
                      key={g}
                      onClick={() => navigate(`/browse?genre=${encodeURIComponent(g)}`)}
                      className="rounded-md border border-white/10 bg-obsidian px-2.5 py-1 text-xs text-zinc-300 hover:border-rose-500/50 hover:text-white"
                    >
                      {g}
                    </button>
                  ))}
                </div>
              )}

              {mappings && (
                <div className="flex flex-wrap items-center gap-2 pt-2 text-[11px] text-zinc-400">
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

      {/* Recommendations */}
      {anime?.recommendations?.nodes?.length > 0 && (
        <section className="space-y-4">
          <h3 className="text-lg font-bold text-white">Recommended Next</h3>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5">
            {anime.recommendations.nodes
              .map((n) => n.mediaRecommendation)
              .filter(Boolean)
              .slice(0, 10)
              .map((rec) => (
                <AnimeCard
                  key={rec.id}
                  anime={rec}
                  onClick={() => navigate(`/watch/${rec.id}`)}
                />
              ))}
          </div>
        </section>
      )}
    </div>
  );
}
