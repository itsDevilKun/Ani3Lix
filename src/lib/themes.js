const THEME_KEY = "ani3lix_theme_v1";
const CUSTOM_ACCENT_KEY = "ani3lix_custom_accent_v1";
const UI_PREFS_KEY = "ani3lix_ui_prefs_v1";

export const THEMES = [
  {
    id: "christmas",
    name: "Christmas Noel 🎄",
    swatch: "#ef4444",
    vars: {
      "--accent-300": "252 165 165",
      "--accent-400": "248 113 113",
      "--accent-500": "239 68 68",
      "--accent-600": "220 38 38",
      "--accent-700": "185 28 28",
      "--accent-950": "69 10 10",
      "--orb-1": "rgba(220, 38, 38, 0.22)",
      "--orb-2": "rgba(16, 185, 129, 0.20)",
      "--orb-3": "rgba(245, 158, 11, 0.14)",
    },
  },
  {
    id: "winter",
    name: "Winter Frost ❄️",
    swatch: "#38bdf8",
    vars: {
      "--accent-300": "125 211 252",
      "--accent-400": "56 189 248",
      "--accent-500": "14 165 233",
      "--accent-600": "2 132 199",
      "--accent-700": "3 105 161",
      "--accent-950": "8 47 73",
      "--orb-1": "rgba(56, 189, 248, 0.24)",
      "--orb-2": "rgba(165, 243, 252, 0.14)",
      "--orb-3": "rgba(99, 102, 241, 0.12)",
    },
  },
  {
    id: "crimson",
    name: "Crimson Rose",
    swatch: "#f43f5e",
    vars: {
      "--accent-300": "253 164 175",
      "--accent-400": "251 113 133",
      "--accent-500": "244 63 94",
      "--accent-600": "225 29 72",
      "--accent-700": "190 18 60",
      "--accent-950": "76 5 25",
      "--orb-1": "rgba(225, 29, 72, 0.22)",
      "--orb-2": "rgba(249, 115, 22, 0.14)",
      "--orb-3": "rgba(168, 85, 247, 0.10)",
    },
  },
  {
    id: "violet",
    name: "Violet Night",
    swatch: "#8b5cf6",
    vars: {
      "--accent-300": "196 181 253",
      "--accent-400": "167 139 250",
      "--accent-500": "139 92 246",
      "--accent-600": "124 58 237",
      "--accent-700": "109 40 217",
      "--accent-950": "46 16 101",
      "--orb-1": "rgba(109, 40, 217, 0.22)",
      "--orb-2": "rgba(79, 70, 229, 0.16)",
      "--orb-3": "rgba(245, 158, 11, 0.10)",
    },
  },
  {
    id: "ocean",
    name: "Ocean Cyan",
    swatch: "#06b6d4",
    vars: {
      "--accent-300": "103 232 249",
      "--accent-400": "34 211 238",
      "--accent-500": "6 182 212",
      "--accent-600": "8 145 178",
      "--accent-700": "14 116 144",
      "--accent-950": "8 51 68",
      "--orb-1": "rgba(6, 182, 212, 0.22)",
      "--orb-2": "rgba(37, 99, 235, 0.16)",
      "--orb-3": "rgba(20, 184, 166, 0.12)",
    },
  },
  {
    id: "emerald",
    name: "Emerald Jade",
    swatch: "#10b981",
    vars: {
      "--accent-300": "110 231 183",
      "--accent-400": "52 211 153",
      "--accent-500": "16 185 129",
      "--accent-600": "5 150 105",
      "--accent-700": "4 120 87",
      "--accent-950": "2 44 34",
      "--orb-1": "rgba(16, 185, 129, 0.22)",
      "--orb-2": "rgba(20, 184, 166, 0.15)",
      "--orb-3": "rgba(59, 130, 246, 0.10)",
    },
  },
  {
    id: "amber",
    name: "Sunset Gold",
    swatch: "#f59e0b",
    vars: {
      "--accent-300": "252 211 77",
      "--accent-400": "251 191 36",
      "--accent-500": "245 158 11",
      "--accent-600": "217 119 6",
      "--accent-700": "180 83 9",
      "--accent-950": "69 26 3",
      "--orb-1": "rgba(245, 158, 11, 0.22)",
      "--orb-2": "rgba(234, 88, 12, 0.16)",
      "--orb-3": "rgba(244, 63, 94, 0.10)",
    },
  },
  {
    id: "sakura",
    name: "Sakura Pink",
    swatch: "#ec4899",
    vars: {
      "--accent-300": "249 168 212",
      "--accent-400": "244 114 182",
      "--accent-500": "236 72 153",
      "--accent-600": "219 39 119",
      "--accent-700": "190 24 93",
      "--accent-950": "80 7 36",
      "--orb-1": "rgba(236, 72, 153, 0.22)",
      "--orb-2": "rgba(168, 85, 247, 0.16)",
      "--orb-3": "rgba(244, 114, 182, 0.10)",
    },
  },
  {
    id: "cyber",
    name: "Neon Cyber",
    swatch: "#14b8a6",
    vars: {
      "--accent-300": "94 234 212",
      "--accent-400": "45 212 191",
      "--accent-500": "20 184 166",
      "--accent-600": "13 148 136",
      "--accent-700": "15 118 110",
      "--accent-950": "4 47 46",
      "--orb-1": "rgba(20, 184, 166, 0.24)",
      "--orb-2": "rgba(217, 70, 239, 0.16)",
      "--orb-3": "rgba(56, 189, 248, 0.12)",
    },
  },
  {
    id: "cobalt",
    name: "Midnight Cobalt",
    swatch: "#3b82f6",
    vars: {
      "--accent-300": "147 197 253",
      "--accent-400": "96 165 250",
      "--accent-500": "59 130 246",
      "--accent-600": "37 99 235",
      "--accent-700": "29 78 216",
      "--accent-950": "23 37 84",
      "--orb-1": "rgba(37, 99, 235, 0.24)",
      "--orb-2": "rgba(99, 102, 241, 0.16)",
      "--orb-3": "rgba(14, 165, 233, 0.12)",
    },
  },
  {
    id: "bloodmoon",
    name: "Blood Moon",
    swatch: "#ef4444",
    vars: {
      "--accent-300": "252 165 165",
      "--accent-400": "248 113 113",
      "--accent-500": "239 68 68",
      "--accent-600": "220 38 38",
      "--accent-700": "185 28 28",
      "--accent-950": "69 10 10",
      "--orb-1": "rgba(220, 38, 38, 0.25)",
      "--orb-2": "rgba(153, 27, 27, 0.18)",
      "--orb-3": "rgba(249, 115, 22, 0.10)",
    },
  },
  {
    id: "amethyst",
    name: "Royal Amethyst",
    swatch: "#a855f7",
    vars: {
      "--accent-300": "216 180 254",
      "--accent-400": "192 132 252",
      "--accent-500": "168 85 247",
      "--accent-600": "147 51 234",
      "--accent-700": "126 34 206",
      "--accent-950": "59 7 100",
      "--orb-1": "rgba(147, 51, 234, 0.24)",
      "--orb-2": "rgba(236, 72, 153, 0.14)",
      "--orb-3": "rgba(99, 102, 241, 0.12)",
    },
  },
  {
    id: "frost",
    name: "Arctic Frost",
    swatch: "#38bdf8",
    vars: {
      "--accent-300": "125 211 252",
      "--accent-400": "56 189 248",
      "--accent-500": "14 165 233",
      "--accent-600": "2 132 199",
      "--accent-700": "3 105 161",
      "--accent-950": "8 47 73",
      "--orb-1": "rgba(14, 165, 233, 0.22)",
      "--orb-2": "rgba(148, 163, 184, 0.16)",
      "--orb-3": "rgba(56, 189, 248, 0.12)",
    },
  },
  {
    id: "ember",
    name: "Copper Ember",
    swatch: "#f97316",
    vars: {
      "--accent-300": "253 186 116",
      "--accent-400": "251 146 60",
      "--accent-500": "249 115 22",
      "--accent-600": "234 88 12",
      "--accent-700": "194 65 12",
      "--accent-950": "67 20 7",
      "--orb-1": "rgba(234, 88, 12, 0.24)",
      "--orb-2": "rgba(225, 29, 72, 0.15)",
      "--orb-3": "rgba(245, 158, 11, 0.12)",
    },
  },
];

