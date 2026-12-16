import { useRef, useState } from "react";
import {
  Palette,
  Check,
  Play,
  Volume2,
  FastForward,
  Subtitles,
  LayoutGrid,
  Server,
  Download,
  Upload,
  Trash2,
  RotateCcw,
  User,
  Bell,
  Heart,
  Send,
  Sparkles,
  Languages,
} from "lucide-react";
import {
  THEMES,
  applyTheme,
  getSavedThemeId,
  applyCustomAccent,
  getCustomAccentHex,
  getUiPrefs,
  applyUiPrefs,
} from "../lib/themes";
import {
  getPlayerPrefs,
  setPlayerPrefs,
  resetPlayerPrefs,
  getPreferredProvider,
  setPreferredProvider,
  exportBackupData,
  importBackupData,
  clearHistory,
} from "../lib/storage";
import { useSiteConfig, isSafeHttpUrl } from "../lib/config";

export default function SettingsPage({ navigate, onOpenUpdates }) {
  const siteConfig = useSiteConfig();
  const [activeTheme, setActiveTheme] = useState(() => getSavedThemeId());
  const [customHex, setCustomHex] = useState(() => getCustomAccentHex());
  const [uiPrefs, setUiPrefs] = useState(() => getUiPrefs());
  const [prefs, setPrefs] = useState(() => getPlayerPrefs());
  const [preferredProvider, setPrefProviderState] = useState(() => getPreferredProvider());
  const [statusMsg, setStatusMsg] = useState("");
  const fileInputRef = useRef(null);

  function notify(msg) {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(""), 3000);
  }

  function updatePref(patch) {
    const next = setPlayerPrefs(patch);
    setPrefs(next);
    notify("Preference saved");
  }

  function handleExport() {
    const payload = exportBackupData();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ani3lix-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify("Backup exported!");
  }

  async function handleImport(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      importBackupData(JSON.parse(text));
      setPrefs(getPlayerPrefs());
      setPrefProviderState(getPreferredProvider());
      notify("Backup restored!");
    } catch {
      notify("Invalid backup JSON file");
    } finally {
      e.target.value = "";
    }
  }

  function handleClearHistory() {
    clearHistory();
    notify("Watch history cleared");
  }

  function handleResetPrefs() {
    const next = resetPlayerPrefs();
    setPrefs(next);
    setPrefProviderState("");
    notify("Player settings reset to defaults");
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-white">Settings</h1>
          <p className="text-xs sm:text-sm text-zinc-400">
            Customize your theme, playback defaults, and local backups.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate("/profile")}
          className="inline-flex items-center gap-1.5 rounded-full glass-pill px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:text-white"
        >
          <User className="h-3.5 w-3.5" />
          Go to Profile
        </button>
      </div>

      {statusMsg && (
        <div className="rounded-2xl glass-pill-active px-4 py-2.5 text-xs font-semibold text-white">
          {statusMsg}
        </div>
      )}

      {/* Theme Selector */}
      <section className="rounded-2xl glass-panel p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Palette className="h-4 w-4 text-violet-400" />
          <h2 className="text-base font-bold text-white">Appearance & Theme</h2>
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {THEMES.map((t) => {
            const selected = activeTheme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  const nextTheme = applyTheme(t.id);
                  setActiveTheme(nextTheme);
                  const isWinter = nextTheme === "christmas" || nextTheme === "winter";
                  setUiPrefs(applyUiPrefs({ snow: isWinter }));
                  notify(`Theme changed to ${t.name}`);
                }}
                className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
                  selected
                    ? "glass-pill-active text-white"
                    : "glass-pill text-zinc-300 hover:text-white"
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <span
                    className="h-4 w-4 shrink-0 rounded-full ring-1 ring-white/40"
                    style={{ backgroundColor: t.swatch }}
                  />
                  <span className="truncate">{t.name}</span>
                </span>
                {selected && <Check className="h-3.5 w-3.5 shrink-0 text-white" />}
              </button>
            );
          })}
        </div>

        {/* Custom Accent Color + Glass Customization */}
        <div className="divide-y divide-white/10 border-t border-white/10 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-3 py-2.5">
            <div>
              <p className="text-sm font-semibold text-white">Custom Accent Color</p>
              <p className="text-xs text-zinc-400">Pick any accent color for buttons & glow</p>
            </div>
            <label className="flex cursor-pointer items-center gap-2 rounded-full glass-pill px-3 py-1.5 text-xs font-semibold text-white">
              <input
                type="color"
                value={customHex}
                onChange={(e) => {
                  const hex = e.target.value;
                  setCustomHex(hex);
                  setActiveTheme(applyCustomAccent(hex));
                  notify(`Custom accent ${hex} applied`);
                }}
                className="h-5 w-5 cursor-pointer rounded-full border-0 bg-transparent p-0"
              />
              <span>{activeTheme === "custom" ? customHex.toUpperCase() : "Pick Color"}</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 py-2.5">
            <div>
              <p className="text-sm font-semibold text-white">Liquid Glass UI</p>
              <p className="text-xs text-zinc-400">Turn off frosted glass &amp; highlights for a clean flat dark look</p>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = applyUiPrefs({ liquidGlass: !uiPrefs.liquidGlass });
                setUiPrefs(next);
                notify(`Liquid Glass UI ${next.liquidGlass ? "enabled" : "disabled (Flat Dark)"}`);
              }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                uiPrefs.liquidGlass ? "glass-pill-active text-white" : "glass-pill text-zinc-300"
              }`}
            >
              {uiPrefs.liquidGlass ? "On" : "Off (Flat)"}
            </button>
          </div>

          {uiPrefs.liquidGlass && (
            <div className="flex flex-wrap items-center justify-between gap-3 py-2.5">
              <div>
                <p className="text-sm font-semibold text-white">Glass Blur</p>
                <p className="text-xs text-zinc-400">Adjust frosted glass intensity</p>
              </div>
              <div className="flex items-center gap-1 rounded-full glass-pill p-1">
                {[
                  { id: "low", label: "Minimal" },
                  { id: "normal", label: "Balanced" },
                  { id: "high", label: "Ultra" },
                ].map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      setUiPrefs(applyUiPrefs({ blur: b.id }));
                      notify(`Glass blur set to ${b.label}`);
                    }}
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                      uiPrefs.blur === b.id ? "glass-pill-active text-white" : "text-zinc-300 hover:text-white"
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-2.5">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-zinc-400" />
              <div>
                <p className="text-sm font-semibold text-white">Ambient Background Orbs</p>
                <p className="text-xs text-zinc-400">Turn off for minimal look or battery saving</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = applyUiPrefs({ orbs: !uiPrefs.orbs });
                setUiPrefs(next);
                notify(`Ambient orbs ${next.orbs ? "enabled" : "disabled"}`);
              }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                uiPrefs.orbs ? "glass-pill-active text-white" : "glass-pill text-zinc-400"
              }`}
            >
              {uiPrefs.orbs ? "ON" : "OFF"}
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2.5">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-sky-300" />
              <div>
                <p className="text-sm font-semibold text-white">Winter Snowfall ❄️</p>
                <p className="text-xs text-zinc-400">Gentle falling snow overlay (auto-pauses on Watch page)</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = applyUiPrefs({ snow: !uiPrefs.snow });
                setUiPrefs(next);
                notify(`Snowfall ${next.snow ? "enabled" : "disabled"}`);
              }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                uiPrefs.snow ? "glass-pill-active text-white" : "glass-pill text-zinc-400"
              }`}
            >
              {uiPrefs.snow ? "ON" : "OFF"}
            </button>
          </div>
        </div>
      </section>

      {/* Playback Preferences */}
      <section className="rounded-2xl glass-panel p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Play className="h-4 w-4 text-violet-400" />
          <h2 className="text-base font-bold text-white">Playback Defaults</h2>
        </div>

        <div className="divide-y divide-white/10">
          {/* Default Audio */}
          <div className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0">
            <div className="flex items-center gap-2.5">
              <Volume2 className="h-4 w-4 text-zinc-400" />
              <div>
                <p className="text-sm font-semibold text-white">Default Audio</p>
                <p className="text-xs text-zinc-400">Preferred track when opening an episode</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 rounded-full glass-pill p-1">
              {["sub", "dub"].map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => updatePref({ defaultAudio: mode })}
                  className={`rounded-full px-3 py-1 text-xs font-semibold uppercase transition ${
                    prefs.defaultAudio === mode
                      ? "glass-pill-active text-white"
                      : "text-zinc-300 hover:text-white"
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          {/* Title Language */}
          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="flex items-center gap-2.5">
              <Languages className="h-4 w-4 text-zinc-400" />
              <div>
                <p className="text-sm font-semibold text-white">Anime Title Language</p>
                <p className="text-xs text-zinc-400">Display English or Japanese Romaji titles</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 rounded-full glass-pill p-1">
              {[
                { id: "english", label: "English" },
                { id: "romaji", label: "Romaji" },
              ].map((lang) => (
                <button
                  key={lang.id}
                  type="button"
                  onClick={() => updatePref({ titleLang: lang.id })}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    (prefs.titleLang || "english") === lang.id
                      ? "glass-pill-active text-white"
                      : "text-zinc-300 hover:text-white"
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </div>

          {/* Seek Step */}
          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="flex items-center gap-2.5">
              <FastForward className="h-4 w-4 text-zinc-400" />
              <div>
                <p className="text-sm font-semibold text-white">Double-Tap / Seek Step</p>
                <p className="text-xs text-zinc-400">Seconds to skip on double-tap or arrow keys</p>
              </div>
            </div>
            <div className="flex items-center gap-1 rounded-full glass-pill p-1">
              {[5, 10, 15, 30].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => updatePref({ seekSeconds: sec })}
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                    (prefs.seekSeconds || 10) === sec
                      ? "glass-pill-active text-white"
                      : "text-zinc-300 hover:text-white"
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          {/* Auto-Next */}
          <div className="flex items-center justify-between gap-3 py-3">
            <div className="flex items-center gap-2.5">
              <FastForward className="h-4 w-4 text-zinc-400" />
              <div>
                <p className="text-sm font-semibold text-white">Auto-Next Episode</p>
                <p className="text-xs text-zinc-400">Automatically play next episode after countdown</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => updatePref({ autoNext: !prefs.autoNext })}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                prefs.autoNext ? "glass-pill-active text-white" : "glass-pill text-zinc-400"
              }`}
            >
              {prefs.autoNext ? "ON" : "OFF"}
            </button>
          </div>

          {/* Auto-Skip OP/ED */}
          <div className="flex items-center justify-between gap-3 py-3">
            <div className="flex items-center gap-2.5">
              <FastForward className="h-4 w-4 text-zinc-400" />
              <div>
                <p className="text-sm font-semibold text-white">Auto-Skip Intro & Outro</p>
                <p className="text-xs text-zinc-400">Automatically skip AniSkip OP/ED segments</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => updatePref({ autoSkip: !prefs.autoSkip })}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                prefs.autoSkip ? "glass-pill-active text-white" : "glass-pill text-zinc-400"
              }`}
            >
              {prefs.autoSkip ? "ON" : "OFF"}
            </button>
          </div>

          {/* Subtitle Size */}
          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="flex items-center gap-2.5">
              <Subtitles className="h-4 w-4 text-zinc-400" />
              <div>
                <p className="text-sm font-semibold text-white">Subtitle Size</p>
                <p className="text-xs text-zinc-400">HTML subtitle overlay text scale</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 rounded-full glass-pill p-1">
              {[
                { id: "sm", label: "S" },
                { id: "md", label: "M" },
                { id: "lg", label: "L" },
              ].map((sz) => (
                <button
                  key={sz.id}
                  type="button"
                  onClick={() => updatePref({ subSize: sz.id })}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    prefs.subSize === sz.id
                      ? "glass-pill-active text-white"
                      : "text-zinc-300 hover:text-white"
                  }`}
                >
                  {sz.label}
                </button>
              ))}
            </div>
          </div>

          {/* Subtitle Style & Position */}
          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="flex items-center gap-2.5">
              <Subtitles className="h-4 w-4 text-zinc-400" />
              <div>
                <p className="text-sm font-semibold text-white">Subtitle Appearance</p>
                <p className="text-xs text-zinc-400">Backdrop style and vertical position</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-full glass-pill p-1">
                {[
                  { id: "box", label: "Box" },
                  { id: "outline", label: "Outline" },
                ].map((bg) => (
                  <button
                    key={bg.id}
                    type="button"
                    onClick={() => updatePref({ subBg: bg.id })}
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                      (prefs.subBg || "box") === bg.id
                        ? "glass-pill-active text-white"
                        : "text-zinc-300 hover:text-white"
                    }`}
                  >
                    {bg.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1 rounded-full glass-pill p-1">
                {[
                  { id: "normal", label: "Bottom" },
                  { id: "raised", label: "Raised" },
                ].map((pos) => (
                  <button
                    key={pos.id}
                    type="button"
                    onClick={() => updatePref({ subOffset: pos.id })}
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                      (prefs.subOffset || "normal") === pos.id
                        ? "glass-pill-active text-white"
                        : "text-zinc-300 hover:text-white"
                    }`}
                  >
                    {pos.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1 rounded-full glass-pill p-1">
                {[
                  { id: "#ffffff", label: "White" },
                  { id: "#fde047", label: "Yellow" },
                  { id: "#67e8f9", label: "Cyan" },
                  { id: "#6ee7b7", label: "Mint" },
                ].map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => updatePref({ subColor: c.id })}
                    title={c.label}
                    className={`flex h-6 w-6 items-center justify-center rounded-full transition ${
                      (prefs.subColor || "#ffffff") === c.id ? "ring-2 ring-white scale-105" : "opacity-75 hover:opacity-100"
                    }`}
                    style={{ backgroundColor: c.id }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Episode List Layout */}
          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="flex items-center gap-2.5">
              <LayoutGrid className="h-4 w-4 text-zinc-400" />
              <div>
                <p className="text-sm font-semibold text-white">Episode List Layout</p>
                <p className="text-xs text-zinc-400">Default episode selector view</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 rounded-full glass-pill p-1">
              {["grid", "list"].map((view) => (
                <button
                  key={view}
                  type="button"
                  onClick={() => updatePref({ epViewMode: view })}
                  className={`rounded-full px-3 py-1 text-xs font-semibold capitalize transition ${
                    prefs.epViewMode === view
                      ? "glass-pill-active text-white"
                      : "text-zinc-300 hover:text-white"
                  }`}
                >
                  {view}
                </button>
              ))}
            </div>
          </div>

          {/* Preferred Provider */}
          <div className="flex flex-wrap items-center justify-between gap-3 py-3 last:pb-0">
            <div className="flex items-center gap-2.5">
              <Server className="h-4 w-4 text-zinc-400" />
              <div>
                <p className="text-sm font-semibold text-white">Preferred Server / Provider</p>
                <p className="text-xs text-zinc-400">
                  Current:{" "}
                  <span className="font-semibold text-violet-300">
                    {preferredProvider || "Auto (Fastest Available)"}
                  </span>
                </p>
              </div>
            </div>
            {preferredProvider && (
              <button
                type="button"
                onClick={() => {
                  setPreferredProvider("");
                  setPrefProviderState("");
                  notify("Preferred provider reset to Auto");
                }}
                className="rounded-full glass-pill px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:text-white"
              >
                Reset to Auto
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Data & Backup */}
      <section className="rounded-2xl glass-panel p-5 space-y-4">
        <h2 className="text-base font-bold text-white">Data & Backup</h2>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-full glass-pill px-4 py-2 text-xs font-semibold text-zinc-200 hover:text-white"
          >
            <Download className="h-3.5 w-3.5" />
            Export Backup (.json)
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-full glass-pill px-4 py-2 text-xs font-semibold text-zinc-200 hover:text-white"
          >
            <Upload className="h-3.5 w-3.5" />
            Import Backup
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleImport}
            className="hidden"
          />
          <button
            type="button"
            onClick={handleClearHistory}
            className="inline-flex items-center gap-1.5 rounded-full glass-pill px-4 py-2 text-xs font-semibold text-zinc-300 hover:text-rose-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Watch History
          </button>
          <button
            type="button"
            onClick={handleResetPrefs}
            className="inline-flex items-center gap-1.5 rounded-full glass-pill px-4 py-2 text-xs font-semibold text-zinc-300 hover:text-amber-300"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Settings
          </button>
        </div>
      </section>

      {/* About */}
      <section className="rounded-2xl glass-panel p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-white">About Ani3Lix</h2>
          <p className="text-xs text-zinc-400">
            Liquid Glass anime streaming powered by Ani3Lix Engine & AniList.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenUpdates}
            className="inline-flex items-center gap-1.5 rounded-full glass-pill px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:text-white"
          >
            <Bell className="h-3.5 w-3.5" />
            What's New
          </button>
          {isSafeHttpUrl(siteConfig.telegramChannelUrl) && (
            <a
              href={siteConfig.telegramChannelUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full glass-pill px-3.5 py-2 text-xs font-semibold text-sky-300 hover:text-white"
            >
              <Send className="h-3.5 w-3.5" />
              Telegram
            </a>
          )}
          {isSafeHttpUrl(siteConfig.supportUrl) && (
            <a
              href={siteConfig.supportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full glass-pill-active px-3.5 py-2 text-xs font-semibold text-white"
            >
              <Heart className="h-3.5 w-3.5 fill-current" />
              Support
            </a>
          )}
        </div>
      </section>
    </div>
  );
}
