import { useEffect, useState } from "react";
import { Star, MessageSquarePlus, Eye, EyeOff } from "lucide-react";
import { getCloudAuth } from "../lib/cloudSync";
import { getLocalProfile } from "../lib/storage";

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
            maxLength={600}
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
            return (
              <div
                key={r.id}
                className="rounded-2xl bg-white/[0.04] border border-white/10 p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-bold ${r.verified ? "text-violet-300" : "text-zinc-200"}`}>
                    {r.author}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-black/50 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                    <Star className="h-3 w-3 fill-amber-300" /> {r.rating}/10
                  </span>
                </div>
                {isHidden ? (
                  <button
                    type="button"
                    onClick={() => setRevealed((prev) => ({ ...prev, [r.id]: true }))}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/5 px-3 py-2 text-xs text-zinc-300 hover:text-white"
                  >
                    <Eye className="h-3.5 w-3.5" /> Spoiler hidden — click to reveal
                  </button>
                ) : (
                  <div className="space-y-1">
                    <p className="text-xs text-zinc-300 leading-relaxed">{r.text}</p>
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
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
