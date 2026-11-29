import { Sparkles, X, CheckCircle2 } from "lucide-react";
import { CHANGELOG, APP_VERSION } from "../lib/changelog";

const BADGE_COLORS = {
  Added: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
  Improved: "bg-violet-500/20 text-violet-300 border-violet-500/30",
  Fixed: "bg-amber-500/20 text-amber-300 border-amber-500/30",
};

export default function UpdateModal({ open, onClose }) {
  if (!open) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[82vh] flex flex-col overflow-hidden rounded-3xl glass-menu"
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl glass-pill-active text-white">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white">What's New in Ani3Lix</h2>
              <p className="text-[11px] text-zinc-400">Latest version v{APP_VERSION}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close update notes"
            className="rounded-full glass-pill p-1.5 text-zinc-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {CHANGELOG.map((release, idx) => (
            <div
              key={release.version}
              className={`space-y-2.5 ${idx > 0 ? "border-t border-white/10 pt-4" : ""}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-full glass-pill-active px-2.5 py-0.5 text-[11px] font-bold text-white">
                    v{release.version}
                  </span>
                  <h3 className="text-sm font-bold text-white">{release.title}</h3>
                </div>
                <span className="text-[11px] text-zinc-400 shrink-0">{release.date}</span>
              </div>

              <ul className="space-y-2">
                {release.changes.map((c, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs text-zinc-200 leading-relaxed">
                    <span
                      className={`mt-0.5 shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
                        BADGE_COLORS[c.type] || BADGE_COLORS.Improved
                      }`}
                    >
                      {c.type}
                    </span>
                    <span>{c.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="border-t border-white/10 px-5 py-3 flex justify-end">
          <button
            onClick={onClose}
            className="flex items-center gap-1.5 rounded-full glass-pill-active px-5 py-2 text-xs font-bold text-white transition hover:brightness-110"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
