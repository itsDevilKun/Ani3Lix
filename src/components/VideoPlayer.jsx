import { useEffect, useRef, useState } from "react";
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  PictureInPicture2,
  Settings,
  SkipBack,
  SkipForward,
  AlertCircle,
  Loader2,
  Captions,
  FastForward,
  MonitorPlay,
  RectangleHorizontal,
  HelpCircle,
  RefreshCw,
  X,
  Sun,
  Minimize2,
  Undo2,
} from "lucide-react";
import { buildProxyStreamUrl } from "../lib/api";
import { getPlayerPrefs, setPlayerPrefs } from "../lib/storage";
import { isSafeHttpUrl } from "../lib/config";

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  }
  return `${m}:${String(rem).padStart(2, "0")}`;
}

function parseVttTimestamp(ts) {
  const m = String(ts).trim().match(/^(?:(\d+):)?(\d{2}):(\d{2})[.,](\d{3})$/);
  if (!m) return NaN;
  const h = Number(m[1] || 0);
  const min = Number(m[2]);
  const s = Number(m[3]);
  const ms = Number(m[4]);
  return h * 3600 + min * 60 + s + ms / 1000;
}

function parseVttCues(vttText) {
  const blocks = String(vttText || "")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/);
  const cues = [];
  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trimEnd());
    const timingIdx = lines.findIndex((l) => l.includes("-->"));
    if (timingIdx === -1) continue;
    const [rawStart, rawEnd] = lines[timingIdx].split("-->").map((s) => s.trim().split(/\s+/)[0]);
    const start = parseVttTimestamp(rawStart);
    const end = parseVttTimestamp(rawEnd);
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    const text = lines
      .slice(timingIdx + 1)
      .join("\n")
      .replace(/<[^>]+>/g, "")
      .trim();
    if (text) cues.push({ start, end, text });
  }
  return cues;
}

function parseAssTimestamp(ts) {
  const m = String(ts).trim().match(/^(\d+):(\d{2}):(\d{2})[.,](\d{2,3})$/);
  if (!m) return NaN;
  const h = Number(m[1]);
  const min = Number(m[2]);
  const s = Number(m[3]);
  const frac = m[4].length === 2 ? Number(m[4]) / 100 : Number(m[4]) / 1000;
  return h * 3600 + min * 60 + s + frac;
}

function parseAssCues(assText) {
  const cues = [];
  for (const line of String(assText || "").replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (!line.startsWith("Dialogue:")) continue;
    const parts = line.slice(9).split(",");
    if (parts.length < 10) continue;
    const start = parseAssTimestamp(parts[1]);
    const end = parseAssTimestamp(parts[2]);
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    const text = parts
      .slice(9)
      .join(",")
      .replace(/\{[^}]*\}/g, "")
      .replace(/\\N/gi, "\n")
      .replace(/\\n/g, "\n")
      .replace(/\\h/g, " ")
      .trim();
    if (text) cues.push({ start, end, text });
  }
  return cues;
}

function parseSubtitleText(txt) {
  if (!txt) return [];
  if (/^\s*\[Script Info\]|^Dialogue:/m.test(txt)) {
    const assCues = parseAssCues(txt);
    if (assCues.length > 0) return assCues;
  }
  return parseVttCues(txt);
}

