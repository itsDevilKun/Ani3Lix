import { useEffect, useRef, useState } from "react";
import { MessageSquare, Send } from "lucide-react";
import { useSiteConfig } from "../lib/config";

export default function CommentsSection({ animeId, episodeNumber, animeTitle }) {
  const siteConfig = useSiteConfig();
  const containerRef = useRef(null);
  const threadKey = `ani3lix-${animeId}-ep-${episodeNumber || 1}`;
  const storageKey = `ani3lix_notes_${threadKey}`;

  const [notes, setNotes] = useState([]);
  const [name, setName] = useState("");
  const [text, setText] = useState("");

  const hasGiscus = Boolean(
    siteConfig.giscusRepo &&
      siteConfig.giscusRepoId &&
      siteConfig.giscusCategory &&
      siteConfig.giscusCategoryId
  );
  const hasDisqus = Boolean(siteConfig.disqusShortname);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      setNotes(raw ? JSON.parse(raw) : []);
    } catch {
      setNotes([]);
    }
  }, [storageKey]);

  // Mount Giscus if configured
  useEffect(() => {
    if (!hasGiscus || !containerRef.current) return;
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
    hasGiscus,
    threadKey,
    siteConfig.giscusRepo,
    siteConfig.giscusRepoId,
    siteConfig.giscusCategory,
    siteConfig.giscusCategoryId,
  ]);

  // Mount Disqus if configured (and Giscus is not)
  useEffect(() => {
    if (hasGiscus || !hasDisqus || !containerRef.current) return;
    window.disqus_config = function () {
      this.page.url = window.location.href;
      this.page.identifier = threadKey;
      this.page.title = `${animeTitle || "Anime"} — Episode ${episodeNumber || 1}`;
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
  }, [hasGiscus, hasDisqus, threadKey, animeTitle, episodeNumber, siteConfig.disqusShortname]);

  function handleAddNote(e) {
    e.preventDefault();
    if (!text.trim()) return;
    const next = [
      {
        id: Date.now(),
        author: name.trim() || "Viewer",
        text: text.trim(),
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
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-base sm:text-lg font-bold text-white">
          <MessageSquare className="h-4 w-4 sm:h-5 sm:w-5 text-violet-400" />
          Episode {episodeNumber || 1} Discussion
        </h3>
        {!hasGiscus && !hasDisqus && (
          <span className="text-[11px] text-zinc-400">
            Local notes (set Disqus/Giscus in Railway for global comments)
          </span>
        )}
      </div>

      {hasGiscus ? (
        <div ref={containerRef} className="min-h-[120px]" />
      ) : hasDisqus ? (
        <div id="disqus_thread" ref={containerRef} className="min-h-[120px]" />
      ) : (
        <div className="space-y-4">
          <form onSubmit={handleAddNote} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Name (optional)"
              className="sm:w-36 rounded-xl border border-white/15 bg-black/45 px-3 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-violet-400"
            />
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={`Write a note or comment on Episode ${episodeNumber || 1}...`}
              className="flex-1 rounded-xl border border-white/15 bg-black/45 px-3 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-violet-400"
            />
            <button
              type="submit"
              className="flex items-center justify-center gap-1.5 rounded-xl glass-pill-active px-4 py-2 text-xs font-bold text-white"
            >
              <Send className="h-3.5 w-3.5" /> Post
            </button>
          </form>

          {notes.length === 0 ? (
            <p className="text-xs text-zinc-500">No comments yet for this episode.</p>
          ) : (
            <div className="space-y-2">
              {notes.map((n) => (
                <div
                  key={n.id}
                  className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-1">
                    <span className="font-bold text-violet-300">{n.author}</span>
                    <span>{n.createdAt}</span>
                  </div>
                  <p className="text-zinc-200 leading-relaxed">{n.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
