import { useEffect, useState } from "react";
import { Flame, Sparkles, Trophy, Calendar, Clock, ChevronRight, AlertTriangle } from "lucide-react";
import { fetchHome } from "../lib/api";
import { getHistory } from "../lib/storage";
import HeroSpotlight from "../components/HeroSpotlight";
import AnimeCard from "../components/AnimeCard";

function SectionRow({ title, icon: Icon, items = [], onSelect, onViewAll }) {
  if (!items.length) return null;
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-lg sm:text-xl font-bold tracking-tight text-white">
          <Icon className="h-5 w-5 text-rose-500" />
          {title}
        </h2>
        {onViewAll && (
          <button
            onClick={onViewAll}
            className="flex items-center gap-1 text-xs font-semibold text-zinc-400 transition hover:text-rose-400"
          >
            View All <ChevronRight className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {items.slice(0, 12).map((anime) => (
          <AnimeCard key={anime.id} anime={anime} onClick={() => onSelect(anime.id)} />
        ))}
      </div>
    </section>
  );
}

export default function HomePage({ navigate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [history, setHistory] = useState([]);

  useEffect(() => {
    setHistory(getHistory());
    fetchHome()
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-10">
        <div className="h-[380px] sm:h-[440px] w-full animate-pulse rounded-3xl bg-zinc-900" />
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="space-y-2">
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
      <div className="flex flex-col items-center justify-center rounded-2xl border border-rose-500/20 bg-rose-950/10 p-10 text-center">
        <AlertTriangle className="h-10 w-10 text-rose-500 mb-3" />
        <h2 className="text-lg font-bold text-white">Failed to load AniList catalog</h2>
        <p className="mt-1 text-sm text-zinc-400">{error}</p>
      </div>
    );
  }

  const seasonLabel = data?.season
    ? `${data.season.season.charAt(0) + data.season.season.slice(1).toLowerCase()} ${data.season.year}`
    : "This Season";

  return (
    <div className="space-y-12">
      <HeroSpotlight items={data?.trending || []} onWatch={(id) => navigate(`/watch/${id}`)} />

      {history.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-lg sm:text-xl font-bold tracking-tight text-white">
              <Clock className="h-5 w-5 text-rose-500" />
              Continue Watching
            </h2>
            <button
              onClick={() => navigate("/mylist")}
              className="flex items-center gap-1 text-xs font-semibold text-zinc-400 transition hover:text-rose-400"
            >
              History <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {history.slice(0, 6).map((item) => (
              <AnimeCard
                key={item.id}
                anime={item}
                subtitle={`Ep ${item.episodeNumber} • ${item.audio?.toUpperCase() || "SUB"}`}
                onClick={() =>
                  navigate(
                    `/watch/${item.id}?ep=${item.episodeNumber}&provider=${item.provider || ""}&audio=${
                      item.audio || "sub"
                    }`
                  )
                }
              />
            ))}
          </div>
        </section>
      )}

      <SectionRow
        title="Trending Now"
        icon={Flame}
        items={data?.trending}
        onSelect={(id) => navigate(`/watch/${id}`)}
        onViewAll={() => navigate("/browse?sort=TRENDING_DESC")}
      />

      <SectionRow
        title={`Popular in ${seasonLabel}`}
        icon={Calendar}
        items={data?.seasonal}
        onSelect={(id) => navigate(`/watch/${id}`)}
        onViewAll={() => navigate("/browse?sort=POPULARITY_DESC")}
      />

      <SectionRow
        title="All-Time Popular"
        icon={Sparkles}
        items={data?.popular}
        onSelect={(id) => navigate(`/watch/${id}`)}
        onViewAll={() => navigate("/browse?sort=POPULARITY_DESC")}
      />

      <SectionRow
        title="Top Rated"
        icon={Trophy}
        items={data?.topRated}
        onSelect={(id) => navigate(`/watch/${id}`)}
        onViewAll={() => navigate("/browse?sort=SCORE_DESC")}
      />
    </div>
  );
}
