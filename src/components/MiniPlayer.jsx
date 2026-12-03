import { useEffect, useRef, useState } from "react";
import { Play, Pause, Maximize2, X, Loader2 } from "lucide-react";
import { buildProxyStreamUrl } from "../lib/api";

export default function MiniPlayer({ miniPlayer, onClose, onExpand }) {
  const videoRef = useRef(null);
  const hlsRef = useRef(null);
  const [playing, setPlaying] = useState(true);
  const [buffering, setBuffering] = useState(true);
  const [currentTime, setCurrentTime] = useState(miniPlayer?.currentTime || 0);
  const [duration, setDuration] = useState(0);

  const source = miniPlayer?.source;
  const proxiedUrl = source
    ? buildProxyStreamUrl(source.url, source.headers, source.playlistKey)
    : "";

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !proxiedUrl) return;

    let cancelled = false;
    const seekStart = Number(miniPlayer?.currentTime || 0);

    const attachPlayback = async () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }

      const isHls = source?.isM3U8 !== false && !proxiedUrl.includes(".mp4");
      if (isHls) {
        const { default: Hls } = await import("hls.js");
        if (cancelled || !videoRef.current) return;
        if (Hls.isSupported()) {
          const hls = new Hls({ enableWorker: true, lowLatencyMode: false });
          hlsRef.current = hls;
          hls.loadSource(proxiedUrl);
          hls.attachMedia(video);
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            if (seekStart > 2) video.currentTime = seekStart;
            video.play().catch(() => setPlaying(false));
          });
          return;
        }
      }

      video.src = proxiedUrl;
      const onLoaded = () => {
        if (seekStart > 2) video.currentTime = seekStart;
        video.play().catch(() => setPlaying(false));
      };
      video.addEventListener("loadedmetadata", onLoaded, { once: true });
    };

    attachPlayback();
    return () => {
      cancelled = true;
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      video.removeAttribute("src");
      video.load();
    };
  }, [proxiedUrl]);

  if (!miniPlayer || !proxiedUrl) return null;

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  function togglePlay() {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  }

  return (
    <div className="fixed bottom-20 right-3 z-50 md:bottom-5 md:right-5 w-72 sm:w-80 rounded-2xl glass-panel border border-white/20 shadow-2xl overflow-hidden">
      <div className="relative aspect-video bg-black cursor-pointer" onClick={togglePlay}>
        <video
          ref={videoRef}
          playsInline
          onPlay={() => {
            setPlaying(true);
            setBuffering(false);
          }}
          onPause={() => setPlaying(false)}
          onWaiting={() => setBuffering(true)}
          onPlaying={() => setBuffering(false)}
          onCanPlay={() => setBuffering(false)}
          onError={() => setBuffering(false)}
          onTimeUpdate={(e) => {
            setCurrentTime(e.currentTarget.currentTime);
            if (Number.isFinite(e.currentTarget.duration)) {
              setDuration(e.currentTarget.duration);
            }
          }}
          className="h-full w-full object-contain"
        />

        {buffering && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/30">
            <Loader2 className="h-6 w-6 animate-spin text-violet-300" />
          </div>
        )}

        <div className="absolute top-2 right-2 flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => onExpand?.(videoRef.current?.currentTime || currentTime)}
            title="Expand to full player"
            className="rounded-full bg-black/65 p-1.5 text-white hover:bg-black/85 transition"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close Mini Player"
            className="rounded-full bg-black/65 p-1.5 text-white hover:bg-black/85 transition"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Thin progress bar */}
        <div className="absolute inset-x-0 bottom-0 h-1 bg-white/15">
          <div
            className="h-full bg-violet-500 transition-[width] duration-150"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 px-3 py-2 glass-bar">
        <button
          type="button"
          onClick={() => onExpand?.(videoRef.current?.currentTime || currentTime)}
          className="min-w-0 flex-1 text-left"
        >
          <p className="truncate text-xs font-bold text-white">{miniPlayer.animeTitle}</p>
          <p className="text-[11px] text-zinc-400">Episode {miniPlayer.episodeNumber}</p>
        </button>
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? "Pause" : "Play"}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full glass-pill-active text-white"
        >
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 ml-0.5" />}
        </button>
      </div>
    </div>
  );
}
