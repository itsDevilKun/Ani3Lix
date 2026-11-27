import { useState, useEffect, useRef } from "react";
import { Search, Flame, Compass, Bookmark, Play, X, Wifi, WifiOff } from "lucide-react";
import { searchAnime, pickTitle, checkApiHealth } from "../lib/api";

export default function Navbar({ route, navigate }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [openDropdown, setOpenDropdown] = useState(false);
  const [apiStatus, setApiStatus] = useState({ checked: false, apiOnline: false });
  const boxRef = useRef(null);

  useEffect(() => {
    checkApiHealth()
      .then((res) => setApiStatus({ checked: true, apiOnline: res.apiOnline, apiName: res.apiName }))
      .catch(() => setApiStatus({ checked: true, apiOnline: false }));
  }, []);

  useEffect(() => {
    function handleOutside(e) {
      if (boxRef.current && !boxRef.current.contains(e.target)) {
        setOpenDropdown(false);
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
    }, 280);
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
    { path: "/browse", label: "Browse", icon: Compass },
    { path: "/mylist", label: "My List", icon: Bookmark },
  ];

  return (
    <>
      <header className="sticky top-0 z-50 border-b border-white/10 bg-obsidian/90 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-3 sm:h-16 sm:px-6">
          <div className="flex items-center gap-5">
            <button
              onClick={() => navigate("/")}
              className="flex items-center gap-2 text-left group shrink-0"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-rose-700 shadow-lg shadow-rose-950/60 transition-transform group-hover:scale-105">
                <Play className="h-3.5 w-3.5 fill-white text-white ml-0.5" />
              </div>
              <span className="text-base sm:text-lg font-extrabold tracking-tight text-white">
                Ani3Lix
              </span>
            </button>

            <nav className="hidden md:flex items-center gap-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = route === item.path;
                return (
                  <button
                    key={item.path}
                    onClick={() => navigate(item.path)}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                      active
                        ? "bg-white/10 text-white"
                        : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2.5 flex-1 justify-end max-w-md" ref={boxRef}>
            <form onSubmit={handleSubmit} className="relative w-full">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={query}
                onFocus={() => results.length > 0 && setOpenDropdown(true)}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search anime..."
                className="w-full rounded-xl border border-white/10 bg-white/5 py-1.5 sm:py-2 pl-9 pr-8 text-sm text-white placeholder-zinc-500 outline-none transition focus:border-rose-500/60 focus:bg-white/10"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setResults([]);
                    setOpenDropdown(false);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}

              {openDropdown && (
                <div className="absolute left-0 right-0 top-full mt-2 overflow-hidden rounded-2xl border border-white/10 bg-surface shadow-2xl shadow-black/90">
                  {searching ? (
                    <div className="p-4 text-center text-xs text-zinc-400">Searching AniList...</div>
                  ) : results.length === 0 ? (
                    <div className="p-4 text-center text-xs text-zinc-400">No results found</div>
                  ) : (
                    <div className="divide-y divide-white/5 max-h-[70vh] overflow-y-auto">
                      {results.map((anime) => (
                        <button
                          key={anime.id}
                          type="button"
                          onClick={() => {
                            setOpenDropdown(false);
                            setQuery("");
                            navigate(`/watch/${anime.id}`);
                          }}
                          className="flex w-full items-center gap-3 p-2.5 text-left transition hover:bg-white/5"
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
                            <p className="text-xs text-zinc-400">
                              {anime.format || "TV"} • {anime.seasonYear || "—"}
                              {anime.episodes ? ` • ${anime.episodes} eps` : ""}
                            </p>
                          </div>
                          {anime.averageScore && (
                            <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-xs font-semibold text-rose-400">
                              {anime.averageScore}%
                            </span>
                          )}
                        </button>
                      ))}
                      <button
                        type="submit"
                        className="block w-full bg-white/[0.03] py-2.5 text-center text-xs font-semibold text-rose-400 hover:bg-white/10"
                      >
                        View all results for "{query}"
                      </button>
                    </div>
                  )}
                </div>
              )}
            </form>

            {apiStatus.checked && (
              <div
                title={apiStatus.apiOnline ? "API Ready" : "API Offline"}
                className={`hidden sm:flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap ${
                  apiStatus.apiOnline
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                    : "border-amber-500/30 bg-amber-500/10 text-amber-400"
                }`}
              >
                {apiStatus.apiOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                <span>{apiStatus.apiOnline ? "API Ready" : "Offline"}</span>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Fixed Mobile Bottom Tab Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-50 flex md:hidden border-t border-white/10 bg-obsidian/95 backdrop-blur-xl px-2 py-1.5 justify-around">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = route === item.path;
          return (
            <button
              key={item.path}
              onClick={() => navigate(item.path)}
              className={`flex flex-col items-center gap-0.5 rounded-xl px-4 py-1 text-[11px] font-semibold transition ${
                active ? "text-rose-400" : "text-zinc-400"
              }`}
            >
              <Icon className={`h-5 w-5 ${active ? "stroke-[2.25]" : ""}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
