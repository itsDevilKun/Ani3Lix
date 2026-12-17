import { useRef, useState } from "react";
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
  Download,
  Upload,
  Trash2,
  Cloud,
  ListPlus,
  Plus,
  Share2,
  Camera,
} from "lucide-react";
import {
  WATCHLIST_STATUSES,
  getWatchlist,
  setWatchlistStatus,
  getHistory,
  removeHistoryItem,
  clearHistory,
  getTotalWatchedEpisodesCount,
  getLocalProfile,
  setLocalProfile,
  exportBackupData,
  importBackupData,
  getPlaylists,
  createPlaylist,
  deletePlaylist,
  toggleAnimeInPlaylist,
} from "../lib/storage";
import { getTelegramUser } from "../lib/telegram";
import {
  getAniListAuth,
  saveAniListAuth,
  fetchAniListViewer,
  fetchAniListWatchlist,
  pushAllWatchedToAniList,
} from "../lib/anilistSync";
import { useSiteConfig } from "../lib/config";
import {
  getCloudAuth,
  saveCloudAuth,
  registerCloudAccount,
  loginCloudAccount,
  pullCloudSync,
  pushCloudSyncNow,
} from "../lib/cloudSync";
import AnimeCard from "../components/AnimeCard";

export default function ProfilePage({ navigate, initialTab = "watchlist" }) {
  const siteConfig = useSiteConfig();
  const [alAuth, setAlAuth] = useState(() => getAniListAuth());
  const [cloudAuth, setCloudAuth] = useState(() => getCloudAuth());
  const [cloudMode, setCloudMode] = useState("login");
  const [cloudUser, setCloudUser] = useState("");
  const [cloudPass, setCloudPass] = useState("");
  const [cloudBusy, setCloudBusy] = useState(false);
  const [localProfile, setLocalProfileState] = useState(() => getLocalProfile());
  const [editing, setEditing] = useState(false);
  const [nameInput, setNameInput] = useState(localProfile.displayName);
  const [bioInput, setBioInput] = useState(localProfile.bio);
  const [avatarInput, setAvatarInput] = useState(localProfile.avatarUrl || "");

  const [tab, setTab] = useState(initialTab);
  const [statusFilter, setStatusFilter] = useState("all");
  const [watchlist, setWatchlist] = useState(() => getWatchlist());
  const [history, setHistory] = useState(() => getHistory());
  const [playlists, setPlaylists] = useState(() => getPlaylists());
  const [newPlaylistName, setNewPlaylistName] = useState("");

  const [showTokenBox, setShowTokenBox] = useState(false);
  const [tokenInput, setTokenInput] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [pushProgress, setPushProgress] = useState(null);
  const [statusMsg, setStatusMsg] = useState("");
  const fileInputRef = useRef(null);
  const avatarFileRef = useRef(null);

  const watchedEpsCount = getTotalWatchedEpisodesCount();
  const estHours = Math.round((watchedEpsCount * 24) / 60);

  function notify(msg) {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(""), 3500);
  }

  function handleSaveLocalProfile(e) {
    e.preventDefault();
    const cleanAvatar = avatarInput.trim();
    const safeAvatar =
      !cleanAvatar ||
      cleanAvatar.startsWith("data:image/") ||
      cleanAvatar.startsWith("https://") ||
      cleanAvatar.startsWith("http://")
        ? cleanAvatar
        : localProfile.avatarUrl || "";
    const updated = setLocalProfile({
      displayName: nameInput.trim() || "Otaku Guest",
      bio: bioInput.trim() || "Streaming anime on Ani3Lix",
      avatarUrl: safeAvatar,
    });
    setLocalProfileState(updated);
    setEditing(false);
    notify("Profile updated!");
  }

  function handleAvatarFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      notify("Please select an image file");
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 256;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
        setAvatarInput(dataUrl);
        const updated = setLocalProfile({ avatarUrl: dataUrl });
        setLocalProfileState(updated);
        notify("Profile picture updated!");
      };
      img.onerror = () => notify("Could not read image");
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
    e.target.value = "";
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

  async function handlePushAllAniList() {
    if (!alAuth?.token) return;
    setSyncing(true);
    setPushProgress({ done: 0, total: 0, title: "" });
    try {
      const res = await pushAllWatchedToAniList((p) => setPushProgress(p));
      if (res.total === 0) {
        notify("No watched episodes found to push.");
      } else if (res.failed > 0) {
        notify(`Pushed ${res.synced}/${res.total} anime to AniList (${res.failed} failed).`);
      } else {
        notify(`Pushed watched episodes for ${res.synced} anime to AniList!`);
      }
    } catch (err) {
      notify(err.message || "Push to AniList failed");
    } finally {
      setSyncing(false);
      setPushProgress(null);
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

  async function handlePushAllAniList() {
    if (!alAuth?.token) return;
    setSyncing(true);
    setPushProgress({ done: 0, total: 0, title: "" });
    try {
      const res = await pushAllWatchedToAniList((p) => setPushProgress(p));
      if (res.total === 0) {
        notify("No watched episodes found to push.");
      } else if (res.failed > 0) {
        notify(`Pushed ${res.synced}/${res.total} anime to AniList (${res.failed} failed).`);
      } else {
        notify(`Pushed watched episodes for ${res.synced} anime to AniList!`);
      }
    } catch (err) {
      notify(err.message || "Push to AniList failed");
    } finally {
      setSyncing(false);
      setPushProgress(null);
    }
  }

  function handleDisconnect() {
    saveAniListAuth(null);
    setAlAuth(null);
    notify("Disconnected AniList account");
  }

  function handleExport() {
    const payload = exportBackupData();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ani3lix-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify("Backup exported!");
  }

  async function handleImport(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      importBackupData(JSON.parse(text));
      setWatchlist(getWatchlist());
      setHistory(getHistory());
      notify("Backup restored!");
    } catch {
      notify("Invalid backup JSON file");
    } finally {
      e.target.value = "";
    }
  }

  const tgUser = getTelegramUser();
  const displayName = alAuth?.viewer?.name || tgUser?.name || localProfile.displayName;
  const avatarUrl = localProfile.avatarUrl || alAuth?.viewer?.avatar?.medium || tgUser?.photoUrl || "";
  const filteredWatchlist =
    statusFilter === "all"
      ? watchlist
      : watchlist.filter((item) => (item.listStatus || "watching") === statusFilter);

  return (
    <div className="space-y-6">
      {/* Profile Hero Card */}
      <section className="rounded-3xl glass-panel p-5 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              title="Change Profile Picture"
              className="relative group shrink-0 rounded-2xl focus:outline-none"
            >
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={displayName}
                  className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl object-cover ring-2 ring-violet-400/50 shadow-lg transition group-hover:brightness-75"
                />
              ) : (
                <div className="flex h-16 w-16 sm:h-20 sm:w-20 shrink-0 items-center justify-center rounded-2xl glass-pill-active text-2xl font-extrabold text-white shadow-lg transition group-hover:brightness-75">
                  {displayName.slice(0, 2).toUpperCase()}
                </div>
              )}
              <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full glass-pill-active border border-white/25 text-white shadow-md">
                <Camera className="h-3 w-3" />
              </span>
            </button>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-xl sm:text-2xl font-extrabold text-white">
                  {displayName}
                </h1>
                {alAuth?.viewer ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                    <Check className="h-3 w-3" /> AniList Synced
                  </span>
                ) : tgUser ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/20 border border-sky-400/30 px-2.5 py-0.5 text-[11px] font-semibold text-sky-300">
                    <User className="h-3 w-3" /> Telegram{tgUser.username ? ` @${tgUser.username}` : ""}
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
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full glass-pill px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:text-white"
            >
              <Edit3 className="h-3.5 w-3.5" />
              {editing ? "Cancel" : alAuth?.viewer ? "Change Avatar" : "Edit Profile"}
            </button>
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

        {editing && (
          <form onSubmit={handleSaveLocalProfile} className="mt-5 grid gap-3 border-t border-white/10 pt-4 sm:grid-cols-2">
            {!alAuth?.viewer && (
              <>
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
              </>
            )}

            <div className="sm:col-span-2 space-y-2">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Profile Picture (Upload Image or Paste URL)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={avatarFileRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => avatarFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl glass-pill px-3 py-2 text-xs font-semibold text-white hover:brightness-110"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload Photo
                </button>
                <input
                  type="url"
                  value={avatarInput.startsWith("data:") ? "" : avatarInput}
                  onChange={(e) => setAvatarInput(e.target.value)}
                  placeholder={avatarInput.startsWith("data:") ? "Uploaded custom photo (paste URL to replace)" : "https://example.com/avatar.jpg"}
                  className="min-w-[200px] flex-1 rounded-xl glass-pill px-3 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-violet-400"
                />
                {(localProfile.avatarUrl || avatarInput) && (
                  <button
                    type="button"
                    onClick={() => {
                      setAvatarInput("");
                      const updated = setLocalProfile({ avatarUrl: "" });
                      setLocalProfileState(updated);
                      notify("Reset to default avatar");
                    }}
                    className="rounded-xl glass-pill px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/15"
                  >
                    Reset
                  </button>
                )}
              </div>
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

      {/* Ani3Lix Cloud Account Sync */}
      <section className="rounded-2xl glass-panel p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Cloud className="h-5 w-5 text-violet-400 shrink-0" />
            <div>
              <h2 className="text-sm sm:text-base font-bold text-white">
                Ani3Lix Cloud Account
              </h2>
              <p className="text-xs text-zinc-400">
                {cloudAuth?.user
                  ? `Signed in as @${cloudAuth.user.username} • Auto-syncing across devices`
                  : "Save your Watchlist, History & Watched Episodes online across devices."}
              </p>
            </div>
          </div>

          {cloudAuth?.user && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={cloudBusy}
                onClick={async () => {
                  setCloudBusy(true);
                  try {
                    await pushCloudSyncNow();
                    await pullCloudSync();
                    setWatchlist(getWatchlist());
                    setHistory(getHistory());
                    notify("Cloud data synced!");
                  } catch (err) {
                    notify(err.message || "Cloud sync failed");
                  } finally {
                    setCloudBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-full glass-pill-active px-3.5 py-1.5 text-xs font-bold text-white disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${cloudBusy ? "animate-spin" : ""}`} />
                Sync Now
              </button>
              <button
                type="button"
                onClick={() => {
                  saveCloudAuth(null);
                  setCloudAuth(null);
                  notify("Signed out of Cloud Account");
                }}
                className="inline-flex items-center gap-1 rounded-full glass-pill px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-rose-300"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          )}
        </div>

        {!cloudAuth?.user && (
          siteConfig.cloudEnabled ? (
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center gap-1.5">
                {[
                  { id: "login", label: "Sign In" },
                  { id: "register", label: "Create Account" },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setCloudMode(m.id)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                      cloudMode === m.id ? "glass-pill-active text-white" : "glass-pill text-zinc-300"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setCloudBusy(true);
                  try {
                    const auth =
                      cloudMode === "register"
                        ? await registerCloudAccount(cloudUser.trim(), cloudPass)
                        : await loginCloudAccount(cloudUser.trim(), cloudPass);
                    setCloudAuth(auth);
                    setWatchlist(getWatchlist());
                    setHistory(getHistory());
                    setCloudPass("");
                    notify(
                      cloudMode === "register"
                        ? `Account @${auth.user.username} created!`
                        : `Welcome back, @${auth.user.username}!`
                    );
                  } catch (err) {
                    notify(err.message || "Authentication failed");
                  } finally {
                    setCloudBusy(false);
                  }
                }}
                className="grid gap-2 sm:grid-cols-3"
              >
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={24}
                  value={cloudUser}
                  onChange={(e) => setCloudUser(e.target.value)}
                  placeholder="Username (3-24 chars)"
                  className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-violet-400"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={cloudPass}
                  onChange={(e) => setCloudPass(e.target.value)}
                  placeholder="Password (min 6 chars)"
                  className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-violet-400"
                />
                <button
                  type="submit"
                  disabled={cloudBusy}
                  className="rounded-xl glass-pill-active px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {cloudBusy ? "Please wait..." : cloudMode === "register" ? "Create & Sync" : "Sign In"}
                </button>
              </form>
            </div>
          ) : (
            <p className="text-[11px] text-zinc-400">
              Add <code className="text-violet-300">UPSTASH_REDIS_REST_URL</code> &{" "}
              <code className="text-violet-300">UPSTASH_REDIS_REST_TOKEN</code> in Railway Variables
              (free at upstash.com) to enable Cloud Accounts & Persistent Cache.
            </p>
          )
        )}
      </section>

      {/* AniList Account Sync */}
      <section className="rounded-2xl glass-panel p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-white">AniList Account Sync</h2>
            <p className="text-xs text-zinc-400">
              Sync your Watching/Planning list and auto-update episode progress.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {alAuth?.viewer ? (
              <>
                <button
                  type="button"
                  disabled={syncing}
                  onClick={handlePullAniList}
                  className="inline-flex items-center gap-1.5 rounded-full glass-pill-active px-3.5 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing && !pushProgress ? "animate-spin" : ""}`} />
                  Pull List
                </button>
                <button
                  type="button"
                  disabled={syncing}
                  onClick={handlePushAllAniList}
                  title="Push all locally watched episodes to AniList"
                  className="inline-flex items-center gap-1.5 rounded-full glass-pill px-3.5 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
                >
                  <Upload className={`h-3.5 w-3.5 ${pushProgress ? "animate-pulse" : ""}`} />
                  {pushProgress && pushProgress.total > 0
                    ? `Pushing ${pushProgress.done}/${pushProgress.total}...`
                    : "Push Watched"}
                </button>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="inline-flex items-center gap-1 rounded-full glass-pill px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-rose-300"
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
                  className="inline-flex items-center gap-1.5 rounded-full glass-pill-active px-4 py-1.5 text-xs font-bold text-white"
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
      </section>

      {/* Watchlist & History Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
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
            type="button"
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
          <button
            type="button"
            onClick={() => setTab("playlists")}
            className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition ${
              tab === "playlists"
                ? "glass-pill-active text-white"
                : "glass-pill text-zinc-300 hover:text-white"
            }`}
          >
            <ListPlus className="h-4 w-4" />
            Playlists ({playlists.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {statusMsg && (
            <span className="text-xs font-semibold text-emerald-400">{statusMsg}</span>
          )}
          <button
            type="button"
            onClick={handleExport}
            className="flex items-center gap-1.5 rounded-full glass-pill px-3 py-1.5 text-xs font-medium text-zinc-200 hover:text-white"
          >
            <Download className="h-3.5 w-3.5" /> Export
          </button>
          <button
            type="button"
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
              type="button"
              onClick={() => {
                clearHistory();
                setHistory([]);
                notify("History cleared");
              }}
              className="flex items-center gap-1.5 rounded-full glass-pill px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear
            </button>
          )}
        </div>
      </div>

      {/* Watchlist / History Grid */}
      {tab === "watchlist" ? (
        watchlist.length === 0 ? (
          <div className="rounded-2xl glass-panel p-12 text-center text-zinc-400">
            Your watchlist is empty. Open any anime and click "Add to List" to save it here.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setStatusFilter("all")}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  statusFilter === "all" ? "glass-pill-active text-white" : "glass-pill text-zinc-300 hover:text-white"
                }`}
              >
                All ({watchlist.length})
              </button>
              {WATCHLIST_STATUSES.map((st) => {
                const count = watchlist.filter((i) => (i.listStatus || "watching") === st.id).length;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStatusFilter(st.id)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                      statusFilter === st.id
                        ? "glass-pill-active text-white"
                        : "glass-pill text-zinc-300 hover:text-white"
                    }`}
                  >
                    {st.label} ({count})
                  </button>
                );
              })}
            </div>

            {filteredWatchlist.length === 0 ? (
              <div className="rounded-2xl glass-panel p-10 text-center text-xs text-zinc-400">
                No anime in this category yet.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {filteredWatchlist.map((item) => {
                  const curSt = item.listStatus || "watching";
                  const curLabel = WATCHLIST_STATUSES.find((s) => s.id === curSt)?.label || "Watching";
                  return (
                    <div key={item.id} className="space-y-1.5">
                      <AnimeCard
                        anime={item}
                        subtitle={curLabel}
                        onClick={() => navigate(`/watch/${item.id}`)}
                      />
                      <select
                        value={curSt}
                        onChange={(e) => {
                          setWatchlist(setWatchlistStatus(item, e.target.value));
                          notify("List category updated");
                        }}
                        aria-label={`Status for ${item.title?.english || item.title?.romaji || "anime"}`}
                        className="w-full rounded-xl border border-white/15 bg-black/60 px-2 py-1 text-[11px] font-medium text-zinc-200 outline-none focus:border-violet-400"
                      >
                        {WATCHLIST_STATUSES.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )
      ) : tab === "playlists" ? (
        <div className="space-y-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newPlaylistName.trim()) return;
              setPlaylists(createPlaylist(newPlaylistName));
              setNewPlaylistName("");
              notify("Playlist created");
            }}
            className="flex items-center gap-2 max-w-md"
          >
            <input
              type="text"
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
              maxLength={40}
              placeholder="Create a new playlist (e.g. Weekend Binge)..."
              className="min-w-0 flex-1 rounded-full border border-white/15 bg-black/40 px-4 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-violet-400"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-full glass-pill-active px-4 py-2 text-xs font-bold text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Create
            </button>
          </form>

          {playlists.length === 0 ? (
            <div className="rounded-2xl glass-panel p-12 text-center text-zinc-400">
              No playlists yet. Create one above or click &quot;Playlist&quot; on any anime page!
            </div>
          ) : (
            <div className="space-y-6">
              {playlists.map((pl) => (
                <div key={pl.id} className="rounded-3xl glass-panel p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-white">{pl.name}</h3>
                      <p className="text-xs text-zinc-400">
                        {(pl.items || []).length} anime
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          if (!pl.items?.length) {
                            notify("Add at least 1 anime before sharing");
                            return;
                          }
                          try {
                            const headers = { "Content-Type": "application/json" };
                            if (cloudAuth?.token) headers.Authorization = `Bearer ${cloudAuth.token}`;
                            const res = await fetch("/api/playlists", {
                              method: "POST",
                              headers,
                              body: JSON.stringify({
                                name: pl.name,
                                items: pl.items,
                                author: profile?.displayName || "Ani3Lix User",
                              }),
                            });
                            const json = await res.json().catch(() => ({}));
                            if (!res.ok || !json.id) {
                              throw new Error(json.error || "Could not create share link");
                            }
                            const shareUrl = `${window.location.origin}/playlist/${json.id}`;
                            await navigator.clipboard?.writeText(shareUrl).catch(() => {});
                            notify("Public playlist link copied!");
                          } catch (err) {
                            notify(err.message || "Share failed");
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-full glass-pill px-3 py-1 text-xs font-medium text-violet-300 hover:text-white"
                      >
                        <Share2 className="h-3.5 w-3.5" /> Share
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPlaylists(deletePlaylist(pl.id));
                          notify("Playlist deleted");
                        }}
                        className="inline-flex items-center gap-1 rounded-full glass-pill px-3 py-1 text-xs font-medium text-zinc-300 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </button>
                    </div>
                  </div>

                  {(!pl.items || pl.items.length === 0) ? (
                    <p className="text-xs text-zinc-500">
                      Empty playlist — add anime from any Watch Page!
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                      {pl.items.map((item) => (
                        <div key={item.id} className="relative group">
                          <AnimeCard
                            anime={item}
                            onClick={() => navigate(`/watch/${item.id}`)}
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPlaylists(toggleAnimeInPlaylist(pl.id, item));
                            }}
                            title="Remove from playlist"
                            className="absolute right-2 top-2 z-10 rounded-full bg-black/75 p-1.5 text-zinc-300 opacity-0 transition group-hover:opacity-100 hover:bg-rose-600 hover:text-white"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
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
                type="button"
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
