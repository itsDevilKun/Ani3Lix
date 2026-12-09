import { useEffect, useRef, useState } from "react";
import { MessageSquare, Send, CheckCircle2, Globe } from "lucide-react";
import { useSiteConfig } from "../lib/config";
import { getCloudAuth } from "../lib/cloudSync";
import { getAniListAuth } from "../lib/anilistSync";
import { getTelegramUser } from "../lib/telegram";
import { getLocalProfile } from "../lib/storage";

function formatCommentTime(val) {
  if (typeof val === "number") {
    return new Date(val).toLocaleString();
  }
  return String(val || "");
}

export default function CommentsSection({ animeId, episodeNumber, animeTitle }) {
  const siteConfig = useSiteConfig();
  const containerRef = useRef(null);
  const epNum = episodeNumber || 1;
  const threadKey = `ani3lix-${animeId}-ep-${epNum}`;
  const storageKey = `ani3lix_notes_${threadKey}`;

  const cloudAuth = getCloudAuth();
  const alAuth = getAniListAuth();
  const tgUser = getTelegramUser();
  const defaultName =
    cloudAuth?.user?.username
      ? `@${cloudAuth.user.username}`
      : alAuth?.viewer?.name || tgUser?.name || getLocalProfile().displayName || "";

  const [notes, setNotes] = useState([]);
  const [name, setName] = useState(defaultName);
  const [text, setText] = useState("");
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState("");

  const hasCloud = Boolean(siteConfig.cloudEnabled);
  const hasGiscus = Boolean(
    siteConfig.giscusRepo &&
      siteConfig.giscusRepoId &&
      siteConfig.giscusCategory &&
      siteConfig.giscusCategoryId
  );
  const hasDisqus = Boolean(siteConfig.disqusShortname);

  const availableModes = [
    ...(hasCloud ? [{ id: "cloud", label: "Ani3Lix Cloud" }] : []),
    ...(hasGiscus ? [{ id: "giscus", label: "Giscus" }] : []),
    ...(hasDisqus ? [{ id: "disqus", label: "Disqus" }] : []),
  ];

  const [mode, setMode] = useState(() => {
    if (hasCloud) return "cloud";
    if (hasGiscus) return "giscus";
    if (hasDisqus) return "disqus";
    return "local";
  });

  useEffect(() => {
    if (availableModes.some((m) => m.id === mode)) return;
    setMode(availableModes[0]?.id || "local");
  }, [hasCloud, hasGiscus, hasDisqus]);

  useEffect(() => {
    setPostError("");
    if (mode === "giscus" || mode === "disqus") return;
    if (mode === "cloud" && hasCloud) {
      let cancelled = false;
      fetch(`/api/comments/${animeId}/${epNum}`)
        .then((r) => (r.ok ? r.json() : { comments: [] }))
        .then((data) => {
          if (!cancelled) setNotes(Array.isArray(data.comments) ? data.comments : []);
        })
        .catch(() => {
          if (!cancelled) setNotes([]);
        });
      return () => {
        cancelled = true;
      };
    }

    try {
      const raw = localStorage.getItem(storageKey);
      setNotes(raw ? JSON.parse(raw) : []);
    } catch {
      setNotes([]);
    }
  }, [animeId, epNum, storageKey, mode, hasCloud]);

  // Mount Giscus when active
  useEffect(() => {
    if (mode !== "giscus" || !hasGiscus || !containerRef.current) return;
    const el = containerRef.current;
    el.innerHTML = "";
    const s = document.createElement("script");
    s.src = "https://giscus.app/client.js";
    s.setAttribute("data-repo", siteConfig.giscusRepo);
    s.setAttribute("data-repo-id", siteConfig.giscusRepoId);
    s.setAttribute("data-category", siteConfig.giscusCategory);
    s.setAttribute("data-category-id", siteConfig.giscusCategoryId);
    s.setAttribute("data-mapping", "specific");
    s.setAttribute("data-term", threadKey);
    s.setAttribute("data-reactions-enabled", "1");
    s.setAttribute("data-emit-metadata", "0");
    s.setAttribute("data-input-position", "top");
    s.setAttribute("data-theme", "dark");
    s.setAttribute("data-lang", "en");
    s.crossOrigin = "anonymous";
    s.async = true;
    el.appendChild(s);
  }, [
    mode,
    hasGiscus,
    threadKey,
    siteConfig.giscusRepo,
    siteConfig.giscusRepoId,
    siteConfig.giscusCategory,
    siteConfig.giscusCategoryId,
  ]);

  // Mount Disqus when active
  useEffect(() => {
    if (mode !== "disqus" || !hasDisqus || !containerRef.current) return;
    window.disqus_config = function () {
      this.page.url = window.location.href;
      this.page.identifier = threadKey;
      this.page.title = `${animeTitle || "Anime"} — Episode ${epNum}`;
    };
    if (window.DISQUS) {
      window.DISQUS.reset({ reload: true, config: window.disqus_config });
      return;
    }
    const d = document;
    const s = d.createElement("script");
    s.src = `https://${siteConfig.disqusShortname}.disqus.com/embed.js`;
    s.setAttribute("data-timestamp", String(+new Date()));
    d.body.appendChild(s);
  }, [mode, hasDisqus, threadKey, animeTitle, epNum, siteConfig.disqusShortname]);

  async function handleAddNote(e) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || posting) return;
    setPostError("");

    if (mode === "cloud" && hasCloud) {
      setPosting(true);
      try {
        const headers = { "Content-Type": "application/json" };
        if (cloudAuth?.token) headers.Authorization = `Bearer ${cloudAuth.token}`;
        const res = await fetch(`/api/comments/${animeId}/${epNum}`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            author: name.trim() || "Viewer",
            text: trimmed,
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "Failed to post comment");
        if (json.comment) {
          setNotes((prev) => [json.comment, ...prev]);
        }
        setText("");
      } catch (err) {
        setPostError(err.message || "Failed to post comment");
      } finally {
        setPosting(false);
      }
      return;
    }

    const next = [
      {
        id: Date.now(),
        author: name.trim() || "Viewer",
        text: trimmed,
        createdAt: new Date().toLocaleString(),
      },
      ...notes,
    ];
    setNotes(next);
    setText("");
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {}
  }

  return (
    <section className="rounded-2xl glass-panel p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-base sm:text-lg font-bold text-white">
          <MessageSquare className="h-4 w-4 sm:h-5 sm:w-5 text-violet-400" />
          Episode {epNum} Discussion
        </h3>

        <div className="flex items-center gap-2">
          {availableModes.length > 1 ? (
            <div className="flex items-center gap-1 rounded-full glass-pill p-0.5">
              {availableModes.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                    mode === m.id ? "glass-pill-active text-white" : "text-zinc-300 hover:text-white"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          ) : mode === "cloud" ? (
            <span className="inline-flex items-center gap-1 rounded-full glass-pill px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
              <Globe className="h-3 w-3" /> Global Comments
            </span>
          ) : mode === "local" ? (
            <span className="text-[11px] text-zinc-400">
              Local notes (set Upstash/Giscus/Disqus in Railway for global comments)
            </span>
          ) : null}
        </div>
      </div>

      {mode === "giscus" && hasGiscus ? (
        <div key={`giscus-${threadKey}`} ref={containerRef} className="min-h-[120px]" />
      ) : mode === "disqus" && hasDisqus ? (
        <div key={`disqus-${threadKey}`} id="disqus_thread" ref={containerRef} className="min-h-[120px]" />
      ) : (
        <div className="space-y-4">
          {mode === "cloud" && hasCloud && !cloudAuth?.token ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
              <span className="text-xs text-zinc-400">
                Sign in to comment on Episode {epNum}
              </span>
              <a
                href="/profile"
                className="rounded-full glass-pill-active px-3.5 py-1 text-xs font-bold text-white"
              >
                Sign In
              </a>
            </div>
          ) : (
          <form onSubmit={handleAddNote} className="flex flex-col sm:flex-row gap-2">
            {!cloudAuth?.user && (
              <input
                type="text"
                maxLength={28}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Name (optional)"
                className="sm:w-36 rounded-xl border border-white/15 bg-black/45 px-3 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-violet-400"
              />
            )}
            <input
              type="text"
              maxLength={500}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={`Comment on Episode ${epNum}${cloudAuth?.user ? ` as @${cloudAuth.user.username}` : ""}...`}
              className="flex-1 rounded-xl border border-white/15 bg-black/45 px-3 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-violet-400"
            />
            <button
              type="submit"
              disabled={posting}
              className="flex items-center justify-center gap-1.5 rounded-xl glass-pill-active px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" /> {posting ? "Posting..." : "Post"}
            </button>
          </form>
          )}

          {postError && <p className="text-xs font-semibold text-rose-400">{postError}</p>}

          {notes.length === 0 ? (
            <p className="text-xs text-zinc-500">No comments yet for this episode. Be the first!</p>
          ) : (
            <div className="space-y-2">
              {notes.map((n) => (
                <div
                  key={n.id}
                  className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-1">
                    <span className="inline-flex items-center gap-1 font-bold text-violet-300">
                      {n.author}
                      {n.verified && (
                        <CheckCircle2 className="h-3 w-3 text-emerald-400" title="Verified Ani3Lix Cloud User" />
                      )}
                    </span>
                    <span>{formatCommentTime(n.createdAt)}</span>
                  </div>
                  <p className="text-zinc-200 leading-relaxed break-words">{n.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
