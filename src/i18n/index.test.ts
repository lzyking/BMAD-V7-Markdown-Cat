// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  LOCALE_STORAGE_KEY,
  detectDefaultLocale,
  formatLocalizedError,
  getLocale,
  normalizeLocaleId,
  onLocaleChange,
  readCachedLocale,
  setLocale,
  t,
} from "./index";
import { zhCN } from "./zh-CN";
import { enUS } from "./en-US";
import type { AppError } from "../ipc/client";

describe("i18n module", () => {
  beforeEach(() => {
    localStorage.clear();
    setLocale("zh-CN", { persistCache: false, notify: false });
  });

  it("enforces identical dictionary keys between zh-CN and en-US", () => {
    const zhKeys = Object.keys(zhCN).sort();
    const enKeys = Object.keys(enUS).sort();
    expect(enKeys).toEqual(zhKeys);
    for (const key of zhKeys) {
      expect((enUS as Record<string, string>)[key].trim().length).toBeGreaterThan(0);
    }
  });

  it("interpolates parameters in t() for both locales", () => {
    expect(t("status.wordCount", { words: 12, chars: 48 }, "zh-CN")).toBe("12 字 · 48 字符");
    expect(t("status.wordCount", { words: 12, chars: 48 }, "en-US")).toBe(
      "12 words · 48 chars"
    );
  });

  it("detects default locale from navigator.language", () => {
    expect(detectDefaultLocale("zh-CN")).toBe("zh-CN");
    expect(detectDefaultLocale("zh-TW")).toBe("zh-CN");
    expect(detectDefaultLocale("zh")).toBe("zh-CN");
    expect(detectDefaultLocale("en-US")).toBe("en-US");
    expect(detectDefaultLocale("en-GB")).toBe("en-US");
    expect(detectDefaultLocale("fr-FR")).toBe("en-US");
    expect(detectDefaultLocale("")).toBe("en-US");
  });

  it("normalizes valid locale IDs and rejects invalid ones", () => {
    expect(normalizeLocaleId("zh-CN")).toBe("zh-CN");
    expect(normalizeLocaleId("en-US")).toBe("en-US");
    expect(normalizeLocaleId("fr-FR")).toBeNull();
    expect(normalizeLocaleId(null)).toBeNull();
    expect(normalizeLocaleId(123)).toBeNull();
  });

  it("updates document.documentElement.lang, localStorage, and notifies subscribers on setLocale", () => {
    const listener = vi.fn();
    const unsubscribe = onLocaleChange(listener);

    setLocale("en-US");
    expect(getLocale()).toBe("en-US");
    expect(document.documentElement.lang).toBe("en-US");
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe("en-US");
    expect(readCachedLocale()).toBe("en-US");
    expect(listener).toHaveBeenCalledWith("en-US");

    // Calling setLocale with the same locale does not re-notify
    setLocale("en-US");
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    setLocale("zh-CN");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("formats AppError with translated ErrorCode summary while preserving raw message", () => {
    const err: AppError = {
      code: "DIR_NOT_WRITABLE",
      message: "Permission denied at /readonly",
    };
    const zh = formatLocalizedError(err, "zh-CN");
    expect(zh).toContain("存储目录无写入权限");
    expect(zh).toContain("Permission denied at /readonly");

    const en = formatLocalizedError(err, "en-US");
    expect(en).toContain("Storage folder is not writable");
    expect(en).toContain("Permission denied at /readonly");

    const unknownErr = { code: "SOME_FUTURE_CODE", message: "raw backend detail" };
    expect(formatLocalizedError(unknownErr, "en-US")).toBe("raw backend detail");
    expect(formatLocalizedError(new Error("boom"), "en-US")).toBe("boom");
  });
});
