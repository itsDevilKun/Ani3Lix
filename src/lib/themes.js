const THEME_KEY = "ani3lix_theme_v1";

export const THEMES = [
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
];

export function getSavedThemeId() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return THEMES.some((t) => t.id === saved) ? saved : "crimson";
  } catch {
    return "crimson";
  }
}

export function applyTheme(themeId) {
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
  } catch {
    // ignore storage errors
  }
  return theme.id;
}
