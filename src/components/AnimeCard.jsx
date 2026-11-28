import { Play, Star } from "lucide-react";
import { pickTitle } from "../lib/api";

export default function AnimeCard({ anime, onClick, subtitle }) {
  const title = pickTitle(anime.title);
  const cover = anime.coverImage?.extraLarge || anime.coverImage?.large;

  return (
    <button
      onClick={onClick}
      className="group relative flex w-full flex-col text-left focus:outline-none"
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-2xl bg-surface border border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_8px_24px_rgba(0,0,0,0.45)] transition duration-300 group-hover:border-violet-400/60 group-hover:shadow-violet-950/40">
        {cover ? (
          <img
            src={cover}
            alt={title}
            loading="lazy"
            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-zinc-500">
            No Image
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-obsidian/90 via-transparent to-white/[0.04] opacity-85 transition group-hover:opacity-95" />

        <div className="absolute inset-0 flex items-center justify-center opacity-0 transition duration-300 group-hover:opacity-100">
          <div className="flex h-11 w-11 items-center justify-center rounded-full glass-pill-active text-white transition-transform group-hover:scale-110">
            <Play className="h-4 w-4 fill-white ml-0.5" />
          </div>
        </div>

        {anime.averageScore && (
          <div className="absolute right-2 top-2 flex items-center gap-0.5 rounded-full glass-pill px-2 py-0.5 text-[10px] font-semibold text-amber-300">
            <Star className="h-2.5 w-2.5 fill-amber-300" />
            {anime.averageScore}%
          </div>
        )}

        <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-1 text-[10px] font-medium text-zinc-100">
          <span className="truncate rounded-full glass-pill px-2 py-0.5">
            {subtitle ||
              (anime.nextAiringEpisode
                ? `Ep ${anime.nextAiringEpisode.episode - 1}`
                : anime.episodes
                ? `${anime.episodes} Eps`
                : anime.format || "TV")}
          </span>
          {anime.format && !subtitle && (
            <span className="rounded-full glass-pill px-2 py-0.5 text-[9px] font-bold uppercase text-violet-200">
              {anime.format}
            </span>
          )}
        </div>
      </div>

      <h3 className="mt-2 line-clamp-2 text-xs sm:text-sm font-semibold leading-snug text-zinc-100 transition-colors group-hover:text-violet-300">
        {title}
      </h3>
    </button>
  );
}
