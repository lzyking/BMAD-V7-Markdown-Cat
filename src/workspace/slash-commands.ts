import { getLocale, t, type LocaleId, type TranslationKey } from "../i18n";

export interface SlashCommandSelection {
  anchorOffset: number;
  headOffset?: number;
}

export interface SlashCommand {
  id: string;
  label: string;
  keywords: string;
  icon: string;
  hint: string;
  insert: string;
  selection: SlashCommandSelection;
}

export interface SlashTriggerMatch {
  query: string;
  matchStartInLine: number;
}

interface SlashCommandDef {
  id: string;
  labelKey: TranslationKey;
  keywords: string;
  icon: string;
  hint: string;
  insertKey?: TranslationKey;
  staticInsert?: string;
  resolveSelection: (locale: LocaleId) => SlashCommandSelection;
}

const SLASH_COMMAND_DEFS: readonly SlashCommandDef[] = [
  {
    id: "h1",
    labelKey: "slash.cmd.h1",
    keywords: "h1 title heading biaoti 标题",
    icon: "H1",
    hint: "#",
    staticInsert: "# ",
    resolveSelection: () => ({ anchorOffset: 2 }),
  },
  {
    id: "h2",
    labelKey: "slash.cmd.h2",
    keywords: "h2 subtitle heading 标题",
    icon: "H2",
    hint: "##",
    staticInsert: "## ",
    resolveSelection: () => ({ anchorOffset: 3 }),
  },
  {
    id: "h3",
    labelKey: "slash.cmd.h3",
    keywords: "h3 heading 标题",
    icon: "H3",
    hint: "###",
    staticInsert: "### ",
    resolveSelection: () => ({ anchorOffset: 4 }),
  },
  {
    id: "h4",
    labelKey: "slash.cmd.h4",
    keywords: "h4 heading 标题",
    icon: "H4",
    hint: "####",
    staticInsert: "#### ",
    resolveSelection: () => ({ anchorOffset: 5 }),
  },
  {
    id: "ul",
    labelKey: "slash.cmd.ul",
    keywords: "ul bullet list unordered 列表 无序",
    icon: "≡",
    hint: "-",
    staticInsert: "- ",
    resolveSelection: () => ({ anchorOffset: 2 }),
  },
  {
    id: "ol",
    labelKey: "slash.cmd.ol",
    keywords: "ol ordered number list 列表 有序",
    icon: "1.",
    hint: "1.",
    staticInsert: "1. ",
    resolveSelection: () => ({ anchorOffset: 3 }),
  },
  {
    id: "todo",
    labelKey: "slash.cmd.todo",
    keywords: "todo task check 待办",
    icon: "☑",
    hint: "[]",
    staticInsert: "- [ ] ",
    resolveSelection: () => ({ anchorOffset: 6 }),
  },
  {
    id: "callout",
    labelKey: "slash.cmd.callout",
    keywords: "callout note tip 标注 提示",
    icon: "T",
    hint: "[!NOTE]",
    staticInsert: "> [!NOTE]\n> ",
    resolveSelection: () => ({ anchorOffset: 12 }),
  },
  {
    id: "quote",
    labelKey: "slash.cmd.quote",
    keywords: "quote blockquote 引用",
    icon: "❝",
    hint: "\"",
    staticInsert: "> ",
    resolveSelection: () => ({ anchorOffset: 2 }),
  },
  {
    id: "table",
    labelKey: "slash.cmd.table",
    keywords: "table grid 表格",
    icon: "⊞",
    hint: "| |",
    insertKey: "slash.cmd.tableInsert",
    resolveSelection: (locale) =>
      locale === "en-US"
        ? { anchorOffset: 2, headOffset: 10 }
        : { anchorOffset: 2, headOffset: 5 },
  },
  {
    id: "hr",
    labelKey: "slash.cmd.hr",
    keywords: "hr divider line 分隔",
    icon: "—",
    hint: "---",
    staticInsert: "---\n",
    resolveSelection: () => ({ anchorOffset: 4 }),
  },
  {
    id: "code",
    labelKey: "slash.cmd.code",
    keywords: "code fence block 代码",
    icon: "</>",
    hint: "```",
    staticInsert: "```\n\n```",
    resolveSelection: () => ({ anchorOffset: 4 }),
  },
  {
    id: "link",
    labelKey: "slash.cmd.link",
    keywords: "link url 链接",
    icon: "🔗",
    hint: "[]()",
    insertKey: "slash.cmd.linkInsert",
    resolveSelection: (locale) =>
      locale === "en-US"
        ? { anchorOffset: 1, headOffset: 10 }
        : { anchorOffset: 1, headOffset: 5 },
  },
  {
    id: "image",
    labelKey: "slash.cmd.image",
    keywords: "image picture img tupian 图片 插图",
    icon: "🖼",
    hint: "![]()",
    staticInsert: "",
    resolveSelection: () => ({ anchorOffset: 0 }),
  },
];

export function getSlashCommands(locale: LocaleId = getLocale()): SlashCommand[] {
  return SLASH_COMMAND_DEFS.map((def) => ({
    id: def.id,
    label: t(def.labelKey, undefined, locale),
    keywords: def.keywords,
    icon: def.icon,
    hint: def.hint,
    insert: def.insertKey ? t(def.insertKey, undefined, locale) : (def.staticInsert ?? ""),
    selection: def.resolveSelection(locale),
  }));
}

export const SLASH_COMMANDS: readonly SlashCommand[] = getSlashCommands("zh-CN");

const SLASH_TRIGGER_RE = /(?:^|\s)\/([^\s]*)$/;

/**
 * Matches a `/` command trigger at line start or immediately after whitespace,
 * suppressing URLs (`https://example.com`) and file paths (`src/main`).
 */
export function matchSlashTrigger(
  lineText: string,
  cursorInLine: number
): SlashTriggerMatch | null {
  const clampedCursor = Math.max(0, Math.min(cursorInLine, lineText.length));
  const prefix = lineText.slice(0, clampedCursor);
  const match = SLASH_TRIGGER_RE.exec(prefix);
  if (!match) {
    return null;
  }
  const query = match[1] ?? "";
  const matchStartInLine = clampedCursor - query.length - 1;
  return {
    query,
    matchStartInLine,
  };
}

/**
 * Filters slash commands case-insensitively by id, localized label, or bilingual keywords.
 */
export function filterSlashCommands(
  query: string,
  locale: LocaleId = getLocale()
): SlashCommand[] {
  const commands = getSlashCommands(locale);
  const normalized = query.toLowerCase();
  if (!normalized) {
    return commands;
  }
  return commands.filter(
    (cmd) =>
      cmd.id.toLowerCase().includes(normalized) ||
      cmd.label.toLowerCase().includes(normalized) ||
      cmd.keywords.toLowerCase().includes(normalized)
  );
}
