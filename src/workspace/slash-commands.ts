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

export const SLASH_COMMANDS: readonly SlashCommand[] = [
  {
    id: "h1",
    label: "标题 1",
    keywords: "h1 title biaoti 标题",
    icon: "H1",
    hint: "#",
    insert: "# ",
    selection: { anchorOffset: 2 },
  },
  {
    id: "h2",
    label: "标题 2",
    keywords: "h2 subtitle 标题",
    icon: "H2",
    hint: "##",
    insert: "## ",
    selection: { anchorOffset: 3 },
  },
  {
    id: "h3",
    label: "标题 3",
    keywords: "h3 标题",
    icon: "H3",
    hint: "###",
    insert: "### ",
    selection: { anchorOffset: 4 },
  },
  {
    id: "h4",
    label: "标题 4",
    keywords: "h4 标题",
    icon: "H4",
    hint: "####",
    insert: "#### ",
    selection: { anchorOffset: 5 },
  },
  {
    id: "ul",
    label: "项目符号列表",
    keywords: "ul bullet list 列表 无序",
    icon: "≡",
    hint: "-",
    insert: "- ",
    selection: { anchorOffset: 2 },
  },
  {
    id: "ol",
    label: "有序列表",
    keywords: "ol ordered number 列表 有序",
    icon: "1.",
    hint: "1.",
    insert: "1. ",
    selection: { anchorOffset: 3 },
  },
  {
    id: "todo",
    label: "待办事项",
    keywords: "todo task check 待办",
    icon: "☑",
    hint: "[]",
    insert: "- [ ] ",
    selection: { anchorOffset: 6 },
  },
  {
    id: "callout",
    label: "标注",
    keywords: "callout note tip 标注 提示",
    icon: "T",
    hint: "[!NOTE]",
    insert: "> [!NOTE]\n> ",
    selection: { anchorOffset: 12 },
  },
  {
    id: "quote",
    label: "引用",
    keywords: "quote blockquote 引用",
    icon: "❝",
    hint: "\"",
    insert: "> ",
    selection: { anchorOffset: 2 },
  },
  {
    id: "table",
    label: "表格",
    keywords: "table grid 表格",
    icon: "⊞",
    hint: "| |",
    insert: "| 列 1 | 列 2 |\n| --- | --- |\n|  |  |\n",
    selection: { anchorOffset: 2, headOffset: 5 },
  },
  {
    id: "hr",
    label: "分隔线",
    keywords: "hr divider line 分隔",
    icon: "—",
    hint: "---",
    insert: "---\n",
    selection: { anchorOffset: 4 },
  },
  {
    id: "code",
    label: "代码块",
    keywords: "code fence 代码",
    icon: "</>",
    hint: "```",
    insert: "```\n\n```",
    selection: { anchorOffset: 4 },
  },
  {
    id: "link",
    label: "链接",
    keywords: "link url 链接",
    icon: "🔗",
    hint: "[]()",
    insert: "[链接文字](https://)",
    selection: { anchorOffset: 1, headOffset: 5 },
  },
  {
    id: "image",
    label: "图片",
    keywords: "image picture img tupian 图片 插图",
    icon: "🖼",
    hint: "![]()",
    insert: "",
    selection: { anchorOffset: 0 },
  },
];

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
 * Filters `SLASH_COMMANDS` case-insensitively by id, label, or keywords.
 */
export function filterSlashCommands(query: string): SlashCommand[] {
  const normalized = query.toLowerCase();
  if (!normalized) {
    return [...SLASH_COMMANDS];
  }
  return SLASH_COMMANDS.filter(
    (cmd) =>
      cmd.id.toLowerCase().includes(normalized) ||
      cmd.label.toLowerCase().includes(normalized) ||
      cmd.keywords.toLowerCase().includes(normalized)
  );
}
