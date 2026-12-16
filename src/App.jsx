import { Component, Suspense, lazy, useEffect, useState } from "react";
import { Heart, ArrowUp } from "lucide-react";
import Navbar from "./components/Navbar";
import UpdateModal from "./components/UpdateModal";
import HomePage from "./pages/HomePage";
import { fetchUpdates } from "./lib/api";
import { hasUnseenUpdate, isNewCommit, markUpdateSeen } from "./lib/changelog";
import { DEFAULT_SITE_CONFIG, SiteConfigContext, isSafeHttpUrl } from "./lib/config";
import { consumeOAuthHashIfPresent } from "./lib/anilistSync";
import { initTelegramMiniApp } from "./lib/telegram";
import { pullCloudSync, scheduleCloudSync } from "./lib/cloudSync";
import { updatePageSeo } from "./lib/seo";
import { getUiPrefs } from "./lib/themes";
import SnowfallOverlay from "./components/SnowfallOverlay";

const BrowsePage = lazy(() => import("./pages/BrowsePage"));
const SchedulePage = lazy(() => import("./pages/SchedulePage"));
const WatchPage = lazy(() => import("./pages/WatchPage"));
const ProfilePage = lazy(() => import("./pages/ProfilePage"));
const PlaylistPage = lazy(() => import("./pages/PlaylistPage"));
const LegalPage = lazy(() => import("./pages/LegalPage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));
const MiniPlayer = lazy(() => import("./components/MiniPlayer"));
const GlobalChatDrawer = lazy(() => import("./components/GlobalChatDrawer"));
const PwaInstallBanner = lazy(() => import("./components/PwaInstallBanner"));

function parseLocation() {
  const path = window.location.pathname || "/";
  const search = new URLSearchParams(window.location.search);
  return { path, search };
}

function PageLoader() {
  return (
    <div className="flex min-h-[45vh] items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-violet-500 border-t-transparent" />
    </div>
  );
}

class PageErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, errorMessage: error?.message || "" };
  }
  componentDidCatch(error, info) {
    console.error("[PageErrorBoundary]", error, info);
  }
  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: "" });
    }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="mx-auto max-w-md rounded-3xl glass-panel p-8 text-center space-y-4">
          <h2 className="text-lg font-bold text-white">Something went wrong</h2>
          <p className="text-xs text-zinc-400">
            This page ran into an unexpected error. Try reloading or returning home.
          </p>
          {this.state.errorMessage && (
            <p className="rounded-xl bg-black/40 px-3 py-2 font-mono text-[11px] text-rose-300 break-words">
              {this.state.errorMessage}
            </p>
          )}
          <div className="flex justify-center gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-full glass-pill-active px-4 py-2 text-xs font-bold text-white"
            >
              Reload
            </button>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false });
                this.props.onHome?.();
              }}
              className="rounded-full glass-pill px-4 py-2 text-xs font-semibold text-zinc-200"
            >
              Go Home
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [loc, setLoc] = useState(parseLocation);
  const [siteConfig, setSiteConfig] = useState(DEFAULT_SITE_CONFIG);
  const [updates, setUpdates] = useState({ latestSha: "", commits: [] });
  const [unseenUpdate, setUnseenUpdate] = useState(() => hasUnseenUpdate());
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [showBackTop, setShowBackTop] = useState(false);
  const [miniPlayer, setMiniPlayer] = useState(null);
  const [snowEnabled, setSnowEnabled] = useState(() => getUiPrefs().snow);

  useEffect(() => {
    const onUiPrefs = (e) => setSnowEnabled(Boolean(e.detail?.snow));
    window.addEventListener("ani3lix:ui-prefs-changed", onUiPrefs);
    return () => window.removeEventListener("ani3lix:ui-prefs-changed", onUiPrefs);
  }, []);

  useEffect(() => {
    const onScroll = () => setShowBackTop(window.scrollY > 600);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const onPop = () => setLoc(parseLocation());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    const startRoute = initTelegramMiniApp();
    if (startRoute && window.location.pathname === "/") {
      window.history.replaceState({}, "", startRoute);
      setLoc(parseLocation());
    }
    consumeOAuthHashIfPresent().catch(() => {});
    pullCloudSync().catch(() => {});
    const onStorageSync = () => scheduleCloudSync();
    window.addEventListener("ani3lix:storage-changed", onStorageSync);
    // Active user heartbeat for live stats & Telegram broadcast
    let sid = "";
    try {
      sid = sessionStorage.getItem("ani3lix_sid") || "";
      if (!sid) {
        sid = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
        sessionStorage.setItem("ani3lix_sid", sid);
      }
    } catch {}
    const sendPing = () => {
      fetch(`/api/ping?sid=${encodeURIComponent(sid)}`).catch(() => {});
    };
    sendPing();
    const pingTimer = setInterval(sendPing, 60_000);

    fetch("/api/config")
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => {
        if (!cfg) return;
        setSiteConfig(cfg);
        if (cfg.headScript) {
          const id = "ani3lix-ad-head";
          if (!document.getElementById(id)) {
            const raw = cfg.headScript.trim();
            if (raw.startsWith("<")) {
              const tpl = document.createElement("template");
              tpl.innerHTML = raw;
              const holder = document.createElement("div");
              holder.id = id;
              for (const node of Array.from(tpl.content.childNodes)) {
                if (node.nodeName === "SCRIPT") {
                  const s = document.createElement("script");
                  for (const attr of Array.from(node.attributes)) {
                    s.setAttribute(attr.name, attr.value);
                  }
                  if (node.textContent) s.textContent = node.textContent;
                  holder.appendChild(s);
                } else {
                  holder.appendChild(node.cloneNode(true));
                }
              }
              document.body.appendChild(holder);
            } else {
              const s = document.createElement("script");
              s.id = id;
              s.async = true;
              s.src = raw;
              document.body.appendChild(s);
            }
          }
        }
      })
      .catch(() => {});
    return () => {
      clearInterval(pingTimer);
      window.removeEventListener("ani3lix:storage-changed", onStorageSync);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const check = () => {
      fetchUpdates()
        .then((data) => {
          if (cancelled) return;
          setUpdates(data);
          if (isNewCommit(data.latestSha)) {
            setUnseenUpdate(true);
          }
        })
        .catch(() => {});
    };
    check();
    const timer = setInterval(check, 5 * 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  function navigate(to) {
    if (to === window.location.pathname + window.location.search) return;
    window.history.pushState({}, "", to);
    setLoc(parseLocation());
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleCloseUpdates() {
    markUpdateSeen(updates.latestSha);
    setUnseenUpdate(false);
    setShowUpdateModal(false);
  }

  const watchMatch = loc.path.match(/^\/(?:watch|anime)\/(\d+)\/?$/);
  const playlistMatch = loc.path.match(/^\/playlist\/([a-zA-Z0-9_-]{4,24})\/?$/);

  useEffect(() => {
    if (watchMatch || playlistMatch) return; // WatchPage / PlaylistPage set rich SEO
    const routeSeo = {
      "/": {
        title: "Ani3Lix — Watch HD Anime Online Free (Sub & Dub)",
        description:
          "Watch HD anime online for free on Ani3Lix — stream subbed and dubbed anime, seasonal releases, movies, and simulcasts with AniSkip and Cloud Sync.",
      },
      "/browse": {
        title: "Anime Catalog & Search — Ani3Lix",
        description:
          "Browse and filter thousands of anime by genre, format, season, year, and country on Ani3Lix.",
      },
      "/schedule": {
        title: "Anime Airing Schedule — Ani3Lix",
        description:
          "7-day anime release calendar with live airing countdowns on Ani3Lix.",
      },
      "/profile": {
        title: "My Profile, Watchlist & Playlists — Ani3Lix",
        description:
          "Manage your anime watchlist, watch history, custom playlists, AniList sync, and Ani3Lix Cloud backup.",
      },
      "/mylist": {
        title: "My Watchlist — Ani3Lix",
        description: "Manage your anime watchlist, watch history, and custom playlists on Ani3Lix.",
      },
      "/settings": {
        title: "Settings & Themes — Ani3Lix",
        description:
          "Customize themes, Liquid Glass blur, subtitle styles, and playback preferences on Ani3Lix.",
      },
      "/dmca": {
        title: "Copyright & DMCA Disclaimer — Ani3Lix",
        description: "Copyright, third-party stream indexing disclaimer, and rights notice for Ani3Lix.",
      },
      "/privacy": {
        title: "Privacy Policy — Ani3Lix",
        description: "How Ani3Lix handles local storage, optional cloud sync, and community data.",
      },
      "/terms": {
        title: "Terms of Service — Ani3Lix",
        description: "Terms of Service and acceptable use guidelines for Ani3Lix.",
      },
      "/about": {
        title: "About Ani3Lix",
        description: "Learn about Ani3Lix, its Liquid Glass player, 14-provider fallback, and features.",
      },
      "/faq": {
        title: "FAQ — Ani3Lix",
        description: "Frequently asked questions about streaming, accounts, and PWA install on Ani3Lix.",
      },
    };
    const meta = routeSeo[loc.path] || routeSeo["/"];
    updatePageSeo({ ...meta, path: loc.path });
  }, [loc.path, Boolean(watchMatch)]);

  return (
    <SiteConfigContext.Provider value={siteConfig}>
    <div className="relative min-h-screen bg-obsidian text-zinc-100 flex flex-col overflow-x-hidden">
      {/* Ambient backdrop glow for site-wide frosted glass refraction */}
      <div
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden transition-opacity duration-500"
        style={{ opacity: "var(--orb-opacity, 1)" }}
      >
        <div
          className="absolute -left-24 -top-24 h-[420px] w-[420px] rounded-full blur-[120px] transition-colors duration-700"
          style={{ background: "var(--orb-1)" }}
        />
        <div
          className="absolute right-[-10%] top-[22%] h-[380px] w-[380px] rounded-full blur-[130px] transition-colors duration-700"
          style={{ background: "var(--orb-2)" }}
        />
        <div
          className="absolute bottom-[-10%] left-[20%] h-[360px] w-[360px] rounded-full blur-[130px] transition-colors duration-700"
          style={{ background: "var(--orb-3)" }}
        />
      </div>

      {snowEnabled && !watchMatch && <SnowfallOverlay />}

      <Navbar
        route={loc.path}
        navigate={navigate}
        hasUnseenUpdate={unseenUpdate}
        onOpenUpdates={() => setShowUpdateModal(true)}
      />

      <UpdateModal
        open={showUpdateModal}
        onClose={handleCloseUpdates}
        commits={updates.commits}
        latestSha={updates.latestSha}
      />

      <main className="relative z-10 mx-auto w-full max-w-7xl flex-1 px-4 py-4 pb-28 sm:px-6 sm:py-6 md:pb-8">
        <PageErrorBoundary resetKey={loc.path} onHome={() => navigate("/")}>
        <Suspense fallback={<PageLoader />}>
          {watchMatch ? (
            <WatchPage
              key={watchMatch[1]}
              animeId={watchMatch[1]}
              queryParams={loc.search}
              navigate={navigate}
              onMinimize={setMiniPlayer}
              onCloseMiniPlayer={() => setMiniPlayer(null)}
            />
          ) : loc.path === "/browse" ? (
            <BrowsePage queryParams={loc.search} navigate={navigate} />
          ) : loc.path === "/schedule" ? (
            <SchedulePage navigate={navigate} />
          ) : loc.path === "/profile" || loc.path === "/mylist" ? (
            <ProfilePage
              navigate={navigate}
              initialTab={loc.search.get("tab") === "history" ? "history" : "watchlist"}
            />
          ) : playlistMatch ? (
            <PlaylistPage playlistId={playlistMatch[1]} navigate={navigate} />
          ) : ["/dmca", "/privacy", "/terms", "/about", "/faq"].includes(loc.path) ? (
            <LegalPage tab={loc.path.slice(1)} navigate={navigate} />
          ) : loc.path === "/settings" ? (
            <SettingsPage navigate={navigate} onOpenUpdates={() => setShowUpdateModal(true)} />
          ) : (
            <HomePage navigate={navigate} />
          )}
        </Suspense>
        </PageErrorBoundary>
      </main>

      <footer className="relative z-10 border-t border-white/10 px-4 py-5 pb-24 md:py-6 md:pb-6 text-xs text-zinc-500">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 sm:flex-row">
          <span>
            Site design / UI &copy; 2026{" "}
            <span className="text-zinc-300 font-semibold">Ani3Lix</span>
          </span>
          <nav className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-zinc-400">
            {[
              { label: "Privacy", path: "/privacy" },
              { label: "Terms", path: "/terms" },
              { label: "DMCA", path: "/dmca" },
              { label: "About", path: "/about" },
              { label: "FAQ", path: "/faq" },
            ].map((item) => (
              <button
                key={item.path}
                type="button"
                onClick={() => navigate(item.path)}
                className="transition hover:text-white"
              >
                {item.label}
              </button>
            ))}
            {isSafeHttpUrl(siteConfig.telegramChannelUrl || siteConfig.telegramUrl) && (
              <a
                href={siteConfig.telegramChannelUrl || siteConfig.telegramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="transition hover:text-white"
              >
                Telegram
              </a>
            )}
            {isSafeHttpUrl(siteConfig.redditUrl) && (
              <a
                href={siteConfig.redditUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="transition hover:text-white"
              >
                Reddit
              </a>
            )}
            {isSafeHttpUrl(siteConfig.supportUrl) && (
              <a
                href={siteConfig.supportUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-violet-300 hover:text-white"
              >
                <Heart className="h-3 w-3 fill-current" /> Support
              </a>
            )}
          </nav>
        </div>
      </footer>
      {showBackTop && !miniPlayer && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          aria-label="Back to top"
          title="Back to top"
          className="fixed bottom-20 right-4 z-40 md:bottom-6 md:right-6 flex h-10 w-10 items-center justify-center rounded-full glass-pill-active text-white shadow-xl transition hover:scale-105 active:scale-95"
        >
          <ArrowUp className="h-4 w-4" />
        </button>
      )}
      {miniPlayer && !watchMatch && (
        <Suspense fallback={null}>
          <MiniPlayer
            miniPlayer={miniPlayer}
            onClose={() => setMiniPlayer(null)}
            onExpand={(curTime) => {
              const target = `/watch/${miniPlayer.animeId}?ep=${miniPlayer.episodeNumber}&t=${Math.floor(curTime || 0)}`;
              setMiniPlayer(null);
              navigate(target);
            }}
          />
        </Suspense>
      )}
      <Suspense fallback={null}>
        <GlobalChatDrawer navigate={navigate} cloudEnabled={siteConfig.cloudEnabled} />
        <PwaInstallBanner />
      </Suspense>
    </div>
    </SiteConfigContext.Provider>
  );
}
