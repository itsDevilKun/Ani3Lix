import { useEffect, useState } from "react";
import { Share2, Check, BookmarkPlus, ListVideo, ArrowLeft, BadgeCheck } from "lucide-react";
import AnimeCard from "../components/AnimeCard";
import { getPlaylists, createPlaylist, toggleAnimeInPlaylist } from "../lib/storage";
import { updatePageSeo } from "../lib/seo";

export default function PlaylistPage({ playlistId, navigate }) {
  const [playlist, setPlaylist] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [imported, setImported] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    fetch(`/api/playlists/${encodeURIComponent(playlistId)}`)
      .then(async (r) => {
        const json = await r.json().catch(() => ({}));
        if (!r.ok || !json.playlist) {
          throw new Error(json.error || "Playlist not found");
        }
        if (!cancelled) {
          setPlaylist(json.playlist);
          updatePageSeo({
            title: `${json.playlist.name} — Ani3Lix Playlist`,
            description: `${json.playlist.items?.length || 0} anime curated by ${json.playlist.author} on Ani3Lix.`,
            path: `/playlist/${playlistId}`,
          });
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || "Playlist not found");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [playlistId]);

  function handleCopy() {
    const url = `${window.location.origin}/playlist/${playlistId}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleImport() {
    if (!playlist?.items?.length) return;
    const before = getPlaylists();
    const updated = createPlaylist(playlist.name);
    const created = updated.find((p) => !before.some((b) => b.id === p.id)) || updated[0];
    if (created) {
      for (const item of playlist.items) {
        toggleAnimeInPlaylist(created.id, item);
      }
      setImported(true);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[45vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-violet-500 border-t-transparent" />
      </div>
    );
  }

  if (error || !playlist) {
    return (
      <div className="mx-auto max-w-xl rounded-3xl glass-panel p-8 text-center space-y-4">
        <ListVideo className="mx-auto h-10 w-10 text-zinc-500" />
        <h1 className="text-lg font-bold text-white">{error || "Playlist not found"}</h1>
        <button
          type="button"
          onClick={() => navigate("/")}
          className="inline-flex items-center gap-1.5 rounded-full glass-pill-active px-4 py-2 text-xs font-bold text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Home
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-3xl glass-panel p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 rounded-full glass-pill px-2.5 py-0.5 text-[11px] font-semibold text-violet-300">
            <ListVideo className="h-3 w-3" /> Shared Playlist
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-white">{playlist.name}</h1>
          <p className="flex items-center gap-1.5 text-xs text-zinc-400">
            <span>Curated by {playlist.author}</span>
            {playlist.verified && <BadgeCheck className="h-3.5 w-3.5 text-violet-400" />}
            <span>·</span>
            <span>{playlist.items?.length || 0} anime</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-full glass-pill px-4 py-2 text-xs font-semibold text-white hover:bg-white/10"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Share2 className="h-3.5 w-3.5" />}
            {copied ? "Link Copied" : "Copy Link"}
          </button>
          <button
            type="button"
            onClick={handleImport}
            disabled={imported}
            className="inline-flex items-center gap-1.5 rounded-full glass-pill-active px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
          >
            {imported ? <Check className="h-3.5 w-3.5" /> : <BookmarkPlus className="h-3.5 w-3.5" />}
            {imported ? "Saved to My Playlists" : "Save to My Playlists"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {(playlist.items || []).map((item) => (
          <AnimeCard
            key={item.id}
            anime={item}
            onClick={() => navigate(`/watch/${item.id}`)}
          />
        ))}
      </div>
    </div>
  );
}