export default function VideoPlayer({
  source,
  embed,
  preferredAudio = "sub",
  subtitles = [],
  intro,
  outro,
  hasPrev,
  hasNext,
  nextEpisodeNumber,
  onPrev,
  onNext,
  autoNext,
  onToggleAutoNext,
  theaterMode = false,
  onToggleTheater,
  initialTime = 0,
  onProgress,
  onSourceError,
  onRetryNext,
  onMinimize,
  loading,
  error,
}) {
  const containerRef = useRef(null);
  const videoRef = useRef(null);
  const hlsRef = useRef(null);
  const hideTimerRef = useRef(null);
  const lastTapRef = useRef({ time: 0, side: null });
  const holdTimerRef = useRef(null);
  const holdingSpeedRef = useRef(false);
  const touchGestureRef = useRef(null);
  const didSwipeRef = useRef(false);
  const skipBannerTimerRef = useRef(null);
  const seekToastTimerRef = useRef(null);
  const onSourceErrorRef = useRef(onSourceError);
  onSourceErrorRef.current = onSourceError;
  const navRef = useRef({ hasPrev, hasNext, onPrev, onNext });
  navRef.current = { hasPrev, hasNext, onPrev, onNext };

  const [levels, setLevels] = useState([]);
  const [currentLevel, setCurrentLevel] = useState(-1);
  const [audioTracks, setAudioTracks] = useState([]);
  const [currentAudioTrack, setCurrentAudioTrack] = useState(-1);
  const [playerError, setPlayerError] = useState(null);

  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const initialPrefs = useRef(getPlayerPrefs()).current;
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(initialPrefs.volume ?? 1);
  const [autoSkip, setAutoSkip] = useState(Boolean(initialPrefs.autoSkip));
  const [subSize, setSubSize] = useState(initialPrefs.subSize || "md");
  const [subColor, setSubColor] = useState(initialPrefs.subColor || "#ffffff");
  const [subBg, setSubBg] = useState(initialPrefs.subBg || "box");
  const [subOffset, setSubOffset] = useState(initialPrefs.subOffset || "normal");
  const [subDelay, setSubDelay] = useState(0);
  const [seekSeconds] = useState(initialPrefs.seekSeconds || 10);
  const seekSecondsRef = useRef(seekSeconds);
  seekSecondsRef.current = seekSeconds;
  const [videoFit, setVideoFit] = useState(initialPrefs.videoFit || "contain");
  const [cinemaGlow, setCinemaGlow] = useState(initialPrefs.cinemaGlow !== false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [speedBoost, setSpeedBoost] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [hoverSeek, setHoverSeek] = useState(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const showSettingsRef = useRef(showSettings);
  showSettingsRef.current = showSettings;
  const [seekToast, setSeekToast] = useState(null);
  const [brightness, setBrightness] = useState(1);
  const [gestureHud, setGestureHud] = useState(null);
  const [skippedBanner, setSkippedBanner] = useState(null);
  const [usedOpSkip, setUsedOpSkip] = useState(false);
  const [nextCountdown, setNextCountdown] = useState(null);
  const autoSkippedRef = useRef({ intro: false, outro: false });

  const vttSubtitles = subtitles;
  const [activeSub, setActiveSub] = useState(() => {
    const idx = vttSubtitles.findIndex((s) => s.isDefault);
    return idx >= 0 ? idx : vttSubtitles.length > 0 ? 0 : -1;
  });
  const [cues, setCues] = useState([]);
  const [vttBlobUrl, setVttBlobUrl] = useState("");
  const [nativeFsActive, setNativeFsActive] = useState(false);

  const useEmbed = !source && Boolean(embed?.url);
  const proxiedUrl = source
    ? buildProxyStreamUrl(source.url, source.headers, source.playlistKey)
    : "";

  useEffect(() => {
    const idx = vttSubtitles.findIndex((s) => s.isDefault);
    setActiveSub(idx >= 0 ? idx : vttSubtitles.length > 0 ? 0 : -1);
  }, [subtitles]);

  // Fetch and parse active subtitle track for reliable cross-browser rendering
  useEffect(() => {
    const subObj = activeSub >= 0 ? vttSubtitles[activeSub] : null;
    if (!subObj?.url || useEmbed) {
      setCues([]);
      return;
    }
    let cancelled = false;
    const subHeaders = subObj.headers || source?.headers || {};

    const fetchSubText = async (targetUrl) => {
      const hasCustomHeaders = Boolean(subHeaders?.Referer || subHeaders?.referer || subHeaders?.Origin || subHeaders?.origin);
      // Try direct browser fetch first when no custom Referer/Origin is required (bypasses Cloudflare datacenter blocks)
      if (!hasCustomHeaders && !targetUrl.startsWith("/api/")) {
        try {
          const direct = await fetch(targetUrl);
          if (direct.ok) {
            const txt = await direct.text();
            if (txt && !/^\s*<!doctype|^\s*<html/i.test(txt)) return txt;
          }
        } catch {}
      }
      // Fallback via server proxy (with Referer/Origin)
      try {
        const proxied = await fetch(buildProxyStreamUrl(targetUrl, subHeaders));
        if (proxied.ok) {
          const txt = await proxied.text();
          if (txt && !/^\s*<!doctype|^\s*<html/i.test(txt)) return txt;
        }
      } catch {}
      // Last resort: try direct fetch even if headers were provided (CORS-open CDNs)
      if (hasCustomHeaders && !targetUrl.startsWith("/api/")) {
        try {
          const direct = await fetch(targetUrl);
          if (direct.ok) {
            const txt = await direct.text();
            if (txt && !/^\s*<!doctype|^\s*<html/i.test(txt)) return txt;
          }
        } catch {}
      }
      return "";
    };

    (async () => {
      try {
        const txt = await fetchSubText(subObj.url);
        if (cancelled) return;
        if (!txt) {
          setCues([]);
          return;
        }
        if (txt.trimStart().startsWith("#EXTM3U")) {
          const segUrls = txt
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter((l) => l && !l.startsWith("#"))
            .map((l) => {
              try {
                return new URL(l, subObj.url).href;
              } catch {
                return "";
              }
            })
            .filter(Boolean);
          const allCues = [];
          for (const segUrl of segUrls) {
            if (cancelled) return;
            const segTxt = await fetchSubText(segUrl);
            if (segTxt) allCues.push(...parseSubtitleText(segTxt));
          }
          if (!cancelled) setCues(allCues);
        } else {
          setCues(parseSubtitleText(txt));
        }
      } catch {
        if (!cancelled) setCues([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeSub, vttSubtitles, useEmbed, source?.headers]);

  // Build WebVTT Blob URL for iOS Safari native fullscreen <track> fallback
  useEffect(() => {
    if (!cues.length) {
      setVttBlobUrl("");
      return;
    }
    const fmtVtt = (sec) => {
      const s = Math.max(0, sec - subDelay);
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const rem = (s % 60).toFixed(3).padStart(6, "0");
      return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${rem}`;
    };
    const vtt = [
      "WEBVTT\n",
      ...cues.map((c, i) => `${i + 1}\n${fmtVtt(c.start)} --> ${fmtVtt(c.end)}\n${c.text}\n`),
    ].join("\n");
    const blobUrl = URL.createObjectURL(new Blob([vtt], { type: "text/vtt" }));
    setVttBlobUrl(blobUrl);
    return () => URL.revokeObjectURL(blobUrl);
  }, [cues, subDelay]);

  // Toggle native <track> mode on iOS Safari native fullscreen
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const onBeginFs = () => setNativeFsActive(true);
    const onEndFs = () => setNativeFsActive(false);
    video.addEventListener("webkitbeginfullscreen", onBeginFs);
    video.addEventListener("webkitendfullscreen", onEndFs);
    return () => {
      video.removeEventListener("webkitbeginfullscreen", onBeginFs);
      video.removeEventListener("webkitendfullscreen", onEndFs);
    };
  }, [proxiedUrl]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video?.textTracks?.length) return;
    for (let i = 0; i < video.textTracks.length; i++) {
      video.textTracks[i].mode = nativeFsActive ? "showing" : "hidden";
    }
  }, [nativeFsActive, vttBlobUrl]);

  const isVideoPlaying = () => {
    const v = videoRef.current;
    return Boolean(v && !v.paused && !v.ended);
  };

  const scheduleHide = (isPlayingNow = isVideoPlaying()) => {
    clearTimeout(hideTimerRef.current);
    if (!isPlayingNow || showSettingsRef.current) return;
    hideTimerRef.current = setTimeout(() => setShowControls(false), 1600);
  };

  const revealControls = () => {
    setShowControls(true);
    scheduleHide(isVideoPlaying());
  };

  useEffect(() => {
    const onFsChange = () => {
      const fs = Boolean(document.fullscreenElement);
      setIsFullscreen(fs);
      if (!fs) {
        try {
          screen.orientation?.unlock?.();
        } catch {}
      }
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !proxiedUrl || useEmbed) return;

    setPlayerError(null);
    setLevels([]);
    setCurrentLevel(-1);
    setAudioTracks([]);
    setCurrentAudioTrack(-1);
    setPlaying(false);
    setBuffering(true);
    setCurrentTime(0);
    setDuration(0);
    setBufferedEnd(0);
    setUsedOpSkip(false);
    setNextCountdown(null);
    autoSkippedRef.current = { intro: false, outro: false };
    video.volume = volume;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const seekInitial = () => {
      if (initialTime > 5 && Number.isFinite(video.duration) && initialTime < video.duration - 10) {
        video.currentTime = initialTime;
      }
    };

    let cancelled = false;
    let videoCleanups = null;

    if (source.isM3U8) {
      import("hls.js")
        .then(({ default: Hls }) => {
          if (cancelled || !videoRef.current) return;
          if (!Hls.isSupported()) {
            video.src = proxiedUrl;
            const onLoaded = () => {
              setBuffering(false);
              seekInitial();
              video.play().catch(() => {});
            };
            const onErr = () => {
              if (onSourceErrorRef.current?.()) return;
              setBuffering(false);
              setPlayerError("Failed to load HLS stream — try another server or provider below.");
            };
            video.addEventListener("loadedmetadata", onLoaded);
            video.addEventListener("error", onErr);
            videoCleanups = () => {
              video.removeEventListener("loadedmetadata", onLoaded);
              video.removeEventListener("error", onErr);
              video.removeAttribute("src");
              video.load();
            };
            return;
          }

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

          const syncAudioTrack = (tracks) => {
            if (!Array.isArray(tracks) || tracks.length === 0) return;
            setAudioTracks(tracks);
            const targetIdx = tracks.findIndex((t) => {
              const label = `${t.lang || ""} ${t.name || ""}`;
              return preferredAudio === "dub"
                ? /\b(eng|en|english|dub)\b/i.test(label)
                : /\b(jpn|ja|jap|native|orig|sub)\b/i.test(label);
            });
            if (targetIdx >= 0) {
              hls.audioTrack = targetIdx;
              setCurrentAudioTrack(targetIdx);
            } else {
              setCurrentAudioTrack(hls.audioTrack);
            }
          };

          hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, (_event, data) => {
            syncAudioTrack(data.audioTracks || hls.audioTracks || []);
          });

          hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
            setLevels(data.levels || []);
            syncAudioTrack(hls.audioTracks || []);
            setBuffering(false);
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
              setBuffering(false);
              setPlayerError("Stream failed on this server — try another server or provider below.");
            }
          });
        })
        .catch(() => {
          if (cancelled) return;
          setBuffering(false);
          setPlayerError("Failed to initialize HLS player.");
        });

      return () => {
        cancelled = true;
        if (hlsRef.current) {
          hlsRef.current.destroy();
          hlsRef.current = null;
        }
        videoCleanups?.();
      };
    }

    video.src = proxiedUrl;
    const onLoaded = () => {
      setBuffering(false);
      seekInitial();
      video.play().catch(() => {});
    };
    const onErr = () => {
      if (onSourceErrorRef.current?.()) return;
      setBuffering(false);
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

  useEffect(() => {
    if (nextCountdown === null) return;
    if (nextCountdown <= 0) {
      setNextCountdown(null);
      navRef.current.onNext?.();
      return;
    }
    const t = setTimeout(() => setNextCountdown((c) => (c === null ? null : c - 1)), 1000);
    return () => clearTimeout(t);
  }, [nextCountdown]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const video = videoRef.current;
      if (!video) return;

      if (e.key === "?") {
        e.preventDefault();
        setShowShortcuts((v) => !v);
      } else if (e.code === "Space" || e.key.toLowerCase() === "k") {
        e.preventDefault();
        togglePlay();
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key.toLowerCase() === "m") {
        toggleMute();
      } else if (e.code === "ArrowRight" || e.key.toLowerCase() === "l") {
        seekBy(seekSecondsRef.current);
      } else if (e.code === "ArrowLeft" || e.key.toLowerCase() === "j") {
        seekBy(-seekSecondsRef.current);
      } else if (e.code === "ArrowUp") {
        e.preventDefault();
        const nextVol = Math.min(1, Number(((video.volume || 0) + 0.1).toFixed(2)));
        video.volume = nextVol;
        video.muted = false;
        setVolume(nextVol);
        setMuted(false);
        setPlayerPrefs({ volume: nextVol });
        showSeekToast(`Vol ${Math.round(nextVol * 100)}%`);
      } else if (e.code === "ArrowDown") {
        e.preventDefault();
        const nextVol = Math.max(0, Number(((video.volume || 0) - 0.1).toFixed(2)));
        video.volume = nextVol;
        setVolume(nextVol);
        setMuted(nextVol === 0);
        setPlayerPrefs({ volume: nextVol });
        showSeekToast(`Vol ${Math.round(nextVol * 100)}%`);
      } else if (e.key.toLowerCase() === "n" && navRef.current.hasNext) {
        navRef.current.onNext?.();
      } else if (e.key.toLowerCase() === "p" && navRef.current.hasPrev) {
        navRef.current.onPrev?.();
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

  function togglePlay() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
    revealControls();
  }

  function showSeekToast(msg) {
    clearTimeout(seekToastTimerRef.current);
    setSeekToast(msg);
    seekToastTimerRef.current = setTimeout(() => setSeekToast(null), 650);
  }

  function seekBy(delta) {
    const video = videoRef.current;
    if (!video) return;
    const next = Math.max(0, Math.min(video.duration || 0, video.currentTime + delta));
    video.currentTime = next;
    setCurrentTime(next);
    showSeekToast(delta > 0 ? `+${delta}s` : `${delta}s`);
    revealControls();
  }

  function toggleMute() {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setMuted(video.muted);
    revealControls();
  }

  function toggleFullscreen() {
    const el = containerRef.current;
    const video = videoRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (el.requestFullscreen) {
      el.requestFullscreen()
        .then(() => screen.orientation?.lock?.("landscape").catch(() => {}))
        .catch(() => {
          video?.webkitEnterFullscreen?.();
        });
    } else if (video?.webkitEnterFullscreen) {
      video.webkitEnterFullscreen();
    }
  }

  function togglePiP() {
    const video = videoRef.current;
    if (!video) return;
    if (document.pictureInPictureElement) {
      document.exitPictureInPicture().catch(() => {});
    } else {
      video.requestPictureInPicture?.().catch(() => {});
    }
  }

  function startSpeedHold() {
    clearTimeout(holdTimerRef.current);
    holdingSpeedRef.current = false;
    const video = videoRef.current;
    if (!video || video.paused || useEmbed) return;
    holdTimerRef.current = setTimeout(() => {
      holdingSpeedRef.current = true;
      if (videoRef.current) videoRef.current.playbackRate = 2;
      setSpeedBoost(true);
    }, 320);
  }

  function endSpeedHold() {
    clearTimeout(holdTimerRef.current);
    if (holdingSpeedRef.current) {
      if (videoRef.current) videoRef.current.playbackRate = playbackRate;
      setSpeedBoost(false);
    }
  }

  function handleStageClick(e) {
    if (didSwipeRef.current) {
      didSwipeRef.current = false;
      return;
    }
    if (holdingSpeedRef.current) {
      holdingSpeedRef.current = false;
      return;
    }
    if (showSettings) {
      setShowSettings(false);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const ratio = x / rect.width;
    const side = ratio < 0.35 ? "left" : ratio > 0.65 ? "right" : "center";
    const now = Date.now();

    if (side !== "center" && lastTapRef.current.side === side && now - lastTapRef.current.time < 300) {
      seekBy(side === "left" ? -seekSeconds : seekSeconds);
      lastTapRef.current = { time: 0, side: null };
      return;
    }

    lastTapRef.current = { time: now, side };
    setShowControls((prev) => {
      const next = !prev;
      if (next) scheduleHide(playing);
      return next;
    });
  }

  function triggerAutoSkipBanner(type, restoreTo) {
    clearTimeout(skipBannerTimerRef.current);
    setSkippedBanner({ type, restoreTo });
    skipBannerTimerRef.current = setTimeout(() => setSkippedBanner(null), 4500);
  }

  function handleTouchStart(e) {
    if (useEmbed || e.touches.length !== 1) return;
    const t = e.touches[0];
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (t.clientX - rect.left) / rect.width;
    const side = relX < 0.35 ? "left" : relX > 0.65 ? "right" : "center";
    didSwipeRef.current = false;
    touchGestureRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      rectWidth: rect.width,
      rectHeight: rect.height,
      side,
      mode: null,
      startBrightness: brightness,
      startVolume: videoRef.current?.volume ?? volume,
      startTime: videoRef.current?.currentTime ?? currentTime,
      targetTime: null,
    };
  }

  function handleTouchMove(e) {
    const g = touchGestureRef.current;
    if (!g || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - g.startX;
    const dy = t.clientY - g.startY;
    if (Math.abs(dx) > 12 || Math.abs(dy) > 12) {
      clearTimeout(holdTimerRef.current);
    }

    if (!g.mode) {
      if (Math.abs(dx) > 18 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        g.mode = "seek";
      } else if (Math.abs(dy) > 16 && Math.abs(dy) > Math.abs(dx) * 1.2 && g.side !== "center") {
        g.mode = g.side === "left" ? "brightness" : "volume";
      } else {
        return;
      }
    }

    didSwipeRef.current = true;
    if (g.mode === "brightness") {
      const delta = -dy / Math.max(160, g.rectHeight * 0.7);
      const next = Math.max(0.3, Math.min(1.4, Number((g.startBrightness + delta).toFixed(2))));
      setBrightness(next);
      setGestureHud({ icon: "brightness", label: `Brightness ${Math.round(next * 100)}%` });
    } else if (g.mode === "volume") {
      const delta = -dy / Math.max(160, g.rectHeight * 0.7);
      const next = Math.max(0, Math.min(1, Number((g.startVolume + delta).toFixed(2))));
      if (videoRef.current) {
        videoRef.current.volume = next;
        videoRef.current.muted = next === 0;
      }
      setVolume(next);
      setMuted(next === 0);
      setPlayerPrefs({ volume: next });
      setGestureHud({ icon: "volume", label: `Volume ${Math.round(next * 100)}%` });
    } else if (g.mode === "seek") {
      const dur = videoRef.current?.duration || duration || 0;
      const deltaSec = Math.round((dx / Math.max(200, g.rectWidth)) * 90);
      const target = Math.max(0, Math.min(dur, g.startTime + deltaSec));
      g.targetTime = target;
      const actualDelta = Math.round(target - g.startTime);
      setGestureHud({
        icon: "seek",
        label: `${formatTime(target)} (${actualDelta >= 0 ? "+" : ""}${actualDelta}s)`,
      });
    }
  }

  function handleTouchEnd() {
    const g = touchGestureRef.current;
    touchGestureRef.current = null;
    if (g?.mode === "seek" && g.targetTime !== null && videoRef.current) {
      videoRef.current.currentTime = g.targetTime;
      setCurrentTime(g.targetTime);
    }
    if (g?.mode) {
      setTimeout(() => setGestureHud(null), 500);
    }
  }

  function handleQualityChange(levelIndex) {
    setCurrentLevel(levelIndex);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
    }
    setShowSettings(false);
  }

  function handleSpeedChange(rate) {
    setPlaybackRate(rate);
    if (videoRef.current) videoRef.current.playbackRate = rate;
    setShowSettings(false);
  }

  const showSkipIntro =
    intro && Number.isFinite(intro.start) && Number.isFinite(intro.end) &&
    currentTime >= intro.start && currentTime <= intro.end;

  const showSkipOutro =
    outro && Number.isFinite(outro.start) && Number.isFinite(outro.end) &&
    currentTime >= outro.start && currentTime <= outro.end;

  const showFallbackOpSkip =
    !intro && !usedOpSkip && currentTime > 2 && currentTime < 120 && (showControls || !playing);

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;

  const subSizeCss = subSize === "sm" ? "0.9rem" : subSize === "lg" ? "1.45rem" : "1.15rem";
  const fitClass =
    videoFit === "cover" ? "object-cover" : videoFit === "fill" ? "object-fill" : "object-contain";

  return (
    <div
      className={`-mx-4 sm:mx-0 overflow-hidden sm:rounded-2xl border-y sm:border border-white/15 bg-black transition-shadow duration-700 ${
        cinemaGlow
          ? "shadow-[0_0_65px_-12px_rgb(var(--accent-600)/0.55),0_20px_50px_rgba(0,0,0,0.7)]"
          : "shadow-2xl"
      }`}
    >
      <style>{`video::cue { font-size: ${subSizeCss}; background: rgba(0,0,0,0.65); color: #fff; }`}</style>
      <div
        ref={containerRef}
        onMouseMove={revealControls}
        onMouseLeave={() => playing && !showSettings && setShowControls(false)}
        className="relative aspect-video w-full bg-black select-none group"
      >
        {loading ? (
          <div className="flex h-full flex-col items-center justify-center gap-2.5 text-zinc-300">
            <Loader2 className="h-8 w-8 animate-spin text-violet-400" />
            <p className="text-xs sm:text-sm font-medium">Fetching stream sources...</p>
          </div>
        ) : error || playerError ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-5 text-center">
            <AlertCircle className="h-9 w-9 text-violet-400" />
            <p className="max-w-md text-xs sm:text-sm font-medium text-zinc-200">
              {error || playerError}
            </p>
            {onRetryNext && (
              <button
                type="button"
                onClick={onRetryNext}
                className="inline-flex items-center gap-1.5 rounded-full glass-pill-active px-4 py-2 text-xs font-bold text-white transition hover:brightness-110"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Switch Server / Provider
              </button>
            )}
          </div>
        ) : useEmbed && isSafeHttpUrl(embed?.url) ? (
          <iframe
            src={embed.url}
            title={embed.label}
            sandbox="allow-scripts allow-same-origin allow-presentation allow-forms"
            referrerPolicy="no-referrer"
            allowFullScreen
            allow="autoplay; fullscreen; picture-in-picture"
            className="h-full w-full border-0"
          />
        ) : proxiedUrl ? (
          <>
            <video
              ref={videoRef}
              playsInline
              crossOrigin="anonymous"
              onPlay={() => {
                setPlaying(true);
                setBuffering(false);
                scheduleHide(true);
                window.dispatchEvent(new CustomEvent("ani3lix:video-play"));
              }}
              onPause={() => {
                setPlaying(false);
                setShowControls(true);
                clearTimeout(hideTimerRef.current);
              }}
              onWaiting={() => setBuffering(true)}
              onPlaying={() => setBuffering(false)}
              onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
              onProgress={(e) => {
                const v = e.currentTarget;
                if (v.buffered.length > 0) {
                  setBufferedEnd(v.buffered.end(v.buffered.length - 1));
                }
              }}
              onTimeUpdate={(e) => {
                const t = e.currentTarget.currentTime;
                const d = e.currentTarget.duration;
                setCurrentTime(t);
                if (Number.isFinite(d) && d > 0) setDuration(d);
                if (autoSkip) {
                  if (
                    intro &&
                    Number.isFinite(intro.start) &&
                    Number.isFinite(intro.end) &&
                    t >= intro.start &&
                    t < intro.end - 1 &&
                    !autoSkippedRef.current.intro
                  ) {
                    autoSkippedRef.current.intro = true;
                    e.currentTarget.currentTime = intro.end;
                    triggerAutoSkipBanner("intro", intro.start);
                  } else if (
                    outro &&
                    Number.isFinite(outro.start) &&
                    Number.isFinite(outro.end) &&
                    t >= outro.start &&
                    t < outro.end - 1 &&
                    !autoSkippedRef.current.outro
                  ) {
                    autoSkippedRef.current.outro = true;
                    e.currentTarget.currentTime = outro.end;
                    triggerAutoSkipBanner("outro", outro.start);
                  }
                }
                onProgress?.(t, d);
              }}
              onEnded={() => {
                setPlaying(false);
                if (autoNext && hasNext) setNextCountdown(5);
              }}
              style={{ filter: brightness !== 1 ? `brightness(${brightness})` : undefined }}
              className={`h-full w-full bg-black ${fitClass}`}
            >
              {vttBlobUrl && activeSub >= 0 && (
                <track
                  kind="subtitles"
                  src={vttBlobUrl}
                  srcLang={vttSubtitles[activeSub]?.lang || "en"}
                  label={vttSubtitles[activeSub]?.label || "Subtitles"}
                  default
                />
              )}
            </video>

            {/* Rendered HTML Subtitle Overlay */}
            {cues.length > 0 && (() => {
              const subTime = currentTime - subDelay;
              const activeCues = cues.filter(
                (c) => subTime >= c.start && subTime <= c.end
              );
              if (!activeCues.length) return null;
              const fontSizeClass =
                subSize === "sm"
                  ? "text-xs sm:text-sm"
                  : subSize === "lg"
                  ? "text-base sm:text-xl"
                  : "text-sm sm:text-base";
              const bottomClass =
                subOffset === "raised"
                  ? showControls || !playing
                    ? "bottom-20 sm:bottom-24"
                    : "bottom-9 sm:bottom-12"
                  : showControls || !playing
                  ? "bottom-14 sm:bottom-16"
                  : "bottom-3 sm:bottom-5";
              const cueBgClass =
                subBg === "outline"
                  ? "bg-transparent px-1 py-0.5"
                  : "rounded-md bg-black/75 px-2.5 py-1 shadow-md";
              return (
                <div
                  className={`pointer-events-none absolute inset-x-4 z-20 flex flex-col items-center gap-1 text-center transition-all ${bottomClass}`}
                >
                  {activeCues.map((c, idx) => (
                    <span
                      key={idx}
                      className={`whitespace-pre-line font-semibold leading-snug ${cueBgClass} ${fontSizeClass}`}
                      style={{
                        color: subColor,
                        textShadow:
                          subBg === "outline"
                            ? "0 0 4px #000, 0 2px 4px #000, 1px 1px 0 #000, -1px -1px 0 #000"
                            : "0 1px 3px rgba(0,0,0,0.9)",
                      }}
                    >
                      {c.text}
                    </span>
                  ))}
                </div>
              );
            })()}

            {/* Tap / Double-Tap / Swipe / Hold-2x Gesture Layer */}
            <div
              onClick={handleStageClick}
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={startSpeedHold}
              onPointerUp={endSpeedHold}
              onPointerLeave={endSpeedHold}
              onPointerCancel={endSpeedHold}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              onTouchCancel={handleTouchEnd}
              className="absolute inset-0 z-10 touch-none select-none"
            />

            {/* Hold-2x Speed Pill */}
            {speedBoost && (
              <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 rounded-full glass-pill-active px-3.5 py-1 text-xs font-extrabold text-white shadow-lg">
                <FastForward className="h-3.5 w-3.5" />
                2× Speed
              </div>
            )}

            {/* Buffering Spinner */}
            {buffering && (
              <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
                <div className="rounded-full glass-panel p-3.5">
                  <Loader2 className="h-7 w-7 animate-spin text-violet-300" />
                </div>
              </div>
            )}

            {/* Double-Tap Seek Toast */}
            {seekToast && (
              <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
                <div className="rounded-full glass-panel px-4 py-1.5 text-sm font-bold text-white">
                  {seekToast}
                </div>
              </div>
            )}

            {/* Mobile Swipe Gesture HUD (Brightness / Volume / Scrub) */}
            {gestureHud && (
              <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
                <div className="flex items-center gap-2 rounded-full glass-panel px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-xl">
                  {gestureHud.icon === "brightness" && <Sun className="h-4 w-4 text-amber-300" />}
                  {gestureHud.icon === "volume" && <Volume2 className="h-4 w-4 text-violet-300" />}
                  {gestureHud.icon === "seek" && <FastForward className="h-4 w-4 text-violet-300" />}
                  <span>{gestureHud.label}</span>
                </div>
              </div>
            )}

            {/* Auto-Skip Intro/Outro Undo Toast */}
            {skippedBanner && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute top-3 left-3 z-30 flex items-center gap-2 rounded-full glass-panel px-3 py-1.5 text-[11px] sm:text-xs font-semibold text-white shadow-lg"
              >
                <span>Auto-skipped {skippedBanner.type === "intro" ? "Intro" : "Outro"}</span>
                <button
                  type="button"
                  onClick={() => {
                    if (videoRef.current) {
                      videoRef.current.currentTime = skippedBanner.restoreTo;
                    }
                    setSkippedBanner(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-full glass-pill-active px-2 py-0.5 text-[10px] font-bold text-white"
                >
                  <Undo2 className="h-3 w-3" /> Undo
                </button>
              </div>
            )}

            {/* Auto-Next 5s Countdown Overlay */}
            {nextCountdown !== null && hasNext && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute inset-0 z-40 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
              >
                <div className="rounded-2xl glass-menu p-5 text-center space-y-3 max-w-xs w-full">
                  <p className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                    Up Next
                  </p>
                  <p className="text-base font-extrabold text-white">
                    Episode {nextEpisodeNumber ?? "Next"} in {nextCountdown}s
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <button
                      onClick={() => {
                        setNextCountdown(null);
                        onNext?.();
                      }}
                      className="rounded-full glass-pill-active px-4 py-1.5 text-xs font-bold text-white"
                    >
                      Play Now
                    </button>
                    <button
                      onClick={() => setNextCountdown(null)}
                      className="rounded-full glass-pill px-4 py-1.5 text-xs font-semibold text-zinc-200"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* AniSkip / Quick OP Skip Button */}
            {(showSkipIntro || showSkipOutro || showFallbackOpSkip) && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  if (showSkipIntro) {
                    if (videoRef.current) videoRef.current.currentTime = intro.end;
                  } else if (showSkipOutro) {
                    if (videoRef.current) videoRef.current.currentTime = outro.end;
                  } else {
                    setUsedOpSkip(true);
                    seekBy(85);
                  }
                }}
                className={`absolute z-30 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] sm:text-xs font-bold text-white transition active:scale-95 ${
                  showControls || !playing
                    ? "top-3 left-3"
                    : "bottom-3 right-3"
                } ${
                  showSkipIntro || showSkipOutro
                    ? "glass-pill-active"
                    : "glass-pill"
                }`}
              >
                <FastForward className="h-3.5 w-3.5" />
                {showSkipIntro
                  ? "Skip Intro"
                  : showSkipOutro
                  ? "Skip Outro"
                  : "+85s Skip OP"}
              </button>
            )}

            {/* Keyboard Shortcuts Cheat Sheet Overlay */}
            {showShortcuts && (
              <div
                onClick={(e) => {
                  e.stopPropagation();
                  setShowShortcuts(false);
                }}
                className="absolute inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-xs rounded-2xl glass-menu p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-extrabold uppercase tracking-wider text-white">
                      Player Shortcuts
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowShortcuts(false)}
                      className="rounded-full glass-pill p-1 text-zinc-300 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="space-y-1.5 text-[11px] text-zinc-200">
                    <div className="flex justify-between"><span>Play / Pause</span><kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono">Space / K</kbd></div>
                    <div className="flex justify-between"><span>Seek ±{seekSeconds}s</span><kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono">← / → or J / L</kbd></div>
                    <div className="flex justify-between"><span>Volume ±10%</span><kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono">↑ / ↓</kbd></div>
                    <div className="flex justify-between"><span>Prev / Next Ep</span><kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono">P / N</kbd></div>
                    <div className="flex justify-between"><span>2× Speed (Hold)</span><kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono">Long Press</kbd></div>
                    <div className="flex justify-between"><span>Fullscreen</span><kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono">F</kbd></div>
                    <div className="flex justify-between"><span>Mute</span><kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono">M</kbd></div>
                    <div className="flex justify-between"><span>Shortcuts Help</span><kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono">?</kbd></div>
                  </div>
                </div>
              </div>
            )}

            {/* Custom Frosted Glass Controls Overlay */}
            <div
              className={`absolute inset-0 z-20 flex flex-col justify-between bg-gradient-to-t from-black/65 via-transparent to-black/25 transition-opacity duration-200 pointer-events-none ${
                showControls || !playing ? "opacity-100" : "opacity-0"
              }`}
            >
              {/* Top Bar */}
              <div className="flex items-center justify-end gap-2 p-3 pointer-events-none">
                <div className="relative pointer-events-auto">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowSettings((s) => !s);
                    }}
                    title="Quality, Speed & Subtitles"
                    className="rounded-full glass-pill p-2 text-white transition"
                  >
                    <Settings className="h-4 w-4" />
                  </button>

                  {showSettings && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="absolute right-0 top-full mt-2 w-56 max-h-[165px] sm:max-h-[300px] overflow-y-auto rounded-2xl glass-menu p-3 text-xs space-y-2.5 z-40"
                    >
                      {audioTracks.length > 1 && (
                        <div>
                          <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                            Audio Track
                          </p>
                          <div className="flex flex-wrap gap-1">
                            {audioTracks.map((trk, i) => (
                              <button
                                key={i}
                                onClick={() => {
                                  if (hlsRef.current) hlsRef.current.audioTrack = i;
                                  setCurrentAudioTrack(i);
                                  setShowSettings(false);
                                }}
                                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                                  currentAudioTrack === i
                                    ? "glass-pill-active text-white"
                                    : "glass-pill text-zinc-200"
                                }`}
                              >
                                {trk.name || trk.lang || `Track ${i + 1}`}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {levels.length > 0 && (
                        <div>
                          <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                            Quality
                          </p>
                          <div className="flex flex-wrap gap-1">
                            <button
                              onClick={() => handleQualityChange(-1)}
                              className={`rounded-full px-2 py-1 text-[11px] font-semibold ${
                                currentLevel === -1 ? "glass-pill-active text-white" : "glass-pill text-zinc-200"
                              }`}
                            >
                              Auto
                            </button>
                            {levels.map((lvl, i) => (
                              <button
                                key={i}
                                onClick={() => handleQualityChange(i)}
                                className={`rounded-full px-2 py-1 text-[11px] font-semibold ${
                                  currentLevel === i ? "glass-pill-active text-white" : "glass-pill text-zinc-200"
                                }`}
                              >
                                {lvl.height ? `${lvl.height}p` : `L${i + 1}`}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div>
                        <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                          Speed
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {[0.75, 1, 1.25, 1.5, 2].map((r) => (
                            <button
                              key={r}
                              onClick={() => handleSpeedChange(r)}
                              className={`rounded-full px-2 py-1 text-[11px] font-semibold ${
                                playbackRate === r ? "glass-pill-active text-white" : "glass-pill text-zinc-200"
                              }`}
                            >
                              {r}x
                            </button>
                          ))}
                        </div>
                      </div>

                      {vttSubtitles.length > 0 && (
                        <div>
                          <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                            Subtitles
                          </p>
                          <select
                            value={activeSub}
                            onChange={(e) => {
                              setActiveSub(Number(e.target.value));
                              setShowSettings(false);
                            }}
                            className="w-full rounded-xl border border-white/15 bg-black/70 px-2 py-1.5 text-xs text-white outline-none"
                          >
                            <option value={-1}>Off</option>
                            {vttSubtitles.map((s, i) => (
                              <option key={i} value={i}>
                                {s.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div>
                        <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                          Subtitle Size
                        </p>
                        <div className="flex gap-1">
                          {[
                            { id: "sm", label: "S" },
                            { id: "md", label: "M" },
                            { id: "lg", label: "L" },
                          ].map((sz) => (
                            <button
                              key={sz.id}
                              onClick={() => {
                                setSubSize(sz.id);
                                setPlayerPrefs({ subSize: sz.id });
                              }}
                              className={`flex-1 rounded-full py-1 text-[11px] font-semibold ${
                                subSize === sz.id ? "glass-pill-active text-white" : "glass-pill text-zinc-200"
                              }`}
                            >
                              {sz.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                          Subtitle Sync
                        </p>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSubDelay((d) => Math.max(-10, Number((d - 0.5).toFixed(1))))}
                            className="rounded-full glass-pill px-2.5 py-1 text-[11px] font-semibold text-zinc-200 hover:text-white"
                          >
                            -0.5s
                          </button>
                          <button
                            type="button"
                            onClick={() => setSubDelay(0)}
                            title="Reset subtitle sync"
                            className="flex-1 rounded-full glass-pill py-1 text-[11px] font-bold text-white"
                          >
                            {subDelay > 0 ? `+${subDelay.toFixed(1)}s` : `${subDelay.toFixed(1)}s`}
                          </button>
                          <button
                            type="button"
                            onClick={() => setSubDelay((d) => Math.min(10, Number((d + 0.5).toFixed(1))))}
                            className="rounded-full glass-pill px-2.5 py-1 text-[11px] font-semibold text-zinc-200 hover:text-white"
                          >
                            +0.5s
                          </button>
                        </div>
                      </div>

                      <label className="flex cursor-pointer items-center justify-between pt-1 text-[11px] font-semibold text-zinc-200 select-none">
                        <span>Auto-Skip Intro/Outro</span>
                        <input
                          type="checkbox"
                          checked={autoSkip}
                          onChange={(e) => {
                            const val = e.target.checked;
                            setAutoSkip(val);
                            setPlayerPrefs({ autoSkip: val });
                          }}
                          className="accent-violet-600 rounded"
                        />
                      </label>

                      <div className="flex items-center justify-between gap-1 pt-1 border-t border-white/10">
                        <button
                          type="button"
                          onClick={() => {
                            const next = subBg === "box" ? "outline" : "box";
                            setSubBg(next);
                            setPlayerPrefs({ subBg: next });
                          }}
                          className="rounded-full glass-pill px-2.5 py-1 text-[10px] font-semibold text-zinc-200 hover:text-white"
                        >
                          Sub: {subBg === "box" ? "Box" : "Outline"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const next = subOffset === "normal" ? "raised" : "normal";
                            setSubOffset(next);
                            setPlayerPrefs({ subOffset: next });
                          }}
                          className="rounded-full glass-pill px-2.5 py-1 text-[10px] font-semibold text-zinc-200 hover:text-white"
                        >
                          Pos: {subOffset === "normal" ? "Low" : "High"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const colors = ["#ffffff", "#fde047", "#67e8f9", "#6ee7b7"];
                            const next = colors[(colors.indexOf(subColor) + 1) % colors.length];
                            setSubColor(next);
                            setPlayerPrefs({ subColor: next });
                          }}
                          title="Subtitle Color"
                          className="inline-flex items-center gap-1 rounded-full glass-pill px-2.5 py-1 text-[10px] font-semibold text-zinc-200 hover:text-white"
                        >
                          <span className="h-2.5 w-2.5 rounded-full border border-white/40" style={{ backgroundColor: subColor }} />
                          Color
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const order = ["contain", "cover", "fill"];
                            const next = order[(order.indexOf(videoFit) + 1) % order.length];
                            setVideoFit(next);
                            setPlayerPrefs({ videoFit: next });
                          }}
                          className="rounded-full glass-pill px-2.5 py-1 text-[10px] font-semibold text-zinc-200 hover:text-white"
                        >
                          {videoFit === "cover" ? "Fill" : videoFit === "fill" ? "Stretch" : "Fit"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const next = !cinemaGlow;
                            setCinemaGlow(next);
                            setPlayerPrefs({ cinemaGlow: next });
                          }}
                          className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                            cinemaGlow ? "glass-pill-active text-white" : "glass-pill text-zinc-300"
                          }`}
                        >
                          Glow
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowSettings(false);
                            setShowShortcuts(true);
                          }}
                          title="Keyboard Shortcuts (?)"
                          className="rounded-full glass-pill p-1.5 text-zinc-200 hover:text-white"
                        >
                          <HelpCircle className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Center Play / Seek Buttons */}
              <div className="flex items-center justify-center gap-6 sm:gap-10 pointer-events-auto">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    seekBy(-seekSeconds);
                  }}
                  aria-label={`Rewind ${seekSeconds} seconds`}
                  className="rounded-full glass-pill p-2.5 sm:p-3 text-white transition active:scale-90"
                >
                  <RotateCcw className="h-5 w-5" />
                </button>

                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePlay();
                  }}
                  aria-label={playing ? "Pause" : "Play"}
                  className="flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-full glass-pill-active text-white transition hover:scale-105 active:scale-95"
                >
                  {playing ? (
                    <Pause className="h-6 w-6 fill-white" />
                  ) : (
                    <Play className="h-6 w-6 fill-white ml-0.5" />
                  )}
                </button>

                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    seekBy(seekSeconds);
                  }}
                  aria-label={`Forward ${seekSeconds} seconds`}
                  className="rounded-full glass-pill p-2.5 sm:p-3 text-white transition active:scale-90"
                >
                  <RotateCw className="h-5 w-5" />
                </button>
              </div>

              {/* Bottom Timeline + Controls */}
              <div
                onClick={(e) => e.stopPropagation()}
                className="space-y-2 px-3 pb-2.5 sm:px-4 sm:pb-3 pointer-events-auto"
              >
                {/* Custom Progress Track + Hover Timestamp Tooltip */}
                <div
                  className="relative flex h-5 items-center"
                  onMouseMove={(e) => {
                    if (!duration) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    setHoverSeek({ pct: pct * 100, time: pct * duration });
                  }}
                  onMouseLeave={() => setHoverSeek(null)}
                >
                  {hoverSeek && (
                    <div
                      className="pointer-events-none absolute -top-7 -translate-x-1/2 rounded-md glass-menu px-2 py-0.5 text-[10px] font-bold text-white shadow"
                      style={{ left: `${hoverSeek.pct}%` }}
                    >
                      {formatTime(hoverSeek.time)}
                    </div>
                  )}
                  <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/20">
                    <div
                      className="absolute inset-y-0 left-0 bg-white/30"
                      style={{ width: `${bufferedPct}%` }}
                    />
                    {intro && duration > 0 && (
                      <div
                        className="absolute inset-y-0 bg-amber-400/75"
                        style={{
                          left: `${(intro.start / duration) * 100}%`,
                          width: `${((intro.end - intro.start) / duration) * 100}%`,
                        }}
                      />
                    )}
                    {outro && duration > 0 && (
                      <div
                        className="absolute inset-y-0 bg-amber-400/75"
                        style={{
                          left: `${(outro.start / duration) * 100}%`,
                          width: `${((outro.end - outro.start) / duration) * 100}%`,
                        }}
                      />
                    )}
                    <div
                      className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-violet-500 to-indigo-400"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <div
                    className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 rounded-full bg-white shadow-md shadow-black/60"
                    style={{ left: `${progressPct}%` }}
                  />
                  <input
                    type="range"
                    min={0}
                    max={duration || 100}
                    step={0.5}
                    value={currentTime}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (videoRef.current) videoRef.current.currentTime = val;
                      setCurrentTime(val);
                    }}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </div>

                <div className="flex items-center justify-between text-xs text-zinc-200">
                  <div className="flex items-center gap-2.5">
                    <button onClick={toggleMute} className="hover:text-white">
                      {muted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={muted ? 0 : volume}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setVolume(v);
                        setPlayerPrefs({ volume: v });
                        if (videoRef.current) {
                          videoRef.current.volume = v;
                          videoRef.current.muted = v === 0;
                        }
                        setMuted(v === 0);
                      }}
                      aria-label="Volume"
                      className="hidden sm:block w-16 h-1 accent-violet-500 cursor-pointer"
                    />
                    <span className="font-medium tabular-nums text-[11px] sm:text-xs">
                      {formatTime(currentTime)} <span className="text-zinc-400">/ {formatTime(duration)}</span>
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {onToggleTheater && (
                      <button
                        onClick={onToggleTheater}
                        title={theaterMode ? "Exit Theater Mode" : "Theater Mode"}
                        className={`hidden lg:block rounded-lg p-1 hover:bg-white/10 ${
                          theaterMode ? "text-violet-400" : ""
                        }`}
                      >
                        <RectangleHorizontal className="h-4 w-4" />
                      </button>
                    )}
                    {onMinimize && proxiedUrl && !useEmbed && (
                      <button
                        type="button"
                        onClick={() => onMinimize(videoRef.current?.currentTime || currentTime)}
                        title="Mini Player"
                        className="rounded-lg p-1 hover:bg-white/10"
                      >
                        <Minimize2 className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      onClick={togglePiP}
                      title="Picture-in-Picture"
                      className="hidden sm:block rounded-lg p-1 hover:bg-white/10"
                    >
                      <PictureInPicture2 className="h-4 w-4" />
                    </button>
                    <button
                      onClick={toggleFullscreen}
                      title="Fullscreen"
                      className="rounded-lg p-1 hover:bg-white/10"
                    >
                      {isFullscreen ? (
                        <Minimize className="h-4 w-4" />
                      ) : (
                        <Maximize className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-zinc-400">
            <MonitorPlay className="h-9 w-9 text-zinc-600" />
            <p className="text-xs sm:text-sm">Select an episode below to start streaming</p>
          </div>
        )}
      </div>

      {/* Compact Glossy Control Strip Below Player */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/15 glass-bar px-3 py-2 sm:px-4 text-xs">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            disabled={!hasPrev}
            onClick={onPrev}
            className="flex items-center gap-1 rounded-full glass-pill px-3 py-1.5 font-medium text-zinc-100 transition disabled:opacity-35 disabled:pointer-events-none"
          >
            <SkipBack className="h-3.5 w-3.5" /> Prev
          </button>
          <button
            disabled={!hasNext}
            onClick={onNext}
            className="flex items-center gap-1 rounded-full glass-pill px-3 py-1.5 font-medium text-zinc-100 transition disabled:opacity-35 disabled:pointer-events-none"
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
          {vttSubtitles.length > 0 && (
            <div className="flex items-center gap-1">
              <Captions className="h-3.5 w-3.5 text-zinc-400" />
              <select
                value={activeSub}
                onChange={(e) => setActiveSub(Number(e.target.value))}
                className="max-w-[120px] rounded-full border border-white/15 bg-black/50 px-2.5 py-1 text-xs font-medium text-zinc-200 outline-none"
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
