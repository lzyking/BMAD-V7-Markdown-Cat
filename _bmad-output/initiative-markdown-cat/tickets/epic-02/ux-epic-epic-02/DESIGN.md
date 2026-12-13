---
name: "Markdown Cat — Epic 02 Theme & Component Delta"
description: "Epic 02 (V1.5) Antigravity ThemePreset palettes and slash/theme popover tokens inheriting system DESIGN.md"
status: final
created: "2026-12-13"
updated: "2026-12-13"
sources:
  - ../../../ux-system-markdown-cat/DESIGN.md
  - ../../../../src/styles/tokens.css
colors:
  bg-canvas: "#0D1017"
  bg-elevated: "#131722"
  bg-preview: "#0F131C"
  bg-hover: "#1B2130"
  bg-code: "#161B26"
  fg-primary: "#E6EDF3"
  fg-muted: "#8B949E"
  fg-subtle: "#57606A"
  accent-primary: "#38BDF8"
  accent-tint: "#13293A"
  border-hairline: "#1E2533"
  border-strong: "#2C364A"
rounded:
  sm: "4px"
  md: "8px"
  full: "9999px"
components:
  slash-popover:
    background: "{colors.bg-elevated}"
    border: "{colors.border-strong}"
    radius: "{rounded.md}"
    activeBg: "{colors.accent-tint}"
    activeFg: "{colors.fg-primary}"
    maxHeight: "280px"
    width: "268px"
  theme-popover:
    background: "{colors.bg-elevated}"
    border: "{colors.border-strong}"
    radius: "{rounded.md}"
    selectedBg: "{colors.accent-tint}"
    selectedFg: "{colors.fg-primary}"
    width: "236px"
---

# Epic 02 Design Delta (`DESIGN.md`)

本文件仅记录 `epic-02`（写作效率与 Antigravity 视觉增强）相对父级 [DESIGN.md](../../../ux-system-markdown-cat/DESIGN.md) 的增量 Token 与主题预设映射；所有基础字体栈、间距、圆角与默认 **Obsidian Studio** 色板均只读继承父级系统，不重复声明。

## ThemePreset 预设色板（`--mc-*` 运行时映射）

所有主题在运行时通过 `document.documentElement.dataset.theme` 切换 `--mc-*` CSS 变量，零组件硬编码、零页面刷新（[INV-3](../../../initiative-markdown-cat.md)、[OKR-4](../../epic-02.md)）：

| `--mc-*` Token | Obsidian Studio（默认） | Midnight Graphite（暖灰暗色） | Paper Studio（护眼浅色） |
| :--- | :--- | :--- | :--- |
| `--mc-bg-canvas` | `#0D1017` | `#141416` | `#F8FAFC` |
| `--mc-bg-elevated` | `#131722` | `#1C1C21` | `#F1F5F9` |
| `--mc-bg-preview` | `#0F131C` | `#17171A` | `#FFFFFF` |
| `--mc-bg-hover` | `#1B2130` | `#26262E` | `#E2E8F0` |
| `--mc-bg-code` | `#161B26` | `#202026` | `#F1F5F9` |
| `--mc-bg-scrim` | `rgba(5, 7, 10, 0.72)` | `rgba(10, 10, 12, 0.72)` | `rgba(15, 23, 42, 0.35)` |
| `--mc-fg-primary` | `#E6EDF3` | `#ECECF1` | `#0F172A` |
| `--mc-fg-muted` | `#8B949E` | `#9898A6` | `#475569` |
| `--mc-fg-subtle` | `#57606A` | `#5E5E6E` | `#94A3B8` |
| `--mc-fg-on-accent` | `#071018` | `#0F0D18` | `#FFFFFF` |
| `--mc-accent` | `#38BDF8` | `#A78BFA` | `#0284C7` |
| `--mc-accent-tint` | `#13293A` | `#28223D` | `#E0F2FE` |
| `--mc-border-hairline` | `#1E2533` | `#27272E` | `#E2E8F0` |
| `--mc-border-strong` | `#2C364A` | `#3A3A46` | `#CBD5E1` |
| `--mc-status-success` | `#34D399` | `#34D399` | `#059669` |
| `--mc-status-warn` | `#FBBF24` | `#FBBF24` | `#D97706` |
| `--mc-status-danger` | `#F87171` | `#F87171` | `#DC2626` |
| `--mc-syntax-heading` | `#7DD3FC` | `#C4B5FD` | `#0369A1` |
| `--mc-syntax-code` | `#A5F3FC` | `#DDD6FE` | `#0F766E` |

## 新增浮层组件 Token
- **Slash Command Popover (`{components.slash-popover}`)**: 宽度 `268px`，列表最大高度 `280px`（超出内部滚动），背景 `{colors.bg-elevated}`，边框 `{colors.border-strong}`，圆角 `{rounded.md}`，高亮项使用 `{colors.accent-tint}`。
- **Theme Picker Popover (`{components.theme-popover}`)**: 宽度 `236px`，支持顶栏向下锚定（`top: 40px`）与状态栏向上锚定（`bottom: 30px`），选中态使用 `{colors.accent-tint}` 与主题色点预览。
