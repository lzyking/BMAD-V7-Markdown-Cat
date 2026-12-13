export type ThemeId = "obsidian" | "graphite" | "paper";

export interface ThemePreset {
  id: ThemeId;
  name: string;
  canvasColor: string;
  accentColor: string;
}

export const DEFAULT_THEME_ID: ThemeId = "obsidian";

export const THEME_PRESETS: readonly ThemePreset[] = [
  {
    id: "obsidian",
    name: "Obsidian Studio",
    canvasColor: "#0D1017",
    accentColor: "#38BDF8",
  },
  {
    id: "graphite",
    name: "Midnight Graphite",
    canvasColor: "#141416",
    accentColor: "#A78BFA",
  },
  {
    id: "paper",
    name: "Paper Studio",
    canvasColor: "#F8FAFC",
    accentColor: "#0284C7",
  },
] as const;

export function normalizeThemeId(raw: unknown): ThemeId {
  if (raw === "obsidian" || raw === "graphite" || raw === "paper") {
    return raw;
  }
  return DEFAULT_THEME_ID;
}

export function getThemePreset(id: ThemeId): ThemePreset {
  return THEME_PRESETS.find((preset) => preset.id === id) ?? THEME_PRESETS[0];
}

export function applyThemeToDocument(themeId: ThemeId): void {
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.dataset.theme = themeId;
  }
}
