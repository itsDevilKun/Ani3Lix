import { useState, useEffect, useRef } from "react";
import { Search, Flame, Compass, Play, X, Palette, Check, Calendar, Bell, User, Settings } from "lucide-react";
import { searchAnime, pickTitle } from "../lib/api";
import { THEMES, applyTheme, getSavedThemeId } from "../lib/themes";
import { getAniListAuth } from "../lib/anilistSync";

export default function Navbar({ route, navigate, hasUnseenUpdate, onOpenUpdates }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [openDropdown, setOpenDropdown] = useState(false);
  const [openThemeMenu, setOpenThemeMenu] = useState(false);
  const [activeTheme, setActiveTheme] = useState(() => getSavedThemeId());
  const boxRef = useRef(null);
  const themeRef = useRef(null);

  useEffect(() => {
    function handleOutside(e) {
      if (boxRef.current && !boxRef.current.contains(e.target)) {
        setOpenDropdown(false);
      }
      if (themeRef.current && !themeRef.current.contains(e.target)) {
        setOpenThemeMenu(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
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
    if (!query.trim()) return;
    setOpenDropdown(false);
    navigate(`/browse?q=${encodeURIComponent(query.trim())}`);
  }

  const navItems = [
    { path: "/", label: "Home", icon: Flame },
    { path: "/browse", label: "Catalog", icon: Compass },
    { path: "/schedule", label: "Schedule", icon: Calendar },
    { path: "/profile", label: "Profile", icon: User },
  ];
  const alAuth = getAniListAuth();
  const avatarUrl = alAuth?.viewer?.avatar?.medium;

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
                onFocus={() => results.length > 0 && setOpenDropdown(true)}
                onChange={(e) => setQuery(e.target.value)}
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
                <div className="absolute left-0 right-0 top-full mt-2 overflow-hidden rounded-2xl glass-menu">
                  {searching ? (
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

            {/* What's New / Updates Bell */}
            <button
              type="button"
              onClick={onOpenUpdates}
              aria-label="What's New"
              title="What's New"
              className="relative flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full glass-pill text-zinc-200 transition hover:text-white"
            >
              <Bell className="h-4 w-4" />
              {hasUnseenUpdate && (
                <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-violet-400 ring-2 ring-obsidian" />
              )}
            </button>

            {/* Theme Picker */}
            <div className="relative shrink-0" ref={themeRef}>
              <button
                type="button"
                onClick={() => setOpenThemeMenu((v) => !v)}
                aria-label="Change theme"
                title="Change theme"
                className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full glass-pill text-zinc-200 transition hover:text-white"
              >
                <Palette className="h-4 w-4" />
              </button>

              {openThemeMenu && (
                <div className="absolute right-0 top-full mt-2 w-48 overflow-hidden rounded-2xl glass-menu p-2 z-50">
                  <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Theme
                  </p>
                  <div className="space-y-1">
                    {THEMES.map((t) => {
                      const selected = activeTheme === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setActiveTheme(applyTheme(t.id));
                            setOpenThemeMenu(false);
                          }}
                          className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium transition ${
                            selected ? "bg-white/15 text-white" : "text-zinc-300 hover:bg-white/10"
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            <span
                              className="h-3.5 w-3.5 rounded-full ring-1 ring-white/40"
                              style={{ backgroundColor: t.swatch }}
                            />
                            {t.name}
                          </span>
                          {selected && <Check className="h-3.5 w-3.5 text-white" />}
                        </button>
                      );
                    })}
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
              className={`flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full transition ${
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
