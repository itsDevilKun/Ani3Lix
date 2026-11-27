import { useState, useEffect } from "react";
import { Play, ChevronLeft, ChevronRight, Star, Tv } from "lucide-react";
import { pickTitle } from "../lib/api";

function stripHtml(text = "") {
  return text.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

export default function HeroSpotlight({ items = [], onWatch }) {
  const featured = items.filter((a) => a.bannerImage || a.coverImage?.extraLarge).slice(0, 6);
  const [index, setIndex] = useState(0);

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

  return (
    <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-zinc-950">
      <div className="relative h-[380px] sm:h-[440px] lg:h-[480px] w-full">
        <img
          src={bg}
          alt={title}
          className="h-full w-full object-cover object-center transition-all duration-700"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-obsidian via-obsidian/80 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-obsidian via-transparent to-obsidian/30" />

        <div className="absolute inset-0 flex flex-col justify-end p-6 sm:p-10 lg:p-12 max-w-3xl">
          <div className="mb-3 flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-white uppercase tracking-wider">
              #{index + 1} Trending
            </span>
            {anime.format && (
              <span className="flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-zinc-200 backdrop-blur-md">
                <Tv className="h-3 w-3" /> {anime.format}
              </span>
            )}
            {anime.averageScore && (
              <span className="flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-amber-300 backdrop-blur-md">
                <Star className="h-3 w-3 fill-amber-300" /> {anime.averageScore}%
              </span>
            )}
            {anime.seasonYear && (
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-zinc-300 backdrop-blur-md">
                {anime.seasonYear}
              </span>
            )}
          </div>

          <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white line-clamp-2">
            {title}
          </h1>

          {anime.genres?.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {anime.genres.slice(0, 4).map((g) => (
                <span
                  key={g}
                  className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-zinc-300"
                >
                  {g}
                </span>
              ))}
            </div>
          )}

          <p className="mt-3 line-clamp-2 sm:line-clamp-3 text-sm text-zinc-300 max-w-2xl">
            {stripHtml(anime.description)}
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              onClick={() => onWatch(anime.id)}
              className="flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-rose-950/50 transition hover:bg-rose-500 active:scale-[0.98]"
            >
              <Play className="h-4 w-4 fill-white" />
              Watch Now
            </button>
          </div>
        </div>

        {/* Carousel controls */}
        {featured.length > 1 && (
          <div className="absolute bottom-5 right-6 flex items-center gap-2">
            <button
              onClick={() => setIndex((prev) => (prev - 1 + featured.length) % featured.length)}
              aria-label="Previous spotlight"
              className="rounded-full border border-white/15 bg-black/50 p-2 text-zinc-200 backdrop-blur-md transition hover:bg-white/15"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="hidden sm:flex items-center gap-1.5 px-1">
              {featured.map((_, idx) => (
                <button
                  key={idx}
                  onClick={() => setIndex(idx)}
                  aria-label={`Slide ${idx + 1}`}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === index ? "w-6 bg-rose-500" : "w-1.5 bg-white/30 hover:bg-white/60"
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
