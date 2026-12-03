import { useEffect, useState } from "react";
import {
  Flame,
  Sparkles,
  Trophy,
  Calendar,
  Clock,
  ChevronRight,
  AlertTriangle,
  Radio,
  Film,
  BellRing,
  X,
  Shuffle,
  Play,
  Star,
  Compass,
} from "lucide-react";
import { fetchAnimeDetail, fetchHome, fetchSchedule, pickTitle, searchAnime } from "../lib/api";
import { getHistory, getWatchlist, removeHistoryItem } from "../lib/storage";
import { useSiteConfig } from "../lib/config";
import HeroSpotlight from "../components/HeroSpotlight";
import AnimeCard from "../components/AnimeCard";
import AdSlot from "../components/AdSlot";

const HOME_GENRES = [
  "Action",
  "Romance",
  "Fantasy",
  "Sci-Fi",
  "Comedy",
  "Thriller",
  "Slice of Life",
  "Drama",
  "Horror",
  "Sports",
];

function formatAirTime(tsSec) {
  return new Date(tsSec * 1000).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatAirCountdown(tsSec) {
  const diff = tsSec - Math.floor(Date.now() / 1000);
  if (diff <= 0) return "Aired";
  const h = Math.floor(diff / 3600);
  const m = Math.floor((diff % 3600) / 60);
  return h > 0 ? `in ${h}h ${m}m` : `in ${m}m`;
}

function stripHtml(raw) {
  return String(raw || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function SectionRow({ title, icon: Icon, items = [], onSelect, onViewAll, renderSubtitle, onRemove }) {
  if (!items.length) return null;
  return (
    <section className="space-y-3 sm:space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-base sm:text-xl font-bold tracking-tight text-white">
          <Icon className="h-4 w-4 sm:h-5 sm:w-5 text-violet-500" />
          {title}
        </h2>
        {onViewAll && (
          <button
            onClick={onViewAll}
            className="flex items-center gap-0.5 text-xs font-semibold text-zinc-400 transition hover:text-violet-400"
          >
            View All <ChevronRight className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Horizontal snap-scroll on mobile, grid on sm+ */}
      <div className="flex gap-3 overflow-x-auto snap-x no-scrollbar -mx-4 px-4 pb-1 sm:mx-0 sm:px-0 sm:pb-0 sm:grid sm:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-6">
        {items.slice(0, 12).map((anime) => (
          <div key={anime.id} className="relative group/row w-[136px] shrink-0 snap-start sm:w-auto">
            <AnimeCard
              anime={anime}
              subtitle={renderSubtitle ? renderSubtitle(anime) : undefined}
              onClick={() => onSelect(anime)}
            />
            {onRemove && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove(anime.id);
                }}
                title="Remove from Continue Watching"
                aria-label="Remove from Continue Watching"
                className="absolute right-2 bottom-9 z-20 flex h-6 w-6 items-center justify-center rounded-full bg-black/80 text-zinc-300 opacity-85 sm:opacity-0 sm:group-hover/row:opacity-100 hover:bg-violet-600 hover:text-white transition"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

export default function HomePage({ navigate }) {
  const siteConfig = useSiteConfig();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [history, setHistory] = useState([]);
  const [watchlist, setWatchlist] = useState([]);
  const [liveTrending, setLiveTrending] = useState([]);
  const [todaySchedule, setTodaySchedule] = useState([]);
  const [selectedGenre, setSelectedGenre] = useState("");
  const [genreItems, setGenreItems] = useState([]);
  const [genreLoading, setGenreLoading] = useState(false);
  const [becauseYouWatched, setBecauseYouWatched] = useState(null);
  const [dismissedAlert, setDismissedAlert] = useState(false);
  const [rankTab, setRankTab] = useState("topAiring");

  useEffect(() => {
    const hist = getHistory();
    setHistory(hist);
    setWatchlist(getWatchlist());
    fetch("/api/trending/live")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.items)) setLiveTrending(d.items);
      })
      .catch(() => {});
    fetchSchedule()
      .then((res) => {
        const list = res?.schedules || [];
        const now = new Date();
        const todayStr = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
        const todays = list.filter((s) => {
          const d = new Date(s.airingAt * 1000);
          return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}` === todayStr;
        });
        setTodaySchedule((todays.length ? todays : list).slice(0, 12));
      })
      .catch(() => {});
    if (hist[0]?.id) {
      fetchAnimeDetail(hist[0].id)
        .then((detail) => {
          const recs = (detail?.recommendations?.nodes || [])
            .map((n) => n.mediaRecommendation)
            .filter(Boolean);
          if (recs.length > 0) {
            setBecauseYouWatched({
              sourceTitle: pickTitle(hist[0].title),
              items: recs,
            });
          }
        })
        .catch(() => {});
    }
    fetchHome()
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedGenre) {
      setGenreItems([]);
      return;
    }
    let cancelled = false;
    setGenreLoading(true);
    searchAnime({ genre: selectedGenre, sort: "POPULARITY_DESC", perPage: 12 })
      .then((res) => {
        if (!cancelled) setGenreItems(res?.media || []);
      })
      .catch(() => {
        if (!cancelled) setGenreItems([]);
      })
      .finally(() => {
        if (!cancelled) setGenreLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedGenre]);

  function handleSurpriseMe() {
    const pool = [
      ...(data?.trending || []),
      ...(data?.popular || []),
      ...(data?.topRated || []),
      ...(data?.seasonal || []),
    ];
    if (!pool.length) {
      navigate("/browse");
      return;
    }
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick?.id) navigate(`/watch/${pick.id}`);
  }

  if (loading) {
    return (
      <div className="space-y-8">
        <div className="h-[260px] sm:h-[400px] w-full animate-pulse rounded-2xl sm:rounded-3xl bg-zinc-900" />
        <div className="flex gap-3 overflow-hidden sm:grid sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="w-[136px] shrink-0 sm:w-auto space-y-2">
              <div className="aspect-[2/3] w-full animate-pulse rounded-xl bg-zinc-900" />
              <div className="h-4 w-3/4 animate-pulse rounded bg-zinc-900" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-violet-500/20 bg-violet-950/10 p-10 text-center">
        <AlertTriangle className="h-10 w-10 text-violet-500 mb-3" />
        <h2 className="text-lg font-bold text-white">Failed to load AniList catalog</h2>
        <p className="mt-1 text-sm text-zinc-400">{error}</p>
      </div>
    );
  }

  const seasonLabel = data?.season
    ? `${data.season.season.charAt(0) + data.season.season.slice(1).toLowerCase()} ${data.season.year}`
    : "This Season";

  return (
    <div className="space-y-8 sm:space-y-12">
      <HeroSpotlight items={data?.trending || []} onWatch={(id) => navigate(`/watch/${id}`)} />

      {/* Quick Genre & Mood Discovery Bar */}
      <section className="space-y-4">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 py-0.5">
          <button
            type="button"
            onClick={() => setSelectedGenre("")}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              selectedGenre === "" ? "glass-pill-active text-white" : "glass-pill text-zinc-300 hover:text-white"
            }`}
          >
            All
          </button>
          {HOME_GENRES.map((genre) => (
            <button
              key={genre}
              type="button"
              onClick={() => setSelectedGenre((prev) => (prev === genre ? "" : genre))}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                selectedGenre === genre
                  ? "glass-pill-active text-white"
                  : "glass-pill text-zinc-300 hover:text-white"
              }`}
            >
              {genre}
            </button>
          ))}
          <button
            type="button"
            onClick={handleSurpriseMe}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-full glass-pill px-3.5 py-1.5 text-xs font-semibold text-violet-300 hover:text-white transition"
          >
            <Shuffle className="h-3.5 w-3.5" />
            Surprise Me
          </button>
        </div>

        {selectedGenre && (
          genreLoading ? (
            <div className="flex gap-3 overflow-hidden sm:grid sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="w-[136px] shrink-0 sm:w-auto aspect-[2/3] animate-pulse rounded-2xl bg-zinc-900" />
              ))}
            </div>
          ) : (
            <SectionRow
              title={`Top ${selectedGenre} Anime`}
              icon={Compass}
              items={genreItems}
              onSelect={(a) => navigate(`/watch/${a.id}`)}
              onViewAll={() => navigate(`/browse?genre=${encodeURIComponent(selectedGenre)}`)}
            />
          )
        )}
      </section>

      {(() => {
        const latestEpMap = new Map();
        for (const list of [data?.latestAiring, data?.trending, data?.seasonal]) {
          for (const m of list || []) {
            const ep = m._airedEp || (m.nextAiringEpisode ? m.nextAiringEpisode.episode - 1 : 0);
            if (ep > (latestEpMap.get(m.id) || 0)) latestEpMap.set(m.id, ep);
          }
        }

        // Find newly aired episodes for anime the user is actively watching
        const newRelease = !dismissedAlert && (() => {
          for (const h of history) {
            const latest = latestEpMap.get(Number(h.id)) || 0;
            if (latest > Number(h.episodeNumber || 0)) {
              return { id: h.id, title: pickTitle(h.title), ep: latest, audio: h.audio || "sub" };
            }
          }
          for (const w of watchlist) {
            if ((w.listStatus || "watching") !== "watching") continue;
            const latest = latestEpMap.get(Number(w.id)) || 0;
            if (latest > 0) {
              return { id: w.id, title: pickTitle(w.title), ep: latest, audio: "sub" };
            }
          }
          return null;
        })();

        return (
          <>
            {newRelease && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl glass-panel border border-violet-400/30 px-4 py-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl glass-pill-active text-white">
                    <BellRing className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-violet-300 uppercase tracking-wider">
                      New Episode Aired
                    </p>
                    <p className="truncate text-xs sm:text-sm font-semibold text-white">
                      {newRelease.title} — Episode {newRelease.ep} is ready
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      navigate(`/watch/${newRelease.id}?ep=${newRelease.ep}&audio=${newRelease.audio}`)
                    }
                    className="rounded-full glass-pill-active px-3.5 py-1.5 text-xs font-bold text-white"
                  >
                    Watch Ep {newRelease.ep}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDismissedAlert(true)}
                    aria-label="Dismiss airing alert"
                    className="rounded-full glass-pill p-1.5 text-zinc-400 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {history.length > 0 && (
              <SectionRow
                title="Continue Watching"
                icon={Clock}
                items={history.slice(0, 8)}
                renderSubtitle={(item) => {
                  const latest = latestEpMap.get(Number(item.id)) || 0;
                  if (latest > Number(item.episodeNumber || 0)) {
                    return `New: Ep ${latest}`;
                  }
                  return `Ep ${item.episodeNumber} • ${item.audio?.toUpperCase() || "SUB"}`;
                }}
                onSelect={(item) =>
                  navigate(
                    `/watch/${item.id}?ep=${item.episodeNumber}&provider=${item.provider || ""}&audio=${
                      item.audio || "sub"
                    }`
                  )
                }
                onRemove={(id) => setHistory(removeHistoryItem(id))}
                onViewAll={() => navigate("/profile?tab=history")}
              />
            )}
          </>
        );
      })()}

      <SectionRow
        title="Latest Airing"
        icon={Radio}
        items={data?.latestAiring}
        renderSubtitle={(a) => (a._airedEp ? `Ep ${a._airedEp} Aired` : "Airing")}
        onSelect={(a) => navigate(`/watch/${a.id}`)}
        onViewAll={() => navigate("/schedule")}
      />

      <SectionRow
        title="Trending Now"
        icon={Flame}
        items={data?.trending}
        onSelect={(a) => navigate(`/watch/${a.id}`)}
        onViewAll={() => navigate("/browse?sort=TRENDING_DESC")}
      />

      {liveTrending.length > 0 && (
        <SectionRow
          title="Hot on Ani3Lix Today"
          icon={Sparkles}
          items={liveTrending}
          renderSubtitle={(a) => `${a._viewsToday} view${a._viewsToday === 1 ? "" : "s"} today`}
          onSelect={(a) => navigate(`/watch/${a.id}`)}
        />
      )}

      {/* Airing Today Live Schedule Strip */}
      {todaySchedule.length > 0 && (
        <section className="space-y-3 sm:space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base sm:text-xl font-bold tracking-tight text-white">
              <Clock className="h-4 w-4 sm:h-5 sm:w-5 text-violet-500" />
              Airing Today
            </h2>
            <button
              type="button"
              onClick={() => navigate("/schedule")}
              className="flex items-center gap-0.5 text-xs font-semibold text-zinc-400 transition hover:text-violet-400"
            >
              Full Schedule <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div className="flex gap-3 overflow-x-auto snap-x no-scrollbar -mx-4 px-4 pb-1 sm:mx-0 sm:px-0">
            {todaySchedule.map((slot) => {
              const m = slot.media;
              if (!m) return null;
              const countdown = formatAirCountdown(slot.airingAt);
              const isAired = countdown === "Aired";
              return (
                <button
                  key={`${m.id}-${slot.episode}`}
                  type="button"
                  onClick={() => navigate(`/watch/${m.id}?ep=${slot.episode}`)}
                  className="group flex w-[240px] sm:w-[265px] shrink-0 snap-start items-center gap-3 rounded-2xl glass-panel p-2.5 text-left transition hover:border-violet-400/50"
                >
                  <img
                    src={m.coverImage?.large}
                    alt={pickTitle(m.title)}
                    loading="lazy"
                    className="h-16 w-12 shrink-0 rounded-xl object-cover"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="truncate text-xs font-bold text-white group-hover:text-violet-300">
                      {pickTitle(m.title)}
                    </p>
                    <p className="text-[11px] font-medium text-zinc-400">
                      Ep {slot.episode} • {formatAirTime(slot.airingAt)}
                    </p>
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        isAired
                          ? "glass-pill-active text-white"
                          : "bg-white/10 text-violet-300"
                      }`}
                    >
                      {countdown}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Editorial Featured Must-Watch Spotlight Banner */}
      {(() => {
        const feat =
          data?.movies?.find((m) => m.bannerImage) ||
          data?.topRated?.find((m) => m.bannerImage) ||
          data?.movies?.[0];
        if (!feat) return null;
        return (
          <section className="relative overflow-hidden rounded-3xl glass-panel border border-white/15">
            {feat.bannerImage && (
              <img
                src={feat.bannerImage}
                alt={pickTitle(feat.title)}
                loading="lazy"
                className="absolute inset-0 h-full w-full object-cover opacity-30"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-r from-obsidian via-obsidian/85 to-obsidian/45" />
            <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center gap-4 sm:gap-6 p-4 sm:p-6">
              <img
                src={feat.coverImage?.extraLarge || feat.coverImage?.large}
                alt={pickTitle(feat.title)}
                loading="lazy"
                className="hidden sm:block h-40 w-28 shrink-0 rounded-2xl object-cover border border-white/15 shadow-xl"
              />
              <div className="min-w-0 flex-1 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full glass-pill-active px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                    Editor&apos;s Pick
                  </span>
                  {feat.averageScore && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                      <Star className="h-3 w-3 fill-amber-300" /> {feat.averageScore}%
                    </span>
                  )}
                  {feat.format && (
                    <span className="rounded-full glass-pill px-2.5 py-0.5 text-[10px] font-semibold text-zinc-200">
                      {feat.format}
                    </span>
                  )}
                </div>
                <h3 className="text-lg sm:text-2xl font-extrabold tracking-tight text-white line-clamp-1">
                  {pickTitle(feat.title)}
                </h3>
                {feat.description && (
                  <p className="text-xs sm:text-sm text-zinc-300 line-clamp-2 max-w-2xl">
                    {stripHtml(feat.description)}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => navigate(`/watch/${feat.id}`)}
                    className="inline-flex items-center gap-1.5 rounded-full glass-pill-active px-4 py-2 text-xs font-bold text-white transition active:scale-95"
                  >
                    <Play className="h-3.5 w-3.5 fill-white" />
                    Watch Now
                  </button>
                  {(feat.genres || []).slice(0, 3).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => navigate(`/browse?genre=${encodeURIComponent(g)}`)}
                      className="rounded-full glass-pill px-3 py-1.5 text-[11px] font-medium text-zinc-200 hover:text-white"
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>
        );
      })()}

      {becauseYouWatched?.items?.length > 0 && (
        <SectionRow
          title={`Because You Watched ${becauseYouWatched.sourceTitle}`}
          icon={Sparkles}
          items={becauseYouWatched.items}
          onSelect={(a) => navigate(`/watch/${a.id}`)}
        />
      )}

      <SectionRow
        title={`Popular in ${seasonLabel}`}
        icon={Calendar}
        items={data?.seasonal}
        onSelect={(a) => navigate(`/watch/${a.id}`)}
        onViewAll={() => navigate("/browse?sort=POPULARITY_DESC")}
      />

      <SectionRow
        title="Anime Movies"
        icon={Film}
        items={data?.movies}
        onSelect={(a) => navigate(`/watch/${a.id}`)}
        onViewAll={() => navigate("/browse?format=MOVIE")}
      />

      <AdSlot html={siteConfig.nativeHtml || siteConfig.bannerTopHtml} />

      <SectionRow
        title="All-Time Popular"
        icon={Sparkles}
        items={data?.popular}
        onSelect={(a) => navigate(`/watch/${a.id}`)}
        onViewAll={() => navigate("/browse?sort=POPULARITY_DESC")}
      />

      {/* Top 10 Numbered Leaderboard: Top Airing / Upcoming / Top Rated */}
      <section className="space-y-3 sm:space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base sm:text-xl font-bold tracking-tight text-white">
            <Trophy className="h-4 w-4 sm:h-5 sm:w-5 text-violet-500" />
            Top 10 Rankings
          </h2>
          <div className="flex items-center gap-1.5">
            {[
              { id: "topAiring", label: "Top Airing" },
              { id: "upcoming", label: "Upcoming" },
              { id: "topRated", label: "Top Rated" },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setRankTab(t.id)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  rankTab === t.id ? "glass-pill-active text-white" : "glass-pill text-zinc-300"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {(data?.[rankTab] || []).slice(0, 10).map((anime, idx) => {
            const rankNum = String(idx + 1).padStart(2, "0");
            const rankTone =
              idx === 0
                ? "text-amber-300"
                : idx === 1
                ? "text-zinc-200"
                : idx === 2
                ? "text-amber-500"
                : "text-zinc-500";
            return (
              <button
                key={anime.id}
                type="button"
                onClick={() => navigate(`/watch/${anime.id}`)}
                className="group flex items-center gap-3 rounded-2xl glass-panel p-2.5 text-left transition hover:border-violet-400/50"
              >
                <span className={`w-8 shrink-0 text-center text-lg sm:text-xl font-black tabular-nums ${rankTone}`}>
                  {rankNum}
                </span>
                <img
                  src={anime.coverImage?.large}
                  alt={pickTitle(anime.title)}
                  loading="lazy"
                  className="h-16 w-12 shrink-0 rounded-xl object-cover"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="truncate text-xs sm:text-sm font-bold text-white group-hover:text-violet-300">
                    {pickTitle(anime.title)}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                    {anime.averageScore && (
                      <span className="inline-flex items-center gap-0.5 font-semibold text-amber-300">
                        <Star className="h-3 w-3 fill-amber-300" />
                        {anime.averageScore}%
                      </span>
                    )}
                    {anime.format && (
                      <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-zinc-200">
                        {anime.format}
                      </span>
                    )}
                    <span>
                      {anime.nextAiringEpisode
                        ? `Ep ${anime.nextAiringEpisode.episode - 1}`
                        : anime.episodes
                        ? `${anime.episodes} Eps`
                        : "Ongoing"}
                    </span>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500 group-hover:text-violet-400" />
              </button>
            );
          })}
        </div>
      </section>

      <AdSlot html={siteConfig.bannerFooterHtml} />
    </div>
  );
}
