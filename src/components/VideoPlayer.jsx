import { useEffect, useRef, useState } from "react";
import Hls from "hls.js";
import {
  SkipBack,
  SkipForward,
  AlertCircle,
  Loader2,
  Captions,
  FastForward,
  MonitorPlay,
} from "lucide-react";
import { buildProxyStreamUrl } from "../lib/api";

export default function VideoPlayer({
  source,
  embed,
  subtitles = [],
  intro,
  outro,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  autoNext,
  onToggleAutoNext,
  initialTime = 0,
  onProgress,
  onSourceError,
  loading,
  error,
}) {
  const videoRef = useRef(null);
  const hlsRef = useRef(null);
  const onSourceErrorRef = useRef(onSourceError);
  onSourceErrorRef.current = onSourceError;

  const [levels, setLevels] = useState([]);
  const [currentLevel, setCurrentLevel] = useState(-1);
  const [playerError, setPlayerError] = useState(null);
  const [currentTime, setCurrentTime] = useState(0);

  // HTML5 <track> supports .vtt; skip raw .ass/.ssa tracks
  const vttSubtitles = subtitles.filter((s) => !/\.(ass|ssa)(\?|$)/i.test(s.url));
  const [activeSub, setActiveSub] = useState(() =>
    vttSubtitles.findIndex((s) => s.isDefault)
  );

  const useEmbed = !source && Boolean(embed?.url);
  const proxiedUrl = source
    ? buildProxyStreamUrl(source.url, source.headers, source.playlistKey)
    : "";

  useEffect(() => {
    setActiveSub(vttSubtitles.findIndex((s) => s.isDefault));
  }, [subtitles]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !proxiedUrl || useEmbed) return;

    setPlayerError(null);
    setLevels([]);
    setCurrentLevel(-1);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const seekInitial = () => {
      if (initialTime > 5 && Number.isFinite(video.duration) && initialTime < video.duration - 10) {
        video.currentTime = initialTime;
      }
    };

    if (source.isM3U8 && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        startFragPrefetch: true,
        maxBufferLength: 30,
        manifestLoadingTimeOut: 10000,
        fragLoadingTimeOut: 15000,
      });
      hlsRef.current = hls;
      hls.loadSource(proxiedUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        setLevels(data.levels || []);
        seekInitial();
        video.play().catch(() => {});
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
            return;
          }
          if (onSourceErrorRef.current?.()) {
            return;
          }
          setPlayerError("Stream failed on this server — try another server or provider below.");
        }
      });

      return () => {
        hls.destroy();
        hlsRef.current = null;
      };
    }

    // Native HLS (Safari) or direct MP4
    video.src = proxiedUrl;
    const onLoaded = () => {
      seekInitial();
      video.play().catch(() => {});
    };
    const onErr = () => {
      if (onSourceErrorRef.current?.()) return;
      setPlayerError("Failed to load media stream — try another server or provider below.");
    };
    video.addEventListener("loadedmetadata", onLoaded);
    video.addEventListener("error", onErr);
    return () => {
      video.removeEventListener("loadedmetadata", onLoaded);
      video.removeEventListener("error", onErr);
      video.removeAttribute("src");
      video.load();
    };
  }, [proxiedUrl, useEmbed, source?.isM3U8]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const video = videoRef.current;
      if (!video) return;

      if (e.code === "Space" || e.key.toLowerCase() === "k") {
        e.preventDefault();
        video.paused ? video.play() : video.pause();
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        if (document.fullscreenElement) document.exitFullscreen();
        else video.requestFullscreen?.();
      } else if (e.key.toLowerCase() === "m") {
        video.muted = !video.muted;
      } else if (e.code === "ArrowRight") {
        video.currentTime = Math.min(video.duration || 0, video.currentTime + 10);
      } else if (e.code === "ArrowLeft") {
        video.currentTime = Math.max(0, video.currentTime - 10);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Sync subtitle track selection
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const tracks = video.textTracks;
    for (let i = 0; i < tracks.length; i++) {
      tracks[i].mode = i === activeSub ? "showing" : "hidden";
    }
  }, [activeSub, vttSubtitles.length, proxiedUrl]);

  const showSkipIntro =
    intro && Number.isFinite(intro.start) && Number.isFinite(intro.end) &&
    currentTime >= intro.start && currentTime <= intro.end;

  const showSkipOutro =
    outro && Number.isFinite(outro.start) && Number.isFinite(outro.end) &&
    currentTime >= outro.start && currentTime <= outro.end;

  function handleQualityChange(levelIndex) {
    setCurrentLevel(levelIndex);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
    }
  }

  return (
    <div className="-mx-4 sm:mx-0 overflow-hidden sm:rounded-2xl border-y sm:border border-white/10 bg-black shadow-2xl">
      <div className="relative aspect-video w-full bg-zinc-950">
        {loading ? (
          <div className="flex h-full flex-col items-center justify-center gap-2.5 text-zinc-300">
            <Loader2 className="h-8 w-8 animate-spin text-violet-500" />
            <p className="text-xs sm:text-sm font-medium">Fetching stream sources...</p>
          </div>
        ) : error || playerError ? (
          <div className="flex h-full flex-col items-center justify-center gap-2.5 p-5 text-center">
            <AlertCircle className="h-9 w-9 text-violet-500" />
            <p className="max-w-md text-xs sm:text-sm font-medium text-zinc-200">
              {error || playerError}
            </p>
          </div>
        ) : useEmbed ? (
          <iframe
            src={embed.url}
            title={embed.label}
            allowFullScreen
            allow="autoplay; fullscreen; picture-in-picture"
            className="h-full w-full border-0"
          />
        ) : proxiedUrl ? (
          <>
            <video
              ref={videoRef}
              controls
              playsInline
              crossOrigin="anonymous"
              onTimeUpdate={(e) => {
                const t = e.currentTarget.currentTime;
                const d = e.currentTarget.duration;
                setCurrentTime(t);
                onProgress?.(t, d);
              }}
              onEnded={() => {
                if (autoNext && hasNext) onNext?.();
              }}
              className="h-full w-full bg-black"
            >
              {vttSubtitles.map((sub, i) => (
                <track
                  key={`${sub.url}-${i}`}
                  kind="subtitles"
                  label={sub.label}
                  srcLang={sub.lang}
                  src={buildProxyStreamUrl(sub.url)}
                  default={i === activeSub}
                />
              ))}
            </video>

            {(showSkipIntro || showSkipOutro) && (
              <button
                onClick={() => {
                  const target = showSkipIntro ? intro.end : outro.end;
                  if (videoRef.current) videoRef.current.currentTime = target;
                }}
                className="absolute bottom-14 right-3 z-20 flex items-center gap-1.5 rounded-xl border border-white/20 bg-black/80 px-3 py-1.5 text-xs font-bold text-white backdrop-blur-md transition hover:bg-violet-600"
              >
                <FastForward className="h-3.5 w-3.5" />
                {showSkipIntro ? "Skip Intro" : "Skip Outro"}
              </button>
            )}
          </>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-zinc-400">
            <MonitorPlay className="h-9 w-9 text-zinc-600" />
            <p className="text-xs sm:text-sm">Select an episode below to start streaming</p>
          </div>
        )}
      </div>

      {/* Compact Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-surface px-3 py-2 sm:px-4 text-xs">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            disabled={!hasPrev}
            onClick={onPrev}
            className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 font-medium text-zinc-200 transition hover:bg-white/10 disabled:opacity-35 disabled:pointer-events-none"
          >
            <SkipBack className="h-3.5 w-3.5" /> Prev
          </button>
          <button
            disabled={!hasNext}
            onClick={onNext}
            className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 font-medium text-zinc-200 transition hover:bg-white/10 disabled:opacity-35 disabled:pointer-events-none"
          >
            Next <SkipForward className="h-3.5 w-3.5" />
          </button>
          <label className="ml-1.5 flex cursor-pointer items-center gap-1.5 text-zinc-300 select-none">
            <input
              type="checkbox"
              checked={autoNext}
              onChange={(e) => onToggleAutoNext(e.target.checked)}
              className="accent-violet-600 rounded"
            />
            Auto-Next
          </label>
        </div>

        <div className="flex items-center gap-2">
          {levels.length > 0 && (
            <select
              value={currentLevel}
              onChange={(e) => handleQualityChange(Number(e.target.value))}
              className="rounded-lg border border-white/10 bg-zinc-900 px-2 py-1 text-xs font-medium text-zinc-200 outline-none"
            >
              <option value={-1}>Auto</option>
              {levels.map((lvl, i) => (
                <option key={i} value={i}>
                  {lvl.height ? `${lvl.height}p` : `L${i + 1}`}
                </option>
              ))}
            </select>
          )}

          {vttSubtitles.length > 0 && (
            <div className="flex items-center gap-1">
              <Captions className="h-3.5 w-3.5 text-zinc-400" />
              <select
                value={activeSub}
                onChange={(e) => setActiveSub(Number(e.target.value))}
                className="max-w-[110px] rounded-lg border border-white/10 bg-zinc-900 px-2 py-1 text-xs font-medium text-zinc-200 outline-none"
              >
                <option value={-1}>Subs: Off</option>
                {vttSubtitles.map((s, i) => (
                  <option key={i} value={i}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
