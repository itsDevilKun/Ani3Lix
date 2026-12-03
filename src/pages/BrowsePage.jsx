import { useEffect, useState } from "react";
import { Search, SlidersHorizontal, Loader2, Shuffle } from "lucide-react";
import { searchAnime } from "../lib/api";
import { useSiteConfig } from "../lib/config";
import AnimeCard from "../components/AnimeCard";
import AdSlot from "../components/AdSlot";

const GENRES = [
  "Action",
  "Adventure",
  "Comedy",
  "Drama",
  "Fantasy",
  "Horror",
  "Mystery",
  "Psychological",
  "Romance",
  "Sci-Fi",
  "Slice of Life",
  "Sports",
  "Supernatural",
  "Thriller",
];

const SORTS = [
  { value: "TRENDING_DESC", label: "Trending" },
  { value: "POPULARITY_DESC", label: "Most Popular" },
  { value: "SCORE_DESC", label: "Top Rated" },
  { value: "START_DATE_DESC", label: "Newest" },
  { value: "TITLE_ROMAJI", label: "A–Z Title" },
];

const ALPHA_BAR = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

const YEARS = Array.from({ length: 2027 - 1990 }, (_, i) => 2026 - i);

export default function BrowsePage({ queryParams, navigate }) {
  const siteConfig = useSiteConfig();
  const [q, setQ] = useState(queryParams.get("q") || "");
  const [genre, setGenre] = useState(queryParams.get("genre") || "");
  const [format, setFormat] = useState(queryParams.get("format") || "");
  const [status, setStatus] = useState(queryParams.get("status") || "");
  const [season, setSeason] = useState(queryParams.get("season") || "");
  const [year, setYear] = useState(queryParams.get("year") || "");
  const [country, setCountry] = useState(queryParams.get("country") || "");
  const [sort, setSort] = useState(queryParams.get("sort") || "TRENDING_DESC");
  const [page, setPage] = useState(1);

  const [items, setItems] = useState([]);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [pickingRandom, setPickingRandom] = useState(false);

  async function handleRandom() {
    setPickingRandom(true);
    try {
      const randomPage = Math.floor(Math.random() * 8) + 1;
      const res = await searchAnime({ sort: "POPULARITY_DESC", page: randomPage, perPage: 20 });
      const pool = res.media || [];
      if (pool.length > 0) {
        const pick = pool[Math.floor(Math.random() * pool.length)];
        navigate(`/watch/${pick.id}`);
      }
    } finally {
      setPickingRandom(false);
    }
  }

  useEffect(() => {
    setQ(queryParams.get("q") || "");
    setGenre(queryParams.get("genre") || "");
    setFormat(queryParams.get("format") || "");
    setStatus(queryParams.get("status") || "");
    setSort(queryParams.get("sort") || (queryParams.get("q") ? "SEARCH_MATCH" : "TRENDING_DESC"));
  }, [queryParams.toString()]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setPage(1);

    searchAnime({
      q: q.trim() || undefined,
      genre: genre || undefined,
      format: format || undefined,
      status: status || undefined,
      season: season || undefined,
      year: year || undefined,
      country: country || undefined,
      sort: q.trim() && sort === "TRENDING_DESC" ? "SEARCH_MATCH" : sort,
      page: 1,
      perPage: 24,
    })
      .then((res) => {
        if (cancelled) return;
        setItems(res.media || []);
        setHasNextPage(Boolean(res.pageInfo?.hasNextPage));
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    const hasAnyFilter = Boolean(q || genre || format || status || season || year || country);

  function resetAllFilters() {
    setQ("");
    setGenre("");
    setFormat("");
    setStatus("");
    setSeason("");
    setYear("");
    setCountry("");
    setSort("TRENDING_DESC");
  }

  return () => {
      cancelled = true;
    };
  }, [q, genre, format, status, season, year, country, sort]);

  async function loadMore() {
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const res = await searchAnime({
        q: q.trim() || undefined,
        genre: genre || undefined,
        format: format || undefined,
        status: status || undefined,
        season: season || undefined,
        year: year || undefined,
        country: country || undefined,
        sort,
        page: nextPage,
        perPage: 24,
      });
      setItems((prev) => [...prev, ...(res.media || [])]);
      setHasNextPage(Boolean(res.pageInfo?.hasNextPage));
      setPage(nextPage);
    } finally {
      setLoadingMore(false);
    }
  }

  const hasAnyFilter = Boolean(q || genre || format || status || season || year || country);

  function resetAllFilters() {
    setQ("");
    setGenre("");
    setFormat("");
    setStatus("");
    setSeason("");
    setYear("");
    setCountry("");
    setSort("TRENDING_DESC");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-2xl glass-panel p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Filter by title (e.g. Jujutsu Kaisen, Frieren, One Piece)..."
              className="w-full rounded-xl border border-white/10 bg-obsidian py-2.5 pl-10 pr-4 text-sm text-white placeholder-zinc-500 outline-none focus:border-violet-500/60"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              value={format}
              onChange={(e) => setFormat(e.target.value)}
              className="rounded-xl border border-white/10 bg-obsidian px-3 py-2.5 text-xs font-medium text-zinc-200 outline-none"
            >
              <option value="">All Formats</option>
              <option value="TV">TV Series</option>
              <option value="MOVIE">Movie</option>
              <option value="OVA">OVA</option>
              <option value="ONA">ONA</option>
              <option value="SPECIAL">Special</option>
            </select>

            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="rounded-xl border border-white/10 bg-obsidian px-3 py-2.5 text-xs font-medium text-zinc-200 outline-none"
            >
              <option value="">All Status</option>
              <option value="RELEASING">Airing</option>
              <option value="FINISHED">Finished</option>
              <option value="NOT_YET_RELEASED">Upcoming</option>
            </select>

            <select
              value={season}
              onChange={(e) => setSeason(e.target.value)}
              className="rounded-xl border border-white/10 bg-obsidian px-3 py-2.5 text-xs font-medium text-zinc-200 outline-none"
            >
              <option value="">All Seasons</option>
              <option value="WINTER">Winter</option>
              <option value="SPRING">Spring</option>
              <option value="SUMMER">Summer</option>
              <option value="FALL">Fall</option>
            </select>

            <select
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="rounded-xl border border-white/10 bg-obsidian px-3 py-2.5 text-xs font-medium text-zinc-200 outline-none"
            >
              <option value="">All Years</option>
              {YEARS.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>

            <select
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="rounded-xl border border-white/10 bg-obsidian px-3 py-2.5 text-xs font-medium text-zinc-200 outline-none"
            >
              <option value="">All Countries</option>
              <option value="JP">Japan</option>
              <option value="CN">China (Donghua)</option>
              <option value="KR">South Korea</option>
            </select>

            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="rounded-xl border border-white/10 bg-obsidian px-3 py-2.5 text-xs font-medium text-zinc-200 outline-none"
            >
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  Sort: {s.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleRandom}
              disabled={pickingRandom}
              className="flex items-center gap-1.5 rounded-xl glass-pill-active px-3.5 py-2.5 text-xs font-bold text-white transition hover:brightness-110 disabled:opacity-50"
            >
              {pickingRandom ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Shuffle className="h-3.5 w-3.5" />}
              Surprise Me
            </button>

            {hasAnyFilter && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="rounded-xl glass-pill px-3 py-2.5 text-xs font-semibold text-zinc-300 hover:text-white"
              >
                Reset
              </button>
            )}
          </div>

          {/* A-Z Quick Directory Bar */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pt-1">
            <button
              type="button"
              onClick={() => {
                setQ("");
                if (sort === "TITLE_ROMAJI") setSort("TRENDING_DESC");
              }}
              className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                !q && sort !== "TITLE_ROMAJI"
                  ? "glass-pill-active text-white"
                  : "glass-pill text-zinc-300 hover:text-white"
              }`}
            >
              All
            </button>
            {ALPHA_BAR.map((letter) => {
              const active = q.toUpperCase() === letter;
              return (
                <button
                  key={letter}
                  type="button"
                  onClick={() => {
                    setQ(letter);
                    setSort("TITLE_ROMAJI");
                  }}
                  className={`shrink-0 rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                    active ? "glass-pill-active text-white" : "glass-pill text-zinc-300 hover:text-white"
                  }`}
                >
                  {letter}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <SlidersHorizontal className="h-4 w-4 shrink-0 text-zinc-400" />
          <button
            onClick={() => setGenre("")}
            className={`shrink-0 rounded-full px-3.5 py-1 text-xs font-medium transition ${
              genre === ""
                ? "glass-pill-active text-white"
                : "glass-pill text-zinc-300 hover:text-white"
            }`}
          >
            All Genres
          </button>
          {GENRES.map((g) => (
            <button
              key={g}
              onClick={() => setGenre(genre === g ? "" : g)}
              className={`shrink-0 rounded-full px-3.5 py-1 text-xs font-medium transition ${
                genre === g
                  ? "glass-pill-active text-white"
                  : "glass-pill text-zinc-300 hover:text-white"
              }`}
            >
              {g}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 18 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <div className="aspect-[2/3] animate-pulse rounded-xl bg-zinc-900" />
              <div className="h-4 w-2/3 animate-pulse rounded bg-zinc-900" />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-surface p-12 text-center text-zinc-400">
          No anime matched your filters.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {items.map((anime) => (
              <AnimeCard
                key={anime.id}
                anime={anime}
                onClick={() => navigate(`/watch/${anime.id}`)}
              />
            ))}
          </div>

          {hasNextPage && (
            <div className="flex justify-center pt-4">
              <button
                onClick={loadMore}
                disabled={loadingMore}
                className="flex items-center gap-2 rounded-xl border border-white/10 bg-surface px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10 disabled:opacity-50"
              >
                {loadingMore && <Loader2 className="h-4 w-4 animate-spin" />}
                Load More
              </button>
            </div>
          )}
          <AdSlot html={siteConfig.bannerFooterHtml || siteConfig.nativeHtml} />
        </>
      )}
    </div>
  );
}
