import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";

const DISMISS_KEY = "ani3lix_pwa_dismissed_v1";

export default function PwaInstallBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [iosHint, setIosHint] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(DISMISS_KEY) === "1") return;
    } catch {}

    const isStandalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      window.navigator?.standalone === true;
    const isTelegram = Boolean(window.Telegram?.WebApp?.initData);
    if (isStandalone || isTelegram) return;

    const ua = navigator.userAgent || "";
    const isIos = /iPhone|iPad|iPod/i.test(ua) && !window.MSStream;
    if (isIos) {
      setIosHint(true);
      setVisible(true);
      return;
    }

    const onBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setVisible(true);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  if (!visible) return null;

  function dismiss() {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {}
  }

  async function handleInstall() {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice.catch(() => null);
    setDeferredPrompt(null);
    if (choice?.outcome === "accepted") {
      dismiss();
    } else {
      setVisible(false);
    }
  }

  return (
    <div className="fixed bottom-20 left-1/2 z-40 w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2 md:bottom-5">
      <div className="flex items-center justify-between gap-2.5 rounded-2xl glass-panel px-3.5 py-2.5 shadow-2xl border border-white/15">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl glass-pill-active text-white">
            {iosHint ? <Share className="h-4 w-4" /> : <Download className="h-4 w-4" />}
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-white">Install Ani3Lix App</p>
            <p className="truncate text-[11px] text-zinc-400">
              {iosHint
                ? "Tap Share ↑ then Add to Home Screen"
                : "Fast fullscreen access from your home screen"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!iosHint && (
            <button
              type="button"
              onClick={handleInstall}
              className="rounded-full glass-pill-active px-3 py-1 text-[11px] font-bold text-white"
            >
              Install
            </button>
          )}
          <button
            type="button"
            onClick={dismiss}
            aria-label="Dismiss install prompt"
            className="rounded-full p-1 text-zinc-400 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
