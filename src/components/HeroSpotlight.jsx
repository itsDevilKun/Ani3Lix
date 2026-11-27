import { useState, useEffect } from "react";
import { Play, Bookmark, Check, ChevronLeft, ChevronRight, Star, Tv } from "lucide-react";
import { pickTitle } from "../lib/api";
import { isInWatchlist, toggleWatchlist } from "../lib/storage";

function stripHtml(text = "") {
  return text.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

export default function HeroSpotlight({ items = [], onWatch }) {
  const featured = items.filter((a) => a.bannerImage || a.coverImage?.extraLarge).slice(0, 6);
  const [index, setIndex] = useState(0);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (featured.length <= 1) return;
    const timer = setInterval(() => {
      setIndex((prev) => (prev + 1) % featured.length);
    }, 7000);
    return () => clearInterval(timer);
  }, [featured.length]);

  if (!featured.length) return null;
  const anime = featured[index] || featured[0];
  const title = pickTitle(anime.title);
  const bg = anime.bannerImage || anime.coverImage?.extraLarge;
  const inList = isInWatchlist(anime.id);

  return (
    <section className="relative -mx-4 sm:mx-0 overflow-hidden sm:rounded-3xl sm:border sm:border-white/10 bg-surface">
      <div className="relative h-[280px] sm:h-[400px] lg:h-[460px] w-full">
        <img
          src={bg}
          alt={title}
          className="h-full w-full object-cover object-center transition-all duration-700"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-obsidian via-obsidian/75 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-obsidian via-obsidian/35 to-transparent" />

        <div className="absolute inset-0 flex flex-col justify-end p-4 sm:p-10 lg:p-12 max-w-3xl">
          <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[11px] sm:text-xs font-semibold">
            <span className="rounded-full bg-violet-600/90 px-2.5 py-0.5 text-white uppercase tracking-wider">
              #{index + 1} Spotlight
            </span>
            {anime.format && (
              <span className="flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-zinc-200 backdrop-blur-md">
                <Tv className="h-3 w-3" /> {anime.format}
              </span>
            )}
            {anime.averageScore && (
              <span className="flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-amber-300 backdrop-blur-md">
                <Star className="h-3 w-3 fill-amber-300" /> {anime.averageScore}%
              </span>
            )}
          </div>

          <h1 className="text-xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white line-clamp-2">
            {title}
          </h1>

          <p className="mt-1.5 hidden sm:line-clamp-2 text-sm text-zinc-300 max-w-2xl">
            {stripHtml(anime.description)}
          </p>

          <div className="mt-3.5 sm:mt-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button
                onClick={() => onWatch(anime.id)}
                className="flex items-center gap-2 rounded-full bg-violet-600 px-4 py-2 sm:px-6 sm:py-2.5 text-xs sm:text-sm font-bold text-white shadow-lg shadow-violet-950/60 transition hover:bg-violet-500 active:scale-[0.98]"
              >
                <Play className="h-3.5 w-3.5 sm:h-4 sm:w-4 fill-white" />
                Watch Now
              </button>

              <button
                onClick={() => {
                  toggleWatchlist(anime);
                  setTick((t) => t + 1);
                }}
                className="flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-2 sm:px-4 sm:py-2.5 text-xs sm:text-sm font-semibold text-white backdrop-blur-md transition hover:bg-white/20"
              >
                {inList ? <Check className="h-4 w-4 text-emerald-400" /> : <Bookmark className="h-4 w-4" />}
                <span className="hidden sm:inline">{inList ? "In Watchlist" : "Add to List"}</span>
              </button>
            </div>

            {featured.length > 1 && (
              <div className="flex sm:hidden items-center gap-1.5">
                {featured.map((_, idx) => (
                  <button
                    key={idx}
                    onClick={() => setIndex(idx)}
                    aria-label={`Slide ${idx + 1}`}
                    className={`h-1.5 rounded-full transition-all ${
                      idx === index ? "w-5 bg-violet-400" : "w-1.5 bg-white/30"
                    }`}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        {featured.length > 1 && (
          <div className="hidden sm:flex absolute bottom-5 right-6 items-center gap-2">
            <button
              onClick={() => setIndex((prev) => (prev - 1 + featured.length) % featured.length)}
              aria-label="Previous spotlight"
              className="rounded-full border border-white/15 bg-black/50 p-2 text-zinc-200 backdrop-blur-md transition hover:bg-white/15"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-1.5 px-1">
              {featured.map((_, idx) => (
                <button
                  key={idx}
                  onClick={() => setIndex(idx)}
                  aria-label={`Slide ${idx + 1}`}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === index ? "w-6 bg-violet-400" : "w-1.5 bg-white/30 hover:bg-white/60"
                  }`}
                />
              ))}
            </div>
            <button
              onClick={() => setIndex((prev) => (prev + 1) % featured.length)}
              aria-label="Next spotlight"
              className="rounded-full border border-white/15 bg-black/50 p-2 text-zinc-200 backdrop-blur-md transition hover:bg-white/15"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
