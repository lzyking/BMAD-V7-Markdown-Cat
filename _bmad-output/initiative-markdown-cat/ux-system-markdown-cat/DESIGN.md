---
name: "Markdown Cat"
description: "Deep-tech dark dual-pane Markdown editor design system anchored on Obsidian Studio"
status: final
created: "2026-12-13"
updated: "2026-12-13"
colors:
  bg-canvas: "#0D1017"
  bg-elevated: "#131722"
  bg-preview: "#0F131C"
  bg-hover: "#1B2130"
  bg-code: "#161B26"
  bg-scrim: "#05070A"
  fg-primary: "#E6EDF3"
  fg-muted: "#8B949E"
  fg-subtle: "#57606A"
  fg-on-accent: "#071018"
  accent-primary: "#38BDF8"
  accent-tint: "#13293A"
  border-hairline: "#1E2533"
  border-strong: "#2C364A"
  status-success: "#34D399"
  status-warn: "#FBBF24"
  status-danger: "#F87171"
  syntax-heading: "#7DD3FC"
  syntax-code: "#A5F3FC"
  syntax-link: "#60A5FA"
  syntax-quote: "#94A3B8"
typography:
  ui:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', 'Segoe UI', sans-serif"
    fontSize: "12px"
    fontWeight: "500"
    lineHeight: "1.4"
  mono:
    fontFamily: "'JetBrains Mono', 'SF Mono', 'Fira Code', Menlo, Consolas, monospace"
    fontSize: "13.5px"
    fontWeight: "400"
    lineHeight: "1.7"
  prose:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', 'Noto Sans SC', sans-serif"
    fontSize: "15px"
    fontWeight: "400"
    lineHeight: "1.72"
  heading-1:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'PingFang SC', sans-serif"
    fontSize: "26px"
    fontWeight: "700"
    lineHeight: "1.3"
    letterSpacing: "-0.02em"
  heading-2:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'PingFang SC', sans-serif"
    fontSize: "19.5px"
    fontWeight: "650"
    lineHeight: "1.35"
  caption:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', sans-serif"
    fontSize: "11px"
    fontWeight: "400"
    lineHeight: "1.3"
rounded:
  sm: "4px"
  md: "8px"
  lg: "12px"
  full: "9999px"
  DEFAULT: "4px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "6": "24px"
  "8": "32px"
  topbar-height: "34px"
  statusbar-height: "24px"
  resizer-width: "5px"
  prose-measure: "72ch"
components:
  topbar:
    height: "{spacing.topbar-height}"
    background: "{colors.bg-elevated}"
    borderBottom: "{colors.border-hairline}"
    textColor: "{colors.fg-muted}"
    activeTextColor: "{colors.fg-primary}"
    fontSize: "{typography.ui.fontSize}"
  editor-pane:
    background: "{colors.bg-canvas}"
    textColor: "{colors.fg-primary}"
    gutterColor: "{colors.fg-subtle}"
    caretColor: "{colors.accent-primary}"
    fontFamily: "{typography.mono.fontFamily}"
    fontSize: "{typography.mono.fontSize}"
    lineHeight: "{typography.mono.lineHeight}"
  preview-pane:
    background: "{colors.bg-preview}"
    textColor: "{colors.fg-primary}"
    headingColor: "{colors.syntax-heading}"
    codeBackground: "{colors.bg-code}"
    codeColor: "{colors.syntax-code}"
    quoteBorder: "{colors.accent-primary}"
    quoteBackground: "{colors.accent-tint}"
    maxWidth: "{spacing.prose-measure}"
    fontFamily: "{typography.prose.fontFamily}"
    fontSize: "{typography.prose.fontSize}"
    lineHeight: "{typography.prose.lineHeight}"
  split-resizer:
    width: "{spacing.resizer-width}"
    background: "{colors.border-hairline}"
    hoverBackground: "{colors.accent-primary}"
  statusbar:
    height: "{spacing.statusbar-height}"
    background: "{colors.bg-elevated}"
    borderTop: "{colors.border-hairline}"
    textColor: "{colors.fg-muted}"
    fontSize: "{typography.caption.fontSize}"
  quick-open-modal:
    background: "{colors.bg-elevated}"
    border: "{colors.border-strong}"
    radius: "{rounded.lg}"
    itemHoverBackground: "{colors.bg-hover}"
    highlightColor: "{colors.accent-primary}"
  path-modal:
    background: "{colors.bg-elevated}"
    border: "{colors.border-strong}"
    radius: "{rounded.lg}"
    primaryButtonBg: "{colors.accent-primary}"
    primaryButtonFg: "{colors.fg-on-accent}"
  slash-popover:
    background: "{colors.bg-elevated}"
    border: "{colors.border-strong}"
    radius: "{rounded.md}"
    activeBg: "{colors.accent-tint}"
    activeFg: "{colors.fg-primary}"
