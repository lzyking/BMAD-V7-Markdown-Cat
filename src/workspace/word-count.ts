import { t } from "../i18n";

export interface WordCountResult {
  words: number;
  chars: number;
}

function isCjkWordChar(code: number): boolean {
  return (
    (code >= 0x4e00 && code <= 0x9fff) || // CJK Unified Ideographs
    (code >= 0x3400 && code <= 0x4dbf) || // CJK Unified Ideographs Extension A
    (code >= 0xf900 && code <= 0xfaff) || // CJK Compatibility Ideographs
    (code >= 0x3040 && code <= 0x309f) || // Hiragana
    (code >= 0x30a0 && code <= 0x30ff) || // Katakana
    (code >= 0x31f0 && code <= 0x31ff) || // Katakana Phonetic Extensions
    (code >= 0xac00 && code <= 0xd7af) || // Hangul Syllables
    (code >= 0x1100 && code <= 0x11ff) || // Hangul Jamo
    (code >= 0x3130 && code <= 0x318f) // Hangul Compatibility Jamo
  );
}

function isAsciiWordChar(code: number): boolean {
  return (
    (code >= 0x30 && code <= 0x39) || // 0-9
    (code >= 0x41 && code <= 0x5a) || // A-Z
    (code >= 0x61 && code <= 0x7a) // a-z
  );
}

/**
 * Counts CJK ideographs/kana/hangul (excluding punctuation) plus `[A-Za-z0-9]+` tokens,
 * and total UTF-16 character length in a single O(n) pass.
 */
export function countWordsAndChars(text: string): WordCountResult {
  const chars = text.length;
  if (chars === 0) {
    return { words: 0, chars: 0 };
  }

  let words = 0;
  let inAsciiWord = false;

  for (let i = 0; i < chars; i += 1) {
    const code = text.charCodeAt(i);
    if (isAsciiWordChar(code)) {
      if (!inAsciiWord) {
        words += 1;
        inAsciiWord = true;
      }
    } else {
      inAsciiWord = false;
      if (isCjkWordChar(code)) {
        words += 1;
      }
    }
  }

  return { words, chars };
}

export function formatWordCount(result: WordCountResult): string {
  return t("status.wordCount", { words: result.words, chars: result.chars });
}
