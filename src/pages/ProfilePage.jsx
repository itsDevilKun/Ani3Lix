import { useState } from "react";
import {
  User,
  Settings,
  Bookmark,
  Clock,
  Tv,
  Sparkles,
  Link2,
  RefreshCw,
  LogOut,
  Check,
  Edit3,
  ChevronRight,
  Play,
} from "lucide-react";
import {
  getWatchlist,
  getHistory,
  getTotalWatchedEpisodesCount,
  getLocalProfile,
  setLocalProfile,
  importBackupData,
} from "../lib/storage";
import {
  getAniListAuth,
  saveAniListAuth,
  fetchAniListViewer,
  fetchAniListWatchlist,
} from "../lib/anilistSync";
import { useSiteConfig } from "../lib/config";
import { pickTitle } from "../lib/api";

export default function ProfilePage({ navigate }) {
  const siteConfig = useSiteConfig();
  const [alAuth, setAlAuth] = useState(() => getAniListAuth());
  const [localProfile, setLocalProfileState] = useState(() => getLocalProfile());
  const [editing, setEditing] = useState(false);
  const [nameInput, setNameInput] = useState(localProfile.displayName);
  const [bioInput, setBioInput] = useState(localProfile.bio);

  const [showTokenBox, setShowTokenBox] = useState(false);
  const [tokenInput, setTokenInput] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");

  const [watchlist, setWatchlist] = useState(() => getWatchlist());
  const history = getHistory();
  const watchedEpsCount = getTotalWatchedEpisodesCount();
  const estHours = Math.round((watchedEpsCount * 24) / 60);

  function notify(msg) {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(""), 3500);
  }

  function handleSaveLocalProfile(e) {
    e.preventDefault();
    const updated = setLocalProfile({
      displayName: nameInput.trim() || "Otaku Guest",
      bio: bioInput.trim() || "Streaming anime on Ani3Lix",
    });
    setLocalProfileState(updated);
    setEditing(false);
    notify("Profile updated!");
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
      notify(`Connected as ${viewer.name}!`);
    } catch (err) {
      notify(err.message || "AniList auth failed");
    } finally {
      setSyncing(false);
    }
  }

  async function handlePullAniList() {
    if (!alAuth?.token || !alAuth?.viewer?.id) return;
    setSyncing(true);
    try {
      const alItems = await fetchAniListWatchlist(alAuth.token, alAuth.viewer.id);
      importBackupData({ watchlist: alItems });
      setWatchlist(getWatchlist());
      notify(`Synced ${alItems.length} anime from AniList!`);
    } catch (err) {
      notify(err.message || "Sync failed");
    } finally {
      setSyncing(false);
    }
  }

  function handleDisconnect() {
    saveAniListAuth(null);
    setAlAuth(null);
    notify("Disconnected AniList account");
  }

  const displayName = alAuth?.viewer?.name || localProfile.displayName;
  const avatarUrl = alAuth?.viewer?.avatar?.medium;

  return (
    <div className="space-y-6">
      {/* Profile Hero Card */}
      <section className="rounded-3xl glass-panel p-5 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={displayName}
                className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl object-cover ring-2 ring-violet-400/50 shadow-lg"
              />
            ) : (
              <div className="flex h-16 w-16 sm:h-20 sm:w-20 shrink-0 items-center justify-center rounded-2xl glass-pill-active text-2xl font-extrabold text-white shadow-lg">
                {displayName.slice(0, 2).toUpperCase()}
              </div>
            )}

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-xl sm:text-2xl font-extrabold text-white">
                  {displayName}
                </h1>
                {alAuth?.viewer ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                    <Check className="h-3 w-3" /> AniList Synced
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full glass-pill px-2.5 py-0.5 text-[11px] font-medium text-zinc-300">
                    <User className="h-3 w-3" /> Local Profile
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs sm:text-sm text-zinc-300 line-clamp-2">
                {alAuth?.viewer
                  ? "Episode progress auto-updates to AniList after 20s of playback."
                  : localProfile.bio}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!alAuth?.viewer && (
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full glass-pill px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:text-white"
              >
                <Edit3 className="h-3.5 w-3.5" />
                {editing ? "Cancel" : "Edit Profile"}
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate("/settings")}
              className="inline-flex items-center gap-1.5 rounded-full glass-pill-active px-4 py-2 text-xs font-semibold text-white"
            >
              <Settings className="h-3.5 w-3.5" />
              Settings
            </button>
          </div>
        </div>

        {editing && !alAuth?.viewer && (
          <form onSubmit={handleSaveLocalProfile} className="mt-5 grid gap-3 border-t border-white/10 pt-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Display Name
              </label>
              <input
                type="text"
                maxLength={32}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                className="w-full rounded-xl glass-pill px-3 py-2 text-sm text-white outline-none focus:border-violet-400"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Bio / Status
              </label>
              <input
                type="text"
                maxLength={80}
                value={bioInput}
                onChange={(e) => setBioInput(e.target.value)}
                className="w-full rounded-xl glass-pill px-3 py-2 text-sm text-white outline-none focus:border-violet-400"
              />
            </div>
            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                className="rounded-xl glass-pill-active px-4 py-2 text-xs font-semibold text-white"
              >
                Save Profile
              </button>
            </div>
          </form>
        )}

        {statusMsg && (
          <p className="mt-3 text-xs font-semibold text-violet-300">{statusMsg}</p>
        )}
      </section>

      {/* Stats Grid */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl glass-panel p-4">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Bookmark className="h-4 w-4 text-violet-400" />
            Watchlist
          </div>
          <p className="mt-1.5 text-2xl font-extrabold text-white">{watchlist.length}</p>
        </div>
        <div className="rounded-2xl glass-panel p-4">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Clock className="h-4 w-4 text-sky-400" />
            In History
          </div>
          <p className="mt-1.5 text-2xl font-extrabold text-white">{history.length}</p>
        </div>
        <div className="rounded-2xl glass-panel p-4">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Tv className="h-4 w-4 text-emerald-400" />
            Episodes Watched
          </div>
          <p className="mt-1.5 text-2xl font-extrabold text-white">{watchedEpsCount}</p>
        </div>
        <div className="rounded-2xl glass-panel p-4">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Sparkles className="h-4 w-4 text-amber-400" />
            Est. Watch Time
          </div>
          <p className="mt-1.5 text-2xl font-extrabold text-white">~{estHours}h</p>
        </div>
      </section>

      {/* AniList Account Sync */}
      <section className="rounded-2xl glass-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white">AniList Account Sync</h2>
            <p className="text-xs text-zinc-400">
              Sync your Watching & Planning list and auto-update episode progress.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {alAuth?.viewer ? (
              <>
                <button
                  type="button"
                  disabled={syncing}
                  onClick={handlePullAniList}
                  className="inline-flex items-center gap-1.5 rounded-full glass-pill-active px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
                  Sync Watchlist
                </button>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="inline-flex items-center gap-1.5 rounded-full glass-pill px-3.5 py-1.5 text-xs font-semibold text-zinc-300 hover:text-rose-300"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Disconnect
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleConnectOAuth}
                  className="inline-flex items-center gap-1.5 rounded-full glass-pill-active px-3.5 py-1.5 text-xs font-semibold text-white"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  Connect AniList
                </button>
                {siteConfig.anilistClientId && (
                  <button
                    type="button"
                    onClick={() => setShowTokenBox((v) => !v)}
                    className="rounded-full glass-pill px-3 py-1.5 text-xs text-zinc-300 hover:text-white"
                  >
                    Use Token
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {showTokenBox && !alAuth?.viewer && (
          <form onSubmit={handleSaveToken} className="flex flex-col sm:flex-row gap-2 pt-1">
            <input
              type="password"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="Paste AniList Access Token (or set ANILIST_CLIENT_ID in Railway)"
              className="flex-1 rounded-xl glass-pill px-3 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-violet-400"
            />
            <button
              type="submit"
              disabled={syncing}
              className="rounded-xl glass-pill-active px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              {syncing ? "Verifying..." : "Save Token"}
            </button>
          </form>
        )}
      </section>

      {/* Recent Activity */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-white">Recent Watch Activity</h2>
          <button
            type="button"
            onClick={() => navigate("/mylist")}
            className="inline-flex items-center gap-1 text-xs font-semibold text-violet-300 hover:text-white"
          >
            Open Watchlist & History <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {history.length === 0 ? (
          <div className="rounded-2xl glass-panel p-8 text-center text-xs text-zinc-400">
            No watch history yet. Start watching an anime to track your progress here!
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
            {history.slice(0, 6).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(`/watch/${item.id}?ep=${item.episodeNumber || 1}`)}
                className="group overflow-hidden rounded-2xl glass-card text-left transition hover:-translate-y-0.5"
              >
                <div className="relative aspect-[2/3] w-full overflow-hidden bg-zinc-900">
                  <img
                    src={item.coverImage?.extraLarge || item.coverImage?.large}
                    alt={pickTitle(item.title)}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent p-2.5">
                    <span className="inline-flex items-center gap-1 rounded-full glass-pill-active px-2 py-0.5 text-[10px] font-semibold text-white">
                      <Play className="h-2.5 w-2.5 fill-current" /> Ep {item.episodeNumber || 1}
                    </span>
                  </div>
                </div>
                <p className="truncate p-2 text-xs font-semibold text-zinc-100">
                  {pickTitle(item.title)}
                </p>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