---

# Markdown Cat — Design System (`DESIGN.md`)

## Brand & Style
**Markdown Cat** 采用 **Obsidian Studio（黑曜石工作台）** 作为 V1 默认视觉系统：受 Antigravity 风格启发，追求**深邃、冷冽、零干扰的精密写作仪器感**。界面通过极微弱的冷灰黑层级区分编辑区与预览区，用锐利的 1px 细线替代厚重阴影，让注意力完全落在文字与实时排版上。

## Colors
所有颜色变量在前端运行时统一映射为 `--mc-*` CSS 自定义属性，为 E02 多主题切换保留平滑替换能力：
- **画布与层级**：`{colors.bg-canvas}` 用于左栏源码编辑区底色；`{colors.bg-preview}` 用于右栏阅读预览区（略微提亮以形成自然分界）；`{colors.bg-elevated}` 用于顶栏、超薄状态栏与浮层卡片。
- **文字与对比**：`{colors.fg-primary}` 承载正文与代码；`{colors.fg-muted}` 用于顶栏按钮、状态栏与引文；`{colors.fg-subtle}` 专用于行号等辅助信息，避免抢夺视线。
- **强调与状态**：`{colors.accent-primary}`（电光青 `#38BDF8`）仅用于光标、活动分割线、主操作按钮与聚焦高亮；`{colors.status-success}` / `{colors.status-warn}` / `{colors.status-danger}` 分别表达自动保存完成、写入中/警告与错误状态。

## Typography
- **零外部字体依赖（INV-3）**：全部使用系统原生字体栈（macOS `SF Pro` / `PingFang SC` / `SF Mono`，Windows `Segoe UI` / `Consolas`），不发起网络字体请求，也不内嵌大体积字体文件以严守单文件体积上限。
- **双栏字号与行高**：左栏源码使用 `{typography.mono.fontSize}`（`13.5px`）配 `1.7` 宽松行高，保证 Markdown 标记清晰；右栏预览使用 `{typography.prose.fontSize}`（`15px`）配 `1.72` 行高，兼顾中文与英文混排呼吸感。

## Layout & Spacing
- **全屏无边工作区**：窗口由「顶栏（`{spacing.topbar-height}`）+ 双栏主体（`flex: 1`）+ 超薄状态栏（`{spacing.statusbar-height}`）」三段纵向构成，无左侧文件树或侧边栏。
- **可读行宽**：右栏预览正文锁定最大宽度 `{spacing.prose-measure}`（`72ch`）并水平居中，防止宽屏下文本行过长导致阅读疲劳。

## Elevation & Depth
- 主工作区保持绝对扁平，仅通过 `{colors.border-hairline}` 1px 细线与微弱背景色差划分区域。
- 浮层（居中快速历史文件浮层、路径缺失弹窗、E02 `/` 命令面板）使用 `{colors.bg-elevated}` 搭配 `{colors.border-strong}` 与暗色半透明遮罩 `{colors.bg-scrim}`，形成清晰的前后景深。

## Shapes
- 保持克制的工程圆角体系：行内按钮、输入框与代码标签使用 `{rounded.sm}`（`4px`）；代码块与命令面板使用 `{rounded.md}`（`8px`）；模态浮层卡片使用 `{rounded.lg}`（`12px`）；状态指示圆点与状态胶囊使用 `{rounded.full}`。

## Components
- **Topbar (`components.topbar`)**：采用 `34px` 紧凑单行高度，左侧为 macOS 窗口控制留白与当前自动命名文件名（`YYYYMMDD-HHMMSS.md`），右侧仅保留「新建」「打开历史」「存储路径」与实时自动保存胶囊。
- **Split Resizer (`components.split-resizer`)**：视觉宽度 `5px`，热区向左右各扩展 `4px` 方便鼠标抓取；悬停与拖拽时高亮为 `{colors.accent-primary}`。
- **Ultra-thin Statusbar (`components.statusbar`)**：V1 起常驻底部 `24px` 高度，左侧显示当前存储路径与分屏比例，右侧显示保存状态（E02 扩展字数统计与 Theme 切换）。
- **Quick-Open Modal (`components.quick-open-modal`)**：居中 Command-Palette 形态浮层，顶部即时搜索框 + 下方按最近修改时间倒序排列的 `.md` 文件列表。

## Do's and Don'ts
- **Do**：严格通过 `--mc-*` CSS 变量消费颜色，确保 E02 切换 Theme 时零组件硬编码残留。
- **Do**：用 1px `{colors.border-hairline}` 和克制的留白表达层次。
- **Don't**：禁止引入外部 CDN 字体/图标库或超过 2 层的阴影叠加。
- **Don't**：禁止在主工作区常驻任何营销横幅、欢迎卡片或左侧树形目录。