function hexToRgb(hex) {
  const clean = String(hex || "").replace("#", "");
  if (!/^[0-9a-f]{6}$/i.test(clean)) return [244, 63, 94];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function mix(rgb, target, amount) {
  return rgb.map((c, i) => Math.round(c + (target[i] - c) * amount));
}

export function getCustomAccentHex() {
  try {
    return localStorage.getItem(CUSTOM_ACCENT_KEY) || "#f43f5e";
  } catch {
    return "#f43f5e";
  }
}

export function getSavedThemeId() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "custom") return "custom";
    return THEMES.some((t) => t.id === saved) ? saved : "crimson";
  } catch {
    return "crimson";
  }
}

export function applyCustomAccent(hex) {
  const base = hexToRgb(hex);
  const c300 = mix(base, [255, 255, 255], 0.45);
  const c400 = mix(base, [255, 255, 255], 0.22);
  const c600 = mix(base, [0, 0, 0], 0.15);
  const c700 = mix(base, [0, 0, 0], 0.32);
  const c950 = mix(base, [0, 0, 0], 0.72);
  const root = document.documentElement;
  root.style.setProperty("--accent-300", c300.join(" "));
  root.style.setProperty("--accent-400", c400.join(" "));
  root.style.setProperty("--accent-500", base.join(" "));
  root.style.setProperty("--accent-600", c600.join(" "));
  root.style.setProperty("--accent-700", c700.join(" "));
  root.style.setProperty("--accent-950", c950.join(" "));
  root.style.setProperty("--orb-1", `rgba(${c600.join(", ")}, 0.24)`);
  root.style.setProperty("--orb-2", `rgba(${base.join(", ")}, 0.15)`);
  root.style.setProperty("--orb-3", `rgba(${c400.join(", ")}, 0.10)`);
  try {
    localStorage.setItem(CUSTOM_ACCENT_KEY, hex);
    localStorage.setItem(THEME_KEY, "custom");
  } catch {}
  return "custom";
}

