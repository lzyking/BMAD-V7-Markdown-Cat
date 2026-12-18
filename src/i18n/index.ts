import { isAppError, type ErrorCode } from "../ipc/client";
import { enUS } from "./en-US";
import {
  SUPPORTED_LOCALES,
  type LocaleId,
  type LocalePreset,
  type TranslationParams,
} from "./types";
import { zhCN, type TranslationDictionary, type TranslationKey } from "./zh-CN";

export { SUPPORTED_LOCALES };
export type { LocaleId, LocalePreset, TranslationParams, TranslationKey, TranslationDictionary };

export const LOCALE_STORAGE_KEY = "markdown-cat.locale";

const DICTIONARIES: Record<LocaleId, TranslationDictionary> = {
  "zh-CN": zhCN,
  "en-US": enUS,
};

const ERROR_CODE_KEYS: Record<ErrorCode, TranslationKey> = {
  CONFIG_READ_FAILED: "error.CONFIG_READ_FAILED",
  CONFIG_WRITE_FAILED: "error.CONFIG_WRITE_FAILED",
  DIR_NOT_FOUND: "error.DIR_NOT_FOUND",
  DIR_NOT_WRITABLE: "error.DIR_NOT_WRITABLE",
  FILE_NOT_FOUND: "error.FILE_NOT_FOUND",
  FILE_READ_FAILED: "error.FILE_READ_FAILED",
  FILE_WRITE_FAILED: "error.FILE_WRITE_FAILED",
  INVALID_PATH: "error.INVALID_PATH",
  DIALOG_FAILED: "error.DIALOG_FAILED",
  UNSUPPORTED_IMAGE_FORMAT: "error.UNSUPPORTED_IMAGE_FORMAT",
  IMAGE_TOO_LARGE: "error.IMAGE_TOO_LARGE",
  EXPORT_FAILED: "error.EXPORT_FAILED",
};

let activeLocale: LocaleId = "zh-CN";
const listeners = new Set<(locale: LocaleId) => void>();

export function normalizeLocaleId(value: unknown): LocaleId | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "zh-CN") return "zh-CN";
  if (trimmed === "en-US") return "en-US";
  return null;
}

export function detectDefaultLocale(navLang?: string): LocaleId {
  const raw =
    navLang ?? (typeof navigator !== "undefined" ? navigator.language : "");
  return raw.toLowerCase().startsWith("zh") ? "zh-CN" : "en-US";
}

export function readCachedLocale(): LocaleId | null {
  if (typeof localStorage === "undefined") return null;
  try {
    return normalizeLocaleId(localStorage.getItem(LOCALE_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function writeCachedLocale(locale: LocaleId): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage quota/privacy errors
  }
}

export function getLocale(): LocaleId {
  return activeLocale;
}

export function getLocalePreset(locale: LocaleId = activeLocale): LocalePreset {
  return SUPPORTED_LOCALES.find((p) => p.id === locale) ?? SUPPORTED_LOCALES[0];
}

export function setLocale(
  locale: LocaleId,
  options?: { persistCache?: boolean; notify?: boolean }
): LocaleId {
  const changed = activeLocale !== locale;
  activeLocale = locale;
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.lang = locale;
  }
  if (options?.persistCache !== false) {
    writeCachedLocale(locale);
  }
  if (changed && options?.notify !== false) {
    for (const listener of listeners) {
      listener(locale);
    }
  }
  return locale;
}

export function onLocaleChange(listener: (locale: LocaleId) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function t(
  key: TranslationKey,
  params?: TranslationParams,
  locale: LocaleId = activeLocale
): string {
  const dict = DICTIONARIES[locale] ?? zhCN;
  let template = dict[key] ?? zhCN[key];
  if (!params) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name: string) => {
    if (Object.prototype.hasOwnProperty.call(params, name)) {
      return String(params[name]);
    }
    return match;
  });
}

export function formatLocalizedError(
  err: unknown,
  locale: LocaleId = activeLocale
): string {
  if (isAppError(err)) {
    const key = ERROR_CODE_KEYS[err.code];
    if (key) {
      const summary = t(key, undefined, locale);
      const rawMsg = err.message.trim();
      if (!rawMsg) return summary;
      return locale === "zh-CN" ? `${summary}（${rawMsg}）` : `${summary}: ${rawMsg}`;
    }
    return err.message;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return String(err);
}
