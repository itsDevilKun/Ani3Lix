import { useEffect, useState } from "react";
import { Flame, Sparkles, Trophy, Calendar, Clock, ChevronRight, AlertTriangle, Radio, Film } from "lucide-react";
import { fetchHome } from "../lib/api";
import { getHistory } from "../lib/storage";
import { useSiteConfig } from "../lib/config";
import HeroSpotlight from "../components/HeroSpotlight";
import AnimeCard from "../components/AnimeCard";
import AdSlot from "../components/AdSlot";

function SectionRow({ title, icon: Icon, items = [], onSelect, onViewAll, renderSubtitle }) {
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
          <div key={anime.id} className="w-[136px] shrink-0 snap-start sm:w-auto">
            <AnimeCard
              anime={anime}
              subtitle={renderSubtitle ? renderSubtitle(anime) : undefined}
              onClick={() => onSelect(anime)}
            />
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
  const [rankTab, setRankTab] = useState("topAiring");

  useEffect(() => {
    setHistory(getHistory());
    fetchHome()
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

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

      {history.length > 0 && (() => {
        const latestEpMap = new Map();
        for (const list of [data?.latestAiring, data?.trending, data?.seasonal]) {
          for (const m of list || []) {
            const ep = m._airedEp || (m.nextAiringEpisode ? m.nextAiringEpisode.episode - 1 : 0);
            if (ep > (latestEpMap.get(m.id) || 0)) latestEpMap.set(m.id, ep);
          }
        }
        return (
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
            onViewAll={() => navigate("/profile?tab=history")}
          />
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
