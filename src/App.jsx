import { Suspense, lazy, useEffect, useState } from "react";
import Navbar from "./components/Navbar";
import UpdateModal from "./components/UpdateModal";
import HomePage from "./pages/HomePage";
import { fetchUpdates } from "./lib/api";
import { hasUnseenUpdate, isNewCommit, markUpdateSeen } from "./lib/changelog";

const BrowsePage = lazy(() => import("./pages/BrowsePage"));
const SchedulePage = lazy(() => import("./pages/SchedulePage"));
const WatchPage = lazy(() => import("./pages/WatchPage"));
const MyListPage = lazy(() => import("./pages/MyListPage"));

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

export default function App() {
  const [loc, setLoc] = useState(parseLocation);
  const [updates, setUpdates] = useState({ latestSha: "", commits: [] });
  const [unseenUpdate, setUnseenUpdate] = useState(() => hasUnseenUpdate());
  const [showUpdateModal, setShowUpdateModal] = useState(() => hasUnseenUpdate());

  useEffect(() => {
    const onPop = () => setLoc(parseLocation());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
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
            setShowUpdateModal(true);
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

  return (
    <div className="relative min-h-screen bg-obsidian text-zinc-100 flex flex-col overflow-x-hidden">
      {/* Ambient backdrop glow for site-wide frosted glass refraction */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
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
        <Suspense fallback={<PageLoader />}>
          {watchMatch ? (
            <WatchPage
              key={watchMatch[1]}
              animeId={watchMatch[1]}
              queryParams={loc.search}
              navigate={navigate}
            />
          ) : loc.path === "/browse" ? (
            <BrowsePage queryParams={loc.search} navigate={navigate} />
          ) : loc.path === "/schedule" ? (
            <SchedulePage navigate={navigate} />
          ) : loc.path === "/mylist" ? (
            <MyListPage navigate={navigate} />
          ) : (
            <HomePage navigate={navigate} />
          )}
        </Suspense>
      </main>

      <footer className="relative z-10 hidden md:block border-t border-white/10 py-6 text-center text-xs text-zinc-500">
        Ani3Lix • Powered by{" "}
        <span className="text-zinc-300 font-medium">Anivexa-API</span> &{" "}
        <span className="text-zinc-300 font-medium">AniList</span>
      </footer>
    </div>
  );
}
