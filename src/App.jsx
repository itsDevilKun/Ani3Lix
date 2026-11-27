import { useEffect, useState } from "react";
import Navbar from "./components/Navbar";
import HomePage from "./pages/HomePage";
import BrowsePage from "./pages/BrowsePage";
import WatchPage from "./pages/WatchPage";
import MyListPage from "./pages/MyListPage";

function parseLocation() {
  const path = window.location.pathname || "/";
  const search = new URLSearchParams(window.location.search);
  return { path, search };
}

export default function App() {
  const [loc, setLoc] = useState(parseLocation);

  useEffect(() => {
    const onPop = () => setLoc(parseLocation());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  function navigate(to) {
    if (to === window.location.pathname + window.location.search) return;
    window.history.pushState({}, "", to);
    setLoc(parseLocation());
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const watchMatch = loc.path.match(/^\/(?:watch|anime)\/(\d+)\/?$/);

  return (
    <div className="min-h-screen bg-obsidian text-zinc-100 flex flex-col">
      <Navbar route={loc.path} navigate={navigate} />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-4 pb-24 sm:px-6 sm:py-6 md:pb-8">
        {watchMatch ? (
          <WatchPage
            key={watchMatch[1]}
            animeId={watchMatch[1]}
            queryParams={loc.search}
            navigate={navigate}
          />
        ) : loc.path === "/browse" ? (
          <BrowsePage queryParams={loc.search} navigate={navigate} />
        ) : loc.path === "/mylist" ? (
          <MyListPage navigate={navigate} />
        ) : (
          <HomePage navigate={navigate} />
        )}
      </main>

      <footer className="hidden md:block border-t border-white/10 py-6 text-center text-xs text-zinc-500">
        Ani3Lix • Powered by{" "}
        <span className="text-zinc-300 font-medium">Anivexa-API</span> &{" "}
        <span className="text-zinc-300 font-medium">AniList</span>
      </footer>
    </div>
  );
}
