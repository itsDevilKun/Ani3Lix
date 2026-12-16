import { useEffect, useRef, useState } from "react";
import { MessageSquare, Send, CheckCircle2, Globe, Pencil, Trash2, Reply, ThumbsUp, Check, X } from "lucide-react";
import { useSiteConfig } from "../lib/config";
import { getCloudAuth } from "../lib/cloudSync";
import { getAniListAuth } from "../lib/anilistSync";
import { getTelegramUser } from "../lib/telegram";
import { getLocalProfile } from "../lib/storage";
import RichText from "./RichText";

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
  const [replyTo, setReplyTo] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState("");
  const inputRef = useRef(null);
  const selfHandle = cloudAuth?.user?.username ? `@${cloudAuth.user.username.toLowerCase()}` : "";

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
            ...(replyTo?.author ? { replyTo } : {}),
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "Failed to post comment");
        if (json.comment) {
          setNotes((prev) => [json.comment, ...prev]);
        }
        setText("");
        setReplyTo(null);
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

  function startReply(n) {
    setReplyTo({
      id: n.id,
      author: n.author,
      preview: String(n.text || "").slice(0, 70),
    });
    const mention = n.author?.startsWith("@") ? `${n.author} ` : `@${n.author} `;
    setText((prev) => (prev.startsWith(mention) ? prev : `${mention}${prev}`).slice(0, 800));
    inputRef.current?.focus();
  }

  async function handleSaveEdit(id) {
    const trimmed = editText.trim();
    if (!trimmed) return;
    if (mode === "cloud" && hasCloud) {
      try {
        const res = await fetch(`/api/comments/${animeId}/${epNum}/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            ...(cloudAuth?.token ? { Authorization: `Bearer ${cloudAuth.token}` } : {}),
          },
          body: JSON.stringify({ text: trimmed }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "Failed to edit");
        if (json.comment) {
          setNotes((prev) => prev.map((x) => (x.id === id ? json.comment : x)));
        }
        setEditingId(null);
      } catch (err) {
        setPostError(err.message);
      }
      return;
    }
    const next = notes.map((x) => (x.id === id ? { ...x, text: trimmed, editedAt: Date.now() } : x));
    setNotes(next);
    setEditingId(null);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {}
  }

  async function handleDelete(id) {
    if (mode === "cloud" && hasCloud) {
      try {
        const res = await fetch(`/api/comments/${animeId}/${epNum}/${encodeURIComponent(id)}`, {
          method: "DELETE",
          headers: cloudAuth?.token ? { Authorization: `Bearer ${cloudAuth.token}` } : {},
        });
        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          throw new Error(json.error || "Failed to delete");
        }
        setNotes((prev) => prev.filter((x) => x.id !== id));
      } catch (err) {
        setPostError(err.message);
      }
      return;
    }
    const next = notes.filter((x) => x.id !== id);
    setNotes(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {}
  }

  async function handleLike(id) {
    if (mode !== "cloud" || !hasCloud || !cloudAuth?.token) return;
    try {
      const res = await fetch(`/api/comments/${animeId}/${epNum}/${encodeURIComponent(id)}/like`, {
        method: "POST",
        headers: { Authorization: `Bearer ${cloudAuth.token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.comment) {
        setNotes((prev) => prev.map((x) => (x.id === id ? json.comment : x)));
      }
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
          <form onSubmit={handleAddNote} className="space-y-2">
            {replyTo?.author && (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.04] border border-violet-500/30 px-3 py-1.5 text-[11px] text-zinc-300">
                <span className="truncate">
                  Replying to <strong className="text-violet-300">{replyTo.author}</strong>: {replyTo.preview}
                </span>
                <button type="button" onClick={() => setReplyTo(null)} className="text-zinc-400 hover:text-white">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-2">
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
                ref={inputRef}
                type="text"
                maxLength={800}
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
            </div>
          </form>
          )}

          {postError && <p className="text-xs font-semibold text-rose-400">{postError}</p>}

          {notes.length === 0 ? (
            <p className="text-xs text-zinc-500">No comments yet for this episode. Be the first!</p>
          ) : (
            <div className="space-y-2">
              {notes.map((n) => {
                const isMine =
                  mode === "local" ||
                  Boolean(selfHandle && String(n.author || "").toLowerCase() === selfHandle);
                const isEditing = editingId === n.id;
                const likes = Array.isArray(n.likes) ? n.likes : [];
                const liked = Boolean(selfHandle && likes.includes(selfHandle));
                return (
                <div
                  key={n.id}
                  className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between text-[11px] text-zinc-400">
                    <span className="inline-flex items-center gap-1 font-bold text-violet-300">
                      {n.author}
                      {n.verified && (
                        <CheckCircle2 className="h-3 w-3 text-emerald-400" title="Verified Ani3Lix Cloud User" />
                      )}
                    </span>
                    <div className="flex items-center gap-2">
                      {n.editedAt && <span className="text-[10px] italic text-zinc-500">(edited)</span>}
                      <span>{formatCommentTime(n.createdAt)}</span>
                      {cloudAuth?.token && (
                        <button
                          type="button"
                          onClick={() => startReply(n)}
                          title="Reply / @mention"
                          className="text-zinc-400 hover:text-white"
                        >
                          <Reply className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {isMine && !isEditing && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(n.id);
                              setEditText(n.text);
                            }}
                            title="Edit comment"
                            className="text-zinc-400 hover:text-white"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(n.id)}
                            title="Delete comment"
                            className="text-zinc-400 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  {n.replyTo?.author && (
                    <div className="rounded-lg border-l-2 border-violet-400/70 bg-white/[0.04] px-2 py-1 text-[10px] text-zinc-400 truncate">
                      <span className="font-semibold text-violet-300">{n.replyTo.author}</span>: {n.replyTo.preview}
                    </div>
                  )}
                  {isEditing ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        maxLength={800}
                        className="min-w-0 flex-1 rounded-lg border border-white/20 bg-black/50 px-2.5 py-1.5 text-xs text-white outline-none focus:border-violet-400"
                      />
                      <button type="button" onClick={() => handleSaveEdit(n.id)} className="rounded-lg glass-pill-active p-1.5 text-white">
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" onClick={() => setEditingId(null)} className="rounded-lg glass-pill p-1.5 text-zinc-300">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <p className="text-zinc-200 leading-relaxed break-words">
                      <RichText
                        text={n.text}
                        onMentionClick={(mention) => {
                          if (!cloudAuth?.token) return;
                          setText((prev) => (prev ? `${prev} ${mention} ` : `${mention} `).slice(0, 800));
                          inputRef.current?.focus();
                        }}
                      />
                    </p>
                  )}
                  {mode === "cloud" && hasCloud && (
                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => handleLike(n.id)}
                        disabled={!cloudAuth?.token}
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                          liked
                            ? "glass-pill-active text-white"
                            : "bg-white/5 text-zinc-400 hover:text-white disabled:opacity-60"
                        }`}
                      >
                        <ThumbsUp className="h-2.5 w-2.5" />
                        {likes.length > 0 ? likes.length : "Helpful"}
                      </button>
                    </div>
                  )}
                </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
