import { useEffect, useRef, useState } from "react";
import { MessageCircle, Send, X, Radio, Play, Tag, Users } from "lucide-react";
import { getCloudAuth } from "../lib/cloudSync";
import { getHistory, getLocalProfile } from "../lib/storage";
import { pickTitle } from "../lib/api";

function formatAgo(ts) {
  const sec = Math.max(1, Math.floor((Date.now() - Number(ts || 0)) / 1000));
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  return `${Math.floor(hr / 24)}d`;
}

const QUICK_CHIPS = ["🔥", "😭", "❤️", "💀", "Peak!"];

export default function GlobalChatDrawer({ navigate, cloudEnabled }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState("chat");
  const [messages, setMessages] = useState([]);
  const [pulseItems, setPulseItems] = useState([]);
  const [activeUsers, setActiveUsers] = useState(0);
  const [text, setText] = useState("");
  const [attachCurrent, setAttachCurrent] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const listEndRef = useRef(null);
  const drawerRef = useRef(null);

  const latestWatched = open ? getHistory()[0] : null;

  const loadChat = async () => {
    try {
      const res = await fetch("/api/chat");
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.messages)) setMessages(data.messages);
      if (Number.isFinite(data.activeUsers)) setActiveUsers(data.activeUsers);
    } catch {}
  };

  const loadPulse = async () => {
    try {
      const res = await fetch("/api/pulse");
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.items)) setPulseItems(data.items);
      if (Number.isFinite(data.activeUsers)) setActiveUsers(data.activeUsers);
    } catch {}
  };

  // Light initial online count fetch
  useEffect(() => {
    fetch("/api/stats")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Number.isFinite(d?.activeUsers)) setActiveUsers(d.activeUsers);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!open) return;
    if (tab === "chat") {
      loadChat();
      const t = setInterval(loadChat, 6000);
      return () => clearInterval(t);
    }
    loadPulse();
    const t = setInterval(loadPulse, 25000);
    return () => clearInterval(t);
  }, [open, tab]);

  useEffect(() => {
    if (open && tab === "chat") {
      listEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, open, tab]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e) => {
      if (drawerRef.current && !drawerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onVideoPlay = () => setOpen(false);
    document.addEventListener("pointerdown", onOutside);
    window.addEventListener("ani3lix:video-play", onVideoPlay);
    return () => {
      document.removeEventListener("pointerdown", onOutside);
      window.removeEventListener("ani3lix:video-play", onVideoPlay);
    };
  }, [open]);

  async function handleSend(e) {
    e?.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setError("");
    try {
      const token = getCloudAuth()?.token;
      const profile = getLocalProfile();
      const headers = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;

      const payload = {
        text: trimmed,
        author: profile?.displayName || profile?.name || "Viewer",
      };
      if (attachCurrent && latestWatched?.id) {
        payload.animeTag = {
          id: latestWatched.id,
          title: pickTitle(latestWatched.title),
          ep: latestWatched.episodeNumber || null,
        };
      }

      const res = await fetch("/api/chat", {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to send");
      if (data.message) {
        setMessages((prev) => [...prev, data.message].slice(-60));
      }
      setText("");
      setAttachCurrent(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      {/* Floating Chat Button (bottom-left) */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open Global Chat & Live Pulse"
          className="fixed bottom-20 left-3 z-40 md:bottom-6 md:left-6 inline-flex items-center gap-2 rounded-full bg-zinc-950/90 backdrop-blur-xl border border-white/20 px-3.5 py-2 text-xs font-bold text-white shadow-2xl transition hover:scale-105 active:scale-95"
        >
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
          </span>
          <MessageCircle className="h-4 w-4 text-violet-300" />
          <span className="hidden sm:inline">Global Chat</span>
          {activeUsers > 0 && (
            <span
              title={`${activeUsers} online now`}
              className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300"
            >
              <Users className="h-2.5 w-2.5" />
              {activeUsers}
            </span>
          )}
        </button>
      )}

      {/* Glass Drawer */}
      {open && (
        <div
          ref={drawerRef}
          className="fixed bottom-20 left-3 right-3 sm:right-auto z-50 md:bottom-6 md:left-6 w-auto sm:w-96 max-h-[72vh] flex flex-col rounded-3xl glass-menu border border-white/20 shadow-2xl overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTab("chat")}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition ${
                  tab === "chat" ? "glass-pill-active text-white" : "glass-pill text-zinc-300"
                }`}
              >
                <MessageCircle className="h-3.5 w-3.5" />
                Chat
              </button>
              <button
                type="button"
                onClick={() => setTab("pulse")}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition ${
                  tab === "pulse" ? "glass-pill-active text-white" : "glass-pill text-zinc-300"
                }`}
              >
                <Radio className="h-3.5 w-3.5" />
                Live Pulse
              </button>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                <Users className="h-3 w-3" /> {activeUsers || 1}
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close Chat"
                className="rounded-full glass-pill p-1.5 text-zinc-300 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {tab === "chat" ? (
            <>
              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-3 space-y-2.5 min-h-[220px] max-h-[44vh]">
                {!cloudEnabled ? (
                  <p className="py-8 text-center text-xs text-zinc-400">
                    Global Chat requires Upstash Redis to be configured.
                  </p>
                ) : messages.length === 0 ? (
                  <p className="py-8 text-center text-xs text-zinc-400">
                    No messages yet — say hi to the Ani3Lix community!
                  </p>
                ) : (
                  messages.map((m) => (
                    <div key={m.id} className="rounded-2xl bg-white/[0.05] border border-white/10 px-3 py-2 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className={`font-bold ${m.verified ? "text-violet-300" : "text-zinc-200"}`}>
                          {m.author}
                        </span>
                        <span className="text-[10px] text-zinc-500">{formatAgo(m.createdAt)}</span>
                      </div>
                      <p className="text-xs text-zinc-100 break-words leading-relaxed">{m.text}</p>
                      {m.animeTag?.id && (
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            navigate(
                              `/watch/${m.animeTag.id}${m.animeTag.ep ? `?ep=${m.animeTag.ep}` : ""}`
                            );
                          }}
                          className="inline-flex items-center gap-1 rounded-full glass-pill-active px-2.5 py-0.5 text-[10px] font-semibold text-white"
                        >
                          <Play className="h-2.5 w-2.5 fill-white" />
                          <span className="truncate max-w-[180px]">{m.animeTag.title}</span>
                          {m.animeTag.ep ? <span>• Ep {m.animeTag.ep}</span> : null}
                        </button>
                      )}
                    </div>
                  ))
                )}
                <div ref={listEndRef} />
              </div>

              {/* Composer */}
              {cloudEnabled && (
                !getCloudAuth()?.token ? (
                  <div className="border-t border-white/10 p-3 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-zinc-400">Sign in to send messages</span>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        navigate("/profile");
                      }}
                      className="rounded-full glass-pill-active px-3 py-1.5 text-[11px] font-bold text-white"
                    >
                      Sign In
                    </button>
                  </div>
                ) : (
                <form onSubmit={handleSend} className="border-t border-white/10 p-3 space-y-2">
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {QUICK_CHIPS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => setText((prev) => (prev ? `${prev} ${chip}` : chip).slice(0, 300))}
                        className="shrink-0 rounded-full glass-pill px-2.5 py-0.5 text-[11px] font-semibold text-zinc-200 hover:text-white"
                      >
                        {chip}
                      </button>
                    ))}
                    {latestWatched?.id && (
                      <button
                        type="button"
                        onClick={() => setAttachCurrent((v) => !v)}
                        className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold transition ${
                          attachCurrent ? "glass-pill-active text-white" : "glass-pill text-zinc-300"
                        }`}
                      >
                        <Tag className="h-2.5 w-2.5" />
                        Tag Ep {latestWatched.episodeNumber || 1}
                      </button>
                    )}
                  </div>
                  {error && <p className="text-[11px] text-rose-400">{error}</p>}
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      maxLength={300}
                      placeholder="Chat with anime fans..."
                      className="min-w-0 flex-1 rounded-full border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white placeholder-zinc-400 outline-none focus:border-violet-400"
                    />
                    <button
                      type="submit"
                      disabled={sending || !text.trim()}
                      aria-label="Send message"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full glass-pill-active text-white disabled:opacity-40"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </form>
                )
              )}
            </>
          ) : (
            <div className="flex-1 overflow-y-auto p-3 space-y-2 min-h-[240px] max-h-[52vh]">
              {pulseItems.length === 0 ? (
                <p className="py-8 text-center text-xs text-zinc-400">
                  No recent streams yet — start watching an episode to appear here!
                </p>
              ) : (
                pulseItems.map((item) => {
                  const isLive = Date.now() - Number(item.updatedAt || 0) < 30 * 60_000;
                  return (
                  <button
                    key={`${item.animeId}-${item.episodeNumber}-${item.updatedAt}`}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      navigate(`/watch/${item.animeId}?ep=${item.episodeNumber}`);
                    }}
                    className="flex w-full items-center gap-3 rounded-2xl bg-white/[0.05] border border-white/10 p-2 text-left transition hover:border-violet-400/50"
                  >
                    {item.coverImage && (
                      <img
                        src={item.coverImage}
                        alt={item.title}
                        className="h-12 w-9 shrink-0 rounded-lg object-cover"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-white">{item.title}</p>
                      <p className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                        {isLive && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" />}
                        <span className="truncate">
                          {item.author} {isLive ? "watching" : "watched"}{" "}
                          <span className="text-violet-300 font-semibold">Ep {item.episodeNumber}</span>
                        </span>
                      </p>
                    </div>
                    <span className="text-[10px] text-zinc-500">{formatAgo(item.updatedAt)}</span>
                  </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
