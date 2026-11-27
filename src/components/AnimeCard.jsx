import { Play, Star } from "lucide-react";
import { pickTitle } from "../lib/api";

export default function AnimeCard({ anime, onClick, subtitle }) {
  const title = pickTitle(anime.title);
  const cover = anime.coverImage?.extraLarge || anime.coverImage?.large;

  return (
    <button
      onClick={onClick}
      className="group relative flex flex-col text-left focus:outline-none"
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-zinc-900 ring-1 ring-white/10 transition duration-300 group-hover:ring-rose-500/60 group-hover:shadow-xl group-hover:shadow-rose-950/30">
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

        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent opacity-80 transition group-hover:opacity-95" />

        {/* Hover play overlay */}
        <div className="absolute inset-0 flex items-center justify-center opacity-0 transition duration-300 group-hover:opacity-100">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-rose-600/95 text-white shadow-lg shadow-black/60 backdrop-blur-sm transition-transform group-hover:scale-110">
            <Play className="h-5 w-5 fill-white ml-0.5" />
          </div>
        </div>

        {/* Top badges */}
        <div className="absolute left-2 right-2 top-2 flex items-center justify-between gap-1">
          {anime.format && (
            <span className="rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-200 backdrop-blur-md">
              {anime.format}
            </span>
          )}
          {anime.averageScore && (
            <span className="flex items-center gap-0.5 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 backdrop-blur-md">
              <Star className="h-2.5 w-2.5 fill-amber-300" />
              {anime.averageScore}%
            </span>
          )}
        </div>

        {/* Bottom episode/status badge */}
        <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-1 text-[11px] font-medium text-zinc-200">
          <span className="truncate">
            {subtitle ||
              (anime.nextAiringEpisode
                ? `Ep ${anime.nextAiringEpisode.episode - 1} aired`
                : anime.episodes
                ? `${anime.episodes} Episodes`
                : anime.status === "RELEASING"
                ? "Airing"
                : "Movie / OVA")}
          </span>
        </div>
      </div>

      <h3 className="mt-2 line-clamp-2 text-sm font-semibold leading-snug text-zinc-100 transition-colors group-hover:text-rose-400">
        {title}
      </h3>
    </button>
  );
}
