import { useState } from "react";
import { Bookmark, Clock, Trash2 } from "lucide-react";
import { getWatchlist, getHistory, removeHistoryItem, clearHistory } from "../lib/storage";
import AnimeCard from "../components/AnimeCard";

export default function MyListPage({ navigate }) {
  const [tab, setTab] = useState("watchlist");
  const [watchlist] = useState(() => getWatchlist());
  const [history, setHistory] = useState(() => getHistory());

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setTab("watchlist")}
            className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition ${
              tab === "watchlist"
                ? "glass-pill-active text-white"
                : "glass-pill text-zinc-300 hover:text-white"
            }`}
          >
            <Bookmark className="h-4 w-4" />
            Watchlist ({watchlist.length})
          </button>
          <button
            onClick={() => setTab("history")}
            className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition ${
              tab === "history"
                ? "glass-pill-active text-white"
                : "glass-pill text-zinc-300 hover:text-white"
            }`}
          >
            <Clock className="h-4 w-4" />
            History ({history.length})
          </button>
        </div>

        {tab === "history" && history.length > 0 && (
          <button
            onClick={() => {
              clearHistory();
              setHistory([]);
            }}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-violet-600/20 hover:text-violet-300"
          >
            <Trash2 className="h-3.5 w-3.5" /> Clear History
          </button>
        )}
      </div>

      {tab === "watchlist" ? (
        watchlist.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-surface p-12 text-center text-zinc-400">
            Your watchlist is empty. Open any anime and click "Add to List" to save it here.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {watchlist.map((item) => (
              <AnimeCard
                key={item.id}
                anime={item}
                onClick={() => navigate(`/watch/${item.id}`)}
              />
            ))}
          </div>
        )
      ) : history.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-surface p-12 text-center text-zinc-400">
          No watch history yet. Start watching an episode and your progress will be saved here.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {history.map((item) => (
            <div key={item.id} className="relative group">
              <AnimeCard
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
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setHistory(removeHistoryItem(item.id));
                }}
                title="Remove from history"
                className="absolute right-2 top-2 z-10 rounded-full bg-black/75 p-1.5 text-zinc-300 opacity-0 transition group-hover:opacity-100 hover:bg-violet-600 hover:text-white"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
