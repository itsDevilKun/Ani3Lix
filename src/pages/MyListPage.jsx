import { useRef, useState } from "react";
import { Bookmark, Clock, Trash2, Download, Upload, RefreshCw, LogOut, Link2 } from "lucide-react";
import {
  getWatchlist,
  getHistory,
  removeHistoryItem,
  clearHistory,
  exportBackupData,
  importBackupData,
} from "../lib/storage";
import { useSiteConfig } from "../lib/config";
import {
  getAniListAuth,
  saveAniListAuth,
  fetchAniListViewer,
  fetchAniListWatchlist,
} from "../lib/anilistSync";
import AnimeCard from "../components/AnimeCard";

export default function MyListPage({ navigate }) {
  const siteConfig = useSiteConfig();
  const [tab, setTab] = useState("watchlist");
  const [watchlist, setWatchlist] = useState(() => getWatchlist());
  const [history, setHistory] = useState(() => getHistory());
  const [backupMsg, setBackupMsg] = useState("");
  const [alAuth, setAlAuth] = useState(() => getAniListAuth());
  const [showTokenBox, setShowTokenBox] = useState(false);
  const [tokenInput, setTokenInput] = useState("");
  const [syncing, setSyncing] = useState(false);
  const fileInputRef = useRef(null);

  function handleExport() {
    const payload = exportBackupData();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ani3lix-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMsg("Backup exported!");
    setTimeout(() => setBackupMsg(""), 3000);
  }

  async function handleImport(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      importBackupData(JSON.parse(text));
      setWatchlist(getWatchlist());
      setHistory(getHistory());
      setBackupMsg("Backup restored!");
    } catch {
      setBackupMsg("Invalid backup JSON file");
    } finally {
      e.target.value = "";
      setTimeout(() => setBackupMsg(""), 3500);
    }
  }

  function handleConnectOAuth() {
    if (siteConfig.anilistClientId) {
      window.location.href = `https://anilist.co/api/v2/oauth/authorize?client_id=${encodeURIComponent(
        siteConfig.anilistClientId
      )}&response_type=token`;
    } else {
      setShowTokenBox((v) => !v);
    }
  }

  async function handleSaveToken(e) {
    e.preventDefault();
    const t = tokenInput.trim();
    if (!t) return;
    setSyncing(true);
    try {
      const viewer = await fetchAniListViewer(t);
      if (!viewer) throw new Error("Invalid token");
      const next = { token: t, viewer, connectedAt: Date.now() };
      saveAniListAuth(next);
      setAlAuth(next);
      setTokenInput("");
      setShowTokenBox(false);
      setBackupMsg(`Connected as ${viewer.name}!`);
    } catch (err) {
      setBackupMsg(err.message || "AniList auth failed");
    } finally {
      setSyncing(false);
      setTimeout(() => setBackupMsg(""), 3500);
    }
  }

  async function handlePullAniList() {
    if (!alAuth?.token || !alAuth?.viewer?.id) return;
    setSyncing(true);
    try {
      const alItems = await fetchAniListWatchlist(alAuth.token, alAuth.viewer.id);
      importBackupData({ watchlist: alItems });
      setWatchlist(getWatchlist());
      setBackupMsg(`Synced ${alItems.length} anime from AniList!`);
    } catch (err) {
      setBackupMsg(err.message || "Sync failed");
    } finally {
      setSyncing(false);
      setTimeout(() => setBackupMsg(""), 3500);
    }
  }

  return (
    <div className="space-y-6">
      {/* AniList Sync Card */}
      <div className="rounded-2xl glass-panel p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {alAuth?.viewer ? (
            <div className="flex items-center gap-3">
              {alAuth.viewer.avatar?.medium && (
                <img
                  src={alAuth.viewer.avatar.medium}
                  alt={alAuth.viewer.name}
                  className="h-9 w-9 rounded-full ring-1 ring-white/25"
                />
              )}
              <div>
                <p className="text-xs font-bold text-white">
                  Synced with AniList ({alAuth.viewer.name})
                </p>
                <p className="text-[11px] text-zinc-400">
                  Episode progress auto-updates after 20s of playback
                </p>
              </div>
            </div>
          ) : (
            <div>
              <p className="text-sm font-bold text-white">AniList Account Sync</p>
              <p className="text-xs text-zinc-400">
                Sync your Watching/Planning list and auto-update episode progress.
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {alAuth?.viewer ? (
              <>
                <button
                  onClick={handlePullAniList}
                  disabled={syncing}
                  className="flex items-center gap-1.5 rounded-full glass-pill-active px-3.5 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
                  Pull List
                </button>
                <button
                  onClick={() => {
                    saveAniListAuth(null);
                    setAlAuth(null);
                  }}
                  className="flex items-center gap-1 rounded-full glass-pill px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-white"
                >
                  <LogOut className="h-3.5 w-3.5" /> Disconnect
                </button>
              </>
            ) : (
              <button
                onClick={handleConnectOAuth}
                className="flex items-center gap-1.5 rounded-full glass-pill-active px-4 py-1.5 text-xs font-bold text-white"
              >
                <Link2 className="h-3.5 w-3.5" /> Connect AniList
              </button>
            )}
          </div>
        </div>

        {showTokenBox && !alAuth && (
          <form onSubmit={handleSaveToken} className="flex flex-col sm:flex-row gap-2 pt-1">
            <input
              type="password"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="Paste AniList Access Token (or set ANILIST_CLIENT_ID in Railway)..."
              className="flex-1 rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-violet-400"
            />
            <button
              type="submit"
              disabled={syncing}
              className="rounded-xl glass-pill-active px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              {syncing ? "Verifying..." : "Save Token"}
            </button>
          </form>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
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

        <div className="flex flex-wrap items-center gap-2">
          {backupMsg && (
            <span className="text-xs font-semibold text-emerald-400">{backupMsg}</span>
          )}
          <button
            onClick={handleExport}
            className="flex items-center gap-1.5 rounded-full glass-pill px-3 py-1.5 text-xs font-medium text-zinc-200 hover:text-white"
          >
            <Download className="h-3.5 w-3.5" /> Export
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 rounded-full glass-pill px-3 py-1.5 text-xs font-medium text-zinc-200 hover:text-white"
          >
            <Upload className="h-3.5 w-3.5" /> Import
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImport}
            className="hidden"
          />

          {tab === "history" && history.length > 0 && (
            <button
              onClick={() => {
                clearHistory();
                setHistory([]);
              }}
              className="flex items-center gap-1.5 rounded-full glass-pill px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-violet-300"
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear
            </button>
          )}
        </div>
      </div>

      {tab === "watchlist" ? (
        watchlist.length === 0 ? (
          <div className="rounded-2xl glass-panel p-12 text-center text-zinc-400">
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
        <div className="rounded-2xl glass-panel p-12 text-center text-zinc-400">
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
