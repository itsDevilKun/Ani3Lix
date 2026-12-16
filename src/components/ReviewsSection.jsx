import { useEffect, useState } from "react";
import { Star, MessageSquarePlus, Eye, EyeOff, Pencil, Trash2, ThumbsUp, Check, X } from "lucide-react";
import { getCloudAuth } from "../lib/cloudSync";
import { getLocalProfile } from "../lib/storage";
import RichText from "./RichText";

export default function ReviewsSection({ animeId, cloudEnabled }) {
  const [reviews, setReviews] = useState([]);
  const [avgRating, setAvgRating] = useState(0);
  const [count, setCount] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [rating, setRating] = useState(9);
  const [text, setText] = useState("");
  const [spoiler, setSpoiler] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [revealed, setRevealed] = useState({});
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState("");
  const [editRating, setEditRating] = useState(9);
  const [editSpoiler, setEditSpoiler] = useState(false);

  const cloudAuth = getCloudAuth();
  const selfHandle = cloudAuth?.user?.username ? `@${cloudAuth.user.username.toLowerCase()}` : "";

  const recomputeAvg = (list) =>
    list.length
      ? Number((list.reduce((s, r) => s + (Number(r.rating) || 0), 0) / list.length).toFixed(1))
      : 0;

  useEffect(() => {
    if (!animeId || !cloudEnabled) return;
    fetch(`/api/reviews/${animeId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setReviews(Array.isArray(d.reviews) ? d.reviews : []);
        setAvgRating(Number(d.avgRating) || 0);
        setCount(Number(d.count) || 0);
      })
      .catch(() => {});
  }, [animeId, cloudEnabled]);

  if (!cloudEnabled) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    const trimmed = text.trim();
    if (trimmed.length < 5 || submitting) {
      setError("Review must be at least 5 characters");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const token = getCloudAuth()?.token;
      const profile = getLocalProfile();
      const headers = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`/api/reviews/${animeId}`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          rating,
          text: trimmed,
          spoiler,
          author: profile?.displayName || profile?.name || "Viewer",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to post review");
      if (data.review) {
        const next = [data.review, ...reviews];
        setReviews(next);
        setCount(next.length);
        setAvgRating(
          Number((next.reduce((s, r) => s + (Number(r.rating) || 0), 0) / next.length).toFixed(1))
        );
      }
      setText("");
      setSpoiler(false);
      setShowForm(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveEdit(id) {
    const trimmed = editText.trim();
    if (trimmed.length < 5) {
      setError("Review must be at least 5 characters");
      return;
    }
    try {
      const token = getCloudAuth()?.token;
      const res = await fetch(`/api/reviews/${animeId}/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ text: trimmed, rating: editRating, spoiler: editSpoiler }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to edit review");
      if (data.review) {
        const next = reviews.map((r) => (r.id === id ? data.review : r));
        setReviews(next);
        setAvgRating(recomputeAvg(next));
      }
      setEditingId(null);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDelete(id) {
    try {
      const token = getCloudAuth()?.token;
      const res = await fetch(`/api/reviews/${animeId}/${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to delete review");
      }
      const next = reviews.filter((r) => r.id !== id);
      setReviews(next);
      setCount(next.length);
      setAvgRating(recomputeAvg(next));
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleLike(id) {
    const token = getCloudAuth()?.token;
    if (!token) return;
    try {
      const res = await fetch(`/api/reviews/${animeId}/${encodeURIComponent(id)}/like`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.review) {
        setReviews((prev) => prev.map((r) => (r.id === id ? data.review : r)));
      }
    } catch {}
  }

  return (
    <section className="rounded-3xl glass-panel p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <h3 className="text-sm sm:text-base font-bold text-white">Community Reviews</h3>
          {count > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full glass-pill-active px-2.5 py-0.5 text-xs font-bold text-amber-300">
              <Star className="h-3 w-3 fill-amber-300" />
              {avgRating} / 10 ({count})
            </span>
          )}
        </div>
        {getCloudAuth()?.token ? (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-full glass-pill px-3 py-1.5 text-xs font-semibold text-zinc-100 hover:text-white"
          >
            <MessageSquarePlus className="h-3.5 w-3.5 text-violet-300" />
            {showForm ? "Cancel" : "Write Review"}
          </button>
        ) : (
          <a
            href="/profile"
            className="inline-flex items-center gap-1.5 rounded-full glass-pill px-3 py-1.5 text-xs font-semibold text-zinc-300 hover:text-white"
          >
            Sign in to Review
          </a>
        )}
      </div>

      {showForm && getCloudAuth()?.token && (
        <form onSubmit={handleSubmit} className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-300">Your Score: {rating}/10</span>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setRating(n)}
                  className={`h-6 w-6 rounded-full text-[11px] font-bold transition ${
                    n <= rating
                      ? "glass-pill-active text-amber-300"
                      : "bg-white/5 text-zinc-400 hover:text-white"
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <textarea
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={1500}
            placeholder="Share your thoughts on this anime..."
            className="w-full rounded-xl border border-white/15 bg-black/40 p-2.5 text-xs text-white placeholder-zinc-500 outline-none focus:border-violet-400"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-zinc-300 select-none">
              <input
                type="checkbox"
                checked={spoiler}
                onChange={(e) => setSpoiler(e.target.checked)}
                className="accent-violet-600 rounded"
              />
              Contains Spoilers
            </label>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-full glass-pill-active px-4 py-1.5 text-xs font-bold text-white disabled:opacity-50"
            >
              {submitting ? "Posting..." : "Post Review"}
            </button>
          </div>
          {error && <p className="text-xs text-rose-400">{error}</p>}
        </form>
      )}

      {reviews.length === 0 ? (
        <p className="text-xs text-zinc-400">
          No community reviews yet. Be the first to rate and review!
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {reviews.slice(0, 6).map((r) => {
            const isHidden = r.spoiler && !revealed[r.id];
            const isMine = Boolean(selfHandle && String(r.author || "").toLowerCase() === selfHandle);
            const isEditing = editingId === r.id;
            const likes = Array.isArray(r.likes) ? r.likes : [];
            const liked = Boolean(selfHandle && likes.includes(selfHandle));
            return (
              <div
                key={r.id}
                className="rounded-2xl bg-white/[0.04] border border-white/10 p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`truncate text-xs font-bold ${r.verified ? "text-violet-300" : "text-zinc-200"}`}>
                      {r.author}
                    </span>
                    {r.editedAt && <span className="text-[10px] italic text-zinc-500">(edited)</span>}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="inline-flex items-center gap-1 rounded-full bg-black/50 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                      <Star className="h-3 w-3 fill-amber-300" /> {r.rating}/10
                    </span>
                    {isMine && !isEditing && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(r.id);
                            setEditText(r.text);
                            setEditRating(Number(r.rating) || 9);
                            setEditSpoiler(Boolean(r.spoiler));
                          }}
                          title="Edit review"
                          className="p-0.5 text-zinc-400 hover:text-white"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(r.id)}
                          title="Delete review"
                          className="p-0.5 text-zinc-400 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
                {isEditing ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-1">
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setEditRating(n)}
                          className={`h-5 w-5 rounded-full text-[10px] font-bold ${
                            n <= editRating ? "glass-pill-active text-amber-300" : "bg-white/5 text-zinc-400"
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                    <textarea
                      rows={3}
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      maxLength={1500}
                      className="w-full rounded-xl border border-white/20 bg-black/50 p-2 text-xs text-white outline-none focus:border-violet-400"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300">
                        <input
                          type="checkbox"
                          checked={editSpoiler}
                          onChange={(e) => setEditSpoiler(e.target.checked)}
                          className="accent-violet-600 rounded"
                        />
                        Spoilers
                      </label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(r.id)}
                          className="inline-flex items-center gap-1 rounded-full glass-pill-active px-2.5 py-1 text-[11px] font-bold text-white"
                        >
                          <Check className="h-3 w-3" /> Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="inline-flex items-center gap-1 rounded-full glass-pill px-2.5 py-1 text-[11px] text-zinc-300"
                        >
                          <X className="h-3 w-3" /> Cancel
                        </button>
                      </div>
                    </div>
                  </div>
                ) : isHidden ? (
                  <button
                    type="button"
                    onClick={() => setRevealed((prev) => ({ ...prev, [r.id]: true }))}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/5 px-3 py-2 text-xs text-zinc-300 hover:text-white"
                  >
                    <Eye className="h-3.5 w-3.5" /> Spoiler hidden — click to reveal
                  </button>
                ) : (
                  <div className="space-y-1.5">
                    <p className="text-xs text-zinc-300 leading-relaxed break-words">
                      <RichText text={r.text} />
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleLike(r.id)}
                        disabled={!cloudAuth?.token}
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                          liked
                            ? "glass-pill-active text-white"
                            : "bg-white/5 text-zinc-400 hover:text-white disabled:opacity-60"
                        }`}
                      >
                        <ThumbsUp className="h-2.5 w-2.5" />
                        {likes.length > 0 ? `${likes.length} Helpful` : "Helpful"}
                      </button>
                      {r.spoiler && (
                        <button
                          type="button"
                          onClick={() => setRevealed((prev) => ({ ...prev, [r.id]: false }))}
                          className="inline-flex items-center gap-1 text-[10px] text-zinc-500 hover:text-zinc-300"
                        >
                          <EyeOff className="h-3 w-3" /> Hide spoiler
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