export function applyTheme(themeId) {
  if (themeId === "custom") {
    return applyCustomAccent(getCustomAccentHex());
  }
  const theme =
    THEMES.find((t) => t.id === themeId) ||
    THEMES.find((t) => t.id === "crimson") ||
    THEMES[0];
  const root = document.documentElement;
  for (const [k, v] of Object.entries(theme.vars)) {
    root.style.setProperty(k, v);
  }
  try {
    localStorage.setItem(THEME_KEY, theme.id);
  } catch {}
  return theme.id;
}

export function getUiPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(UI_PREFS_KEY) || "{}");
    return {
      blur: ["low", "normal", "high"].includes(raw.blur) ? raw.blur : "normal",
      orbs: typeof raw.orbs === "boolean" ? raw.orbs : true,
      liquidGlass: typeof raw.liquidGlass === "boolean" ? raw.liquidGlass : true,
      snow: typeof raw.snow === "boolean" ? raw.snow : false,
    };
  } catch {
    return { blur: "normal", orbs: true, liquidGlass: true, snow: false };
  }
}

export function applyUiPrefs(patch = {}) {
  const next = { ...getUiPrefs(), ...patch };
  const root = document.documentElement;
  const blurPx = next.blur === "low" ? "8px" : next.blur === "high" ? "38px" : "24px";
  root.style.setProperty("--glass-blur", blurPx);
  root.style.setProperty("--orb-opacity", next.orbs ? "1" : "0");
  root.classList.toggle("no-glass", !next.liquidGlass);
  try {
    localStorage.setItem(UI_PREFS_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent("ani3lix:ui-prefs-changed", { detail: next }));
  } catch {}
  return next;
}
