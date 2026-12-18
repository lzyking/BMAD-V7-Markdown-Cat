export type LocaleId = "zh-CN" | "en-US";

export interface LocalePreset {
  id: LocaleId;
  label: string;
  shortLabel: string;
}

export const SUPPORTED_LOCALES: readonly LocalePreset[] = [
  { id: "zh-CN", label: "简体中文", shortLabel: "中" },
  { id: "en-US", label: "English", shortLabel: "EN" },
] as const;

export type TranslationParams = Record<string, string | number>;
