import { useEffect, useMemo, useState } from "react";
import { Calendar, Clock, AlertTriangle, Play, Bookmark } from "lucide-react";
import { fetchSchedule, pickTitle } from "../lib/api";
import { getWatchlist } from "../lib/storage";

function formatDayKey(tsSec) {
  const d = new Date(tsSec * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

function formatDayLabel(dayKey) {
  const todayKey = formatDayKey(Math.floor(Date.now() / 1000));
  const tomorrowKey = formatDayKey(Math.floor(Date.now() / 1000) + 86400);
  if (dayKey === todayKey) return "Today";
  if (dayKey === tomorrowKey) return "Tomorrow";
  const [y, m, d] = dayKey.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function formatCountdown(airingAt) {
  const diff = airingAt - Math.floor(Date.now() / 1000);
  if (diff <= 0) return "Aired";
  const d = Math.floor(diff / 86400);
  const h = Math.floor((diff % 86400) / 3600);
  const m = Math.floor((diff % 3600) / 60);
  if (d > 0) return `in ${d}d ${h}h`;
  if (h > 0) return `in ${h}h ${m}m`;
  return `in ${m}m`;
}

export default function SchedulePage({ navigate }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedDay, setSelectedDay] = useState("");
  const [onlyWatchlist, setOnlyWatchlist] = useState(false);
  const watchlistIds = useMemo(
    () => new Set(getWatchlist().map((w) => Number(w.id))),
    []
  );

  useEffect(() => {
    fetchSchedule()
      .then((res) => {
        const list = res.schedules || [];
        setItems(list);
        if (list.length > 0) {
          const today = formatDayKey(Math.floor(Date.now() / 1000));
          const hasToday = list.some((s) => formatDayKey(s.airingAt) === today);
          setSelectedDay(hasToday ? today : formatDayKey(list[0].airingAt));
        }
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const days = useMemo(() => {
    const map = new Map();
    for (const s of items) {
      if (onlyWatchlist && !watchlistIds.has(Number(s.media?.id))) continue;
      const key = formatDayKey(s.airingAt);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(s);
    }
    return [...map.entries()];
  }, [items, onlyWatchlist, watchlistIds]);

  const activeItems = useMemo(() => {
    const found = days.find(([k]) => k === selectedDay);
    return found ? found[1] : days[0]?.[1] || [];
  }, [days, selectedDay]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-12 w-full animate-pulse rounded-2xl bg-surface" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 9 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-surface" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl glass-panel p-10 text-center">
        <AlertTriangle className="h-9 w-9 text-violet-400 mb-2" />
        <p className="text-sm font-bold text-white">Failed to load airing schedule</p>
        <p className="mt-1 text-xs text-zinc-400">{error}</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="flex items-center gap-2 text-lg sm:text-2xl font-extrabold text-white">
          <Calendar className="h-5 w-5 text-violet-400" />
          Airing Schedule
        </h1>
        {watchlistIds.size > 0 && (
          <button
            type="button"
            onClick={() => setOnlyWatchlist((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
              onlyWatchlist ? "glass-pill-active text-white" : "glass-pill text-zinc-300 hover:text-white"
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" />
            My Watchlist Only
          </button>
        )}
      </div>

      {/* Day Pills */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {days.map(([dayKey, list]) => {
          const active = dayKey === selectedDay;
          return (
            <button
              key={dayKey}
              onClick={() => setSelectedDay(dayKey)}
              className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition ${
                active ? "glass-pill-active text-white" : "glass-pill text-zinc-300"
              }`}
            >
              {formatDayLabel(dayKey)}{" "}
              <span className="ml-1 opacity-75">({list.length})</span>
            </button>
          );
        })}
      </div>

      {activeItems.length === 0 ? (
        <div className="rounded-2xl glass-panel p-10 text-center text-sm text-zinc-400">
          No scheduled episodes for this day.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {activeItems.map((entry) => {
            const media = entry.media;
            const timeStr = new Date(entry.airingAt * 1000).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            });
            const countdown = formatCountdown(entry.airingAt);
            const isAired = countdown === "Aired";

            return (
              <button
                key={entry.id}
                onClick={() => navigate(`/watch/${media.id}`)}
                className="group flex items-center gap-3.5 rounded-2xl glass-panel p-3 text-left transition hover:border-violet-400/50"
              >
                <img
                  src={media.coverImage?.large}
                  alt={pickTitle(media.title)}
                  loading="lazy"
                  className="h-20 w-14 shrink-0 rounded-xl object-cover bg-zinc-900"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="line-clamp-2 text-sm font-bold text-white group-hover:text-violet-300">
                    {pickTitle(media.title)}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-300">
                    <span className="rounded-full glass-pill px-2 py-0.5 font-semibold text-violet-300">
                      Ep {entry.episode}
                    </span>
                    <span className="flex items-center gap-1 text-zinc-400">
                      <Clock className="h-3 w-3" /> {timeStr}
                    </span>
                    <span
                      className={`font-semibold ${
                        isAired ? "text-emerald-400" : "text-amber-300"
                      }`}
                    >
                      {countdown}
                    </span>
                  </div>
                </div>
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full glass-pill text-zinc-300 group-hover:glass-pill-active group-hover:text-white">
                  <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
