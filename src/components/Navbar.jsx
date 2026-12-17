import { useState, useEffect, useRef } from "react";
import { Search, Flame, Compass, Play, X, Calendar, Bell, User, Settings, Sparkles } from "lucide-react";
import { searchAnime, fetchSchedule, pickTitle } from "../lib/api";
import { getAniListAuth } from "../lib/anilistSync";
import { getHistory, getWatchlist, getLocalProfile } from "../lib/storage";
import { getTelegramUser } from "../lib/telegram";

const RECENT_SEARCHES_KEY = "ani3lix_recent_searches_v1";
const QUICK_GENRES = ["Action", "Romance", "Fantasy", "Sci-Fi", "Comedy", "Thriller"];

function readRecentSearches() {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_SEARCHES_KEY) || "[]");
    return Array.isArray(raw) ? raw.slice(0, 6) : [];
  } catch {
    return [];
  }
}

function saveRecentSearch(term) {
  const clean = String(term || "").trim();
  if (clean.length < 2) return readRecentSearches();
  const next = [clean, ...readRecentSearches().filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
  try {
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export default function Navbar({ route, navigate, hasUnseenUpdate, onOpenUpdates }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [openDropdown, setOpenDropdown] = useState(false);
  const [openNotif, setOpenNotif] = useState(false);
  const [alerts, setAlerts] = useState([]);
  const [alertsSeenAt, setAlertsSeenAt] = useState(() => {
    try { return Number(localStorage.getItem("ani3lix_alerts_seen_v1") || 0); } catch { return 0; }
  });
  const [recentSearches, setRecentSearches] = useState(() => readRecentSearches());
  const [localAvatar, setLocalAvatar] = useState(() => getLocalProfile().avatarUrl || "");
  const boxRef = useRef(null);
  const notifRef = useRef(null);

  useEffect(() => {
    function handleOutside(e) {
      if (boxRef.current && !boxRef.current.contains(e.target)) {
        setOpenDropdown(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setOpenNotif(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  useEffect(() => {
    const syncAvatar = () => setLocalAvatar(getLocalProfile().avatarUrl || "");
    window.addEventListener("ani3lix:storage-changed", syncAvatar);
    return () => window.removeEventListener("ani3lix:storage-changed", syncAvatar);
  }, []);

  useEffect(() => {
    const loadAlerts = () => {
      const watchIds = new Set([
        ...getWatchlist().map((w) => Number(w.id)),
        ...getHistory().slice(0, 15).map((h) => Number(h.id)),
      ]);
      if (watchIds.size === 0) {
        setAlerts([]);
        return;
      }
      fetchSchedule()
        .then((res) => {
          const nowSec = Math.floor(Date.now() / 1000);
          const list = (res?.schedules || [])
            .filter((s) => watchIds.has(Number(s.media?.id)))
            .filter((s) => s.airingAt >= nowSec - 86400 && s.airingAt <= nowSec + 86400)
            .slice(0, 8);
          setAlerts(list);
        })
        .catch(() => {});
    };
    loadAlerts();
    window.addEventListener("ani3lix:storage-changed", loadAlerts);
    return () => window.removeEventListener("ani3lix:storage-changed", loadAlerts);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const data = await searchAnime({ q: trimmed, perPage: 6 });
        setResults(data.media || []);
        setOpenDropdown(true);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 260);
    return () => clearTimeout(timer);
  }, [query]);

  function handleSubmit(e) {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    setRecentSearches(saveRecentSearch(trimmed));
    setOpenDropdown(false);
    navigate(`/browse?q=${encodeURIComponent(trimmed)}`);
  }

  const navItems = [
    { path: "/", label: "Home", icon: Flame },
    { path: "/browse", label: "Catalog", icon: Compass },
    { path: "/schedule", label: "Schedule", icon: Calendar },
    { path: "/profile", label: "Profile", icon: User },
  ];
  const alAuth = getAniListAuth();
  const tgUser = getTelegramUser();
  const avatarUrl = localAvatar || alAuth?.viewer?.avatar?.medium || tgUser?.photoUrl || "";

  return (
    <>
      <header className="sticky top-0 z-50 border-b border-white/10 glass-bar">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-3 sm:h-16 sm:px-6">
          <div className="flex items-center gap-6">
            <button
              onClick={() => navigate("/")}
              className="flex items-center gap-2 text-left group shrink-0"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-xl glass-pill-active transition-transform group-hover:scale-105">
                <Play className="h-3.5 w-3.5 fill-white text-white ml-0.5" />
              </div>
              <span className="text-base sm:text-lg font-extrabold tracking-tight text-white">
                Ani3<span className="text-violet-300">Lix</span>
              </span>
            </button>

            <nav className="hidden md:flex items-center gap-1.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isProfile = item.path === "/profile";
                const active = route === item.path || (isProfile && route === "/mylist");
                return (
                  <button
                    key={item.path}
                    onClick={() => navigate(item.path)}
                    className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
                      active
                        ? "glass-pill-active text-white"
                        : "text-zinc-300 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {isProfile && avatarUrl ? (
                      <img
                        src={avatarUrl}
                        alt="Profile"
                        className="h-4 w-4 rounded-full object-cover ring-1 ring-white/40"
                      />
                    ) : (
                      <Icon className="h-4 w-4" />
                    )}
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2 flex-1 justify-end max-w-sm" ref={boxRef}>
            <form onSubmit={handleSubmit} className="relative w-full">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-300" />
              <input
                type="text"
                value={query}
                onFocus={() => setOpenDropdown(true)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setOpenDropdown(true);
                }}
                placeholder="Search anime..."
                className="w-full rounded-full glass-pill py-1.5 sm:py-2 pl-9 pr-8 text-sm text-white placeholder-zinc-400 outline-none transition focus:border-violet-400/70"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setResults([]);
                    setOpenDropdown(false);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-300 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}

              {openDropdown && (
                <div className="fixed left-3 right-3 top-16 sm:absolute sm:left-0 sm:right-0 sm:top-full sm:mt-2 overflow-hidden rounded-2xl glass-menu shadow-2xl z-50">
                  {query.trim().length < 2 ? (
                    <div className="p-3.5 space-y-3">
                      {recentSearches.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                            <span>Recent Searches</span>
                            <button
                              type="button"
                              onClick={() => {
                                try { localStorage.removeItem(RECENT_SEARCHES_KEY); } catch {}
                                setRecentSearches([]);
                              }}
                              className="text-zinc-400 hover:text-white"
                            >
                              Clear
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {recentSearches.map((term) => (
                              <button
                                key={term}
                                type="button"
                                onClick={() => {
                                  setOpenDropdown(false);
                                  setQuery("");
                                  navigate(`/browse?q=${encodeURIComponent(term)}`);
                                }}
                                className="rounded-full glass-pill px-2.5 py-1 text-xs text-zinc-200 hover:text-white"
                              >
                                {term}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      <div className="space-y-1.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                          Popular Genres
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {QUICK_GENRES.map((g) => (
                            <button
                              key={g}
                              type="button"
                              onClick={() => {
                                setOpenDropdown(false);
                                navigate(`/browse?genre=${encodeURIComponent(g)}`);
                              }}
                              className="rounded-full glass-pill px-2.5 py-1 text-xs font-medium text-violet-200 hover:text-white"
                            >
                              {g}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : searching ? (
                    <div className="p-4 text-center text-xs text-zinc-300">Searching...</div>
                  ) : results.length === 0 ? (
                    <div className="p-4 text-center text-xs text-zinc-300">No results found</div>
                  ) : (
                    <div className="divide-y divide-white/10 max-h-[70vh] overflow-y-auto">
                      {results.map((anime) => (
                        <button
                          key={anime.id}
                          type="button"
                          onClick={() => {
                            setRecentSearches(saveRecentSearch(query.trim()));
                            setOpenDropdown(false);
                            setQuery("");
                            navigate(`/watch/${anime.id}`);
                          }}
                          className="flex w-full items-center gap-3 p-2.5 text-left transition hover:bg-white/10"
                        >
                          <img
                            src={anime.coverImage?.large}
                            alt={pickTitle(anime.title)}
                            className="h-12 w-9 rounded-md object-cover bg-zinc-800 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-white">
                              {pickTitle(anime.title)}
                            </p>
                            <p className="text-xs text-zinc-300">
                              {anime.format || "TV"} • {anime.seasonYear || "—"}
                              {anime.episodes ? ` • ${anime.episodes} eps` : ""}
                            </p>
                          </div>
                          {anime.averageScore && (
                            <span className="rounded-full glass-pill px-2 py-0.5 text-xs font-semibold text-violet-200">
                              {anime.averageScore}%
                            </span>
                          )}
                        </button>
                      ))}
                      <button
                        type="submit"
                        className="block w-full bg-white/[0.06] py-2.5 text-center text-xs font-semibold text-violet-300 hover:bg-white/15"
                      >
                        View all results for "{query}"
                      </button>
                    </div>
                  )}
                </div>
              )}
            </form>

            {/* Release Alerts & What's New Bell */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setOpenNotif((v) => {
                    const next = !v;
                    if (next) {
                      const now = Date.now();
                      setAlertsSeenAt(now);
                      try { localStorage.setItem("ani3lix_alerts_seen_v1", String(now)); } catch {}
                    }
                    return next;
                  });
                }}
                aria-label="Notifications"
                title="Release Alerts & Updates"
                className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition ${
                  openNotif ? "glass-pill-active text-white" : "glass-pill text-zinc-200 hover:text-white"
                }`}
              >
                <Bell className="h-4 w-4" />
                {(hasUnseenUpdate || alerts.some((a) => a.airingAt * 1000 > alertsSeenAt - 86400000 && alertsSeenAt === 0)) && (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-violet-400 ring-2 ring-obsidian" />
                )}
              </button>

              {openNotif && (
                <div className="absolute right-0 top-full mt-2 w-72 sm:w-80 overflow-hidden rounded-2xl bg-zinc-950/95 backdrop-blur-2xl border border-white/15 shadow-2xl z-50">
                  <div className="flex items-center justify-between border-b border-white/10 px-3.5 py-2.5">
                    <span className="text-xs font-bold text-white">Notifications</span>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenNotif(false);
                        onOpenUpdates?.();
                      }}
                      className="inline-flex items-center gap-1 rounded-full glass-pill px-2.5 py-0.5 text-[10px] font-semibold text-violet-300 hover:text-white"
                    >
                      <Sparkles className="h-3 w-3" />
                      What&apos;s New
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-white/10">
                    {alerts.length === 0 ? (
                      <p className="p-4 text-center text-xs text-zinc-400">
                        No airing alerts for your watchlist today. Add airing shows to your Watchlist to get notified!
                      </p>
                    ) : (
                      alerts.map((s) => {
                        const m = s.media;
                        const aired = s.airingAt <= Math.floor(Date.now() / 1000);
                        return (
                          <button
                            key={`${m.id}-${s.episode}`}
                            type="button"
                            onClick={() => {
                              setOpenNotif(false);
                              navigate(`/watch/${m.id}?ep=${s.episode}`);
                            }}
                            className="flex w-full items-center gap-2.5 p-2.5 text-left hover:bg-white/10 transition"
                          >
                            <img
                              src={m.coverImage?.large}
                              alt={pickTitle(m.title)}
                              className="h-11 w-8 shrink-0 rounded-lg object-cover"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-semibold text-white">
                                {pickTitle(m.title)}
                              </p>
                              <p className="text-[11px] text-zinc-400">
                                Ep {s.episode} •{" "}
                                <span className={aired ? "text-emerald-400 font-semibold" : "text-violet-300"}>
                                  {aired
                                    ? "Aired"
                                    : new Date(s.airingAt * 1000).toLocaleTimeString(undefined, {
                                        hour: "2-digit",
                                        minute: "2-digit",
                                      })}
                                </span>
                              </p>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Settings */}
            <button
              type="button"
              onClick={() => navigate("/settings")}
              aria-label="Settings"
              title="Settings"
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition ${
                route === "/settings"
                  ? "glass-pill-active text-white"
                  : "glass-pill text-zinc-200 hover:text-white"
              }`}
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Floating Frosted Glass Mobile Dock */}
      <nav className="fixed bottom-3 left-4 right-4 z-50 flex md:hidden items-center justify-around rounded-full glass-panel px-2 py-1.5">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isProfile = item.path === "/profile";
          const active = route === item.path || (isProfile && route === "/mylist");
          return (
            <button
              key={item.path}
              onClick={() => navigate(item.path)}
              className={`flex flex-1 flex-col items-center gap-0.5 rounded-full py-1.5 text-[11px] font-semibold transition ${
                active ? "glass-pill-active text-white" : "text-zinc-300"
              }`}
            >
              {isProfile && avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt="Profile"
                  className="h-4 w-4 rounded-full object-cover ring-1 ring-white/40"
                />
              ) : (
                <Icon className="h-4 w-4" />
              )}
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
