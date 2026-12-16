import { useEffect, useState } from "react";
import { Flame, Sparkles, Trophy, Calendar, Clock, ChevronRight, AlertTriangle, Radio, Film, BellRing, X, Play, Megaphone, ExternalLink } from "lucide-react";
import { fetchHome, pickTitle } from "../lib/api";
import { getHistory, getWatchlist, removeHistoryItem } from "../lib/storage";
import { isSafeHttpUrl, useSiteConfig } from "../lib/config";
import HeroSpotlight from "../components/HeroSpotlight";
import AnimeCard from "../components/AnimeCard";
import AdSlot from "../components/AdSlot";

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
  const [dismissedAlert, setDismissedAlert] = useState(false);
  const [dismissedAnnId, setDismissedAnnId] = useState(() => {
    try {
      return localStorage.getItem("ani3lix_dismissed_announcement_v1") || "";
    } catch {
      return "";
    }
  });
  const [rankTab, setRankTab] = useState("topAiring");

  useEffect(() => {
    setHistory(getHistory());
    setWatchlist(getWatchlist());
    fetch("/api/trending/live")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.items)) setLiveTrending(d.items);
      })
      .catch(() => {});
    fetchHome()
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-8">
        <h1 className="sr-only">Ani3Lix — Watch HD Anime Online Free (Sub &amp; Dub)</h1>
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
        <h1 className="sr-only">Ani3Lix — Watch HD Anime Online Free (Sub &amp; Dub)</h1>
        <AlertTriangle className="h-10 w-10 text-violet-500 mb-3" />
        <h2 className="text-lg font-bold text-white">Failed to load AniList catalog</h2>
        <p className="mt-1 text-sm text-zinc-400">{error}</p>
      </div>
    );
  }

  const seasonLabel = data?.season
    ? `${data.season.season.charAt(0) + data.season.season.slice(1).toLowerCase()} ${data.season.year}`
    : "This Season";

  const announcement = siteConfig?.announcement;
  const showAnnouncement = Boolean(
    announcement?.text && announcement.id !== dismissedAnnId
  );

  return (
    <div className="space-y-8 sm:space-y-12">
      <h1 className="sr-only">Ani3Lix — Watch HD Anime Online Free (Sub &amp; Dub)</h1>
      {showAnnouncement && (
        <div className="flex items-center justify-between gap-3 rounded-2xl glass-panel border border-violet-500/30 px-3.5 py-2.5 sm:px-4 sm:py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl glass-pill-active text-white">
              <Megaphone className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <span className="inline-block rounded-full bg-violet-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-violet-300 mr-2">
                Announcement
              </span>
              <span className="text-xs sm:text-sm font-medium text-zinc-100 break-words">
                {announcement.text}
              </span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {isSafeHttpUrl(announcement.link) && (
              <a
                href={announcement.link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-full glass-pill-active px-3 py-1.5 text-[11px] font-bold text-white transition hover:brightness-110"
              >
                Open <ExternalLink className="h-3 w-3" />
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                setDismissedAnnId(announcement.id);
                try {
                  localStorage.setItem("ani3lix_dismissed_announcement_v1", announcement.id);
                } catch {}
              }}
              aria-label="Dismiss announcement"
              className="flex h-7 w-7 items-center justify-center rounded-full glass-pill text-zinc-400 hover:text-white transition"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
      <HeroSpotlight items={data?.trending || []} onWatch={(id) => navigate(`/watch/${id}`)} />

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

        const lastWatched =
          history[0]?.id && Number(history[0]?.progressSeconds || 0) > 30 ? history[0] : null;
        const fmtSec = (sec) => {
          const s = Math.max(0, Math.floor(sec || 0));
          const m = Math.floor(s / 60);
          const r = s % 60;
          return `${m}:${String(r).padStart(2, "0")}`;
        };

        return (
          <>
            {lastWatched && (
              <div className="flex items-center justify-between gap-3 rounded-2xl glass-panel border border-white/15 px-3.5 py-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  {lastWatched.coverImage?.large || lastWatched.coverImage?.medium ? (
                    <img
                      src={lastWatched.coverImage.large || lastWatched.coverImage.medium}
                      alt={pickTitle(lastWatched.title)}
                      className="h-10 w-8 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl glass-pill-active text-white">
                      <Play className="h-4 w-4 fill-current" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-violet-300">
                      Resume Watching · Ep {lastWatched.episodeNumber || 1} · {fmtSec(lastWatched.progressSeconds)}
                    </p>
                    <p className="truncate text-xs sm:text-sm font-semibold text-white">
                      {pickTitle(lastWatched.title)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      `/watch/${lastWatched.id}?ep=${lastWatched.episodeNumber || 1}&audio=${lastWatched.audio || "sub"}&t=${Math.floor(lastWatched.progressSeconds)}`
                    )
                  }
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full glass-pill-active px-3.5 py-1.5 text-xs font-bold text-white"
                >
                  <Play className="h-3 w-3 fill-current" /> Resume
                </button>
              </div>
            )}
            {false && newRelease && (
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

      {/* Tabbed Rankings: Top Airing / Upcoming / Top Rated */}
      <section className="space-y-3 sm:space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base sm:text-xl font-bold tracking-tight text-white">
            <Trophy className="h-4 w-4 sm:h-5 sm:w-5 text-violet-500" />
            Rankings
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

        <div className="flex gap-3 overflow-x-auto snap-x no-scrollbar -mx-4 px-4 pb-1 sm:mx-0 sm:px-0 sm:pb-0 sm:grid sm:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-6">
          {(data?.[rankTab] || []).slice(0, 12).map((anime) => (
            <div key={anime.id} className="w-[136px] shrink-0 snap-start sm:w-auto">
              <AnimeCard anime={anime} onClick={() => navigate(`/watch/${anime.id}`)} />
            </div>
          ))}
        </div>
      </section>

      <AdSlot html={siteConfig.bannerFooterHtml} />
    </div>
  );
}
