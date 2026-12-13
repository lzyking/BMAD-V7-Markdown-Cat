---
title: "写作效率与 Antigravity 视觉增强（V1.5） — Epic UX Design"
template: ux-epic
label: "Epic UX Design"
version: 1.1.0
category: ux-product
status: final
created: "2026-12-13"
updated: "2026-12-13"
sources:
  - _bmad-output/initiative-markdown-cat/tickets/epic-02/epic-02.md
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/DESIGN.md
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/EXPERIENCE.md
  - _bmad-output/initiative-markdown-cat/prd-markdown-cat/prd-markdown-cat.md
  - _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md
  - src/styles/tokens.css
  - src/editor/cm-editor.ts
  - src/preview/markdown-preview.ts
---

# 写作效率与 Antigravity 视觉增强（V1.5） — Epic UX Design

## Table of Contents
- [Context and inherited system](#context-and-inherited-system)
- [Screens and IA](#screens-and-ia)
- [Flows and journeys](#flows-and-journeys)
- [States and edge cases](#states-and-edge-cases)
- [Component and visual deltas](#component-and-visual-deltas)
- [Microcopy and accessibility](#microcopy-and-accessibility)
- [Mockups and visual references](#mockups-and-visual-references)
- [System impact and deferred](#system-impact-and-deferred)
- [Open questions](#open-questions)

## Context and inherited system
- **Epic 范围与目标**：本设计覆盖 [epic-02.md](../epic-02.md) 定义的 `CAP-6`（`/` 快捷语法面板、实时字数统计、双栏同步滚动、Antigravity 多主题切换），承接 PRD `UJ-4` 与渲染性能目标 `OKR-4`（万字文档键入渲染 `≤ 30 ms`），并严格遵守 `INV-1..3`（单文件绿色离线）与 `INV-5`（单一纯净工作界面）。
- **继承系统与本地增量**：只读继承父级 [DESIGN.md](../../../ux-system-markdown-cat/DESIGN.md) 的 Obsidian Studio 默认色板、字体栈、圆角及 `34px` 顶栏 / `24px` 状态栏骨架；同时在 [./DESIGN.md](./DESIGN.md) 中补充 `Midnight Graphite` 与 `Paper Studio` 两套主题映射及浮层 Token 增量，在 [./EXPERIENCE.md](./EXPERIENCE.md) 中固化交互契约。

## Screens and IA
本 Epic 不新增独立页面或模态弹窗，全部能力收敛在现有双栏主工作区内，详见 [EXPERIENCE.md#information-architecture](./EXPERIENCE.md#information-architecture)：

| Surface | Reached from | Purpose | Covers REQ/R |
| :--- | :--- | :--- | :--- |
| `/` 快捷语法浮层 | 编辑区行首或空格后输入 `/` | 过滤并插入 13 项常用 Markdown 语法 | `CAP-6`, `UJ-4` |
| 顶栏「主题」按钮 | 顶栏右侧操作区 | 顶部快速打开 `ThemePreset` 选择浮层 | `CAP-6`, `UJ-4` |
| 状态栏扩展区 | 底部 `24px` 状态栏右侧 | 展示 `字数 · 字符数`、常驻 `同步滚动` 开关及主题入口 | `CAP-6`, `OKR-4` |
| `ThemePreset` 选择浮层 | 点击顶栏「主题」或状态栏主题名 | 预览色点并无闪烁切换 3 套 `--mc-*` 主题 | `CAP-6`, `INV-3` |

## Flows and journeys
三条核心用户旅程已完整记录于 [EXPERIENCE.md#key-flows](./EXPERIENCE.md#key-flows)：
1. **Flow-E2-1**：初学者在左栏输入 `/` 呼出 13 项语法面板，过滤并回车插入语法，右栏 `≤ 30 ms` 实时渲染（`CAP-6`, `UJ-4`）。
2. **Flow-E2-2**：写作者从顶栏或状态栏打开主题浮层，在 `Obsidian Studio`、`Midnight Graphite`、`Paper Studio` 间零闪烁切换并持久化至 `~/.markdown-cat/config.json`（`CAP-6`, `OKR-4`）。
3. **Flow-E2-3**：写作者在长文档中默认启用双栏同步滚动，并可随时通过状态栏常驻开关切换为独立滚动（`CAP-6`）。

## States and edge cases
全状态矩阵（包含空匹配、视口边界翻转、空文档/单栏不可滚动保护、配置损坏回退、离线权限降级及 `K0 -> K1 -> K2` 关键帧分镜）已固化在 [EXPERIENCE.md#state-patterns](./EXPERIENCE.md#state-patterns)。

## Component and visual deltas
- **组件行为增量**：`/` 13 项词表与触发防误触规则、中英文混排字数统计口径、双栏同步滚动防循环锁与 `ThemePreset` 双入口同步规则见 [EXPERIENCE.md#component-patterns](./EXPERIENCE.md#component-patterns)。
- **视觉 Token 增量**：3 套主题完整 `--mc-*` 色板对照表及 `{components.slash-popover}`、`{components.theme-popover}` 尺寸规范见 [./DESIGN.md](./DESIGN.md)。

## Microcopy and accessibility
- **中文微文案**：按钮坚持 2–4 字短语（`主题`、`同步滚动: 开` / `同步滚动: 关`）；`/` 面板底部提示为 `关闭菜单 esc`，空匹配提示为 `无匹配语法，继续输入将关闭`。
- **可用性基线**：不启用正式 WCAG/ARIA 认证；确保浅色 `Paper Studio` 与深色主题的高对比度阅读，且 `/` 面板与主题切换均支持完整键盘操作（`↑` / `↓` / `Enter` / `Esc`），详见 [EXPERIENCE.md#accessibility-floor](./EXPERIENCE.md#accessibility-floor)。

## Mockups and visual references
- **已归档交互原型**：[epic-02-prototype.html](./mockups/epic-02-prototype.html)（自包含单文件 HTML/CSS/JS，零外部请求，覆盖 3 套主题实时切换、顶栏/状态栏双入口、13 项 `/` 滚动面板、实时字数统计与双栏同步滚动），已内联链接于 [EXPERIENCE.md#information-architecture](./EXPERIENCE.md#information-architecture)。
- **用户输入参考**：用户提供的 Notion `/` 面板截图已用于对齐标题 1–4、列表、待办、标注、引用、表格、分隔线及底部 `关闭菜单 esc` 交互形态。

## System impact and deferred
- **上游系统影响**：建议后续将 `Midnight Graphite` 与 `Paper Studio` 两套主题色板合并回父级 [ux-system-markdown-cat/DESIGN.md](../../../ux-system-markdown-cat/DESIGN.md)，并将顶栏「主题」按钮纳入父级 `EXPERIENCE.md` 顶栏按钮清单。
- **延后功能（Deferred）**：
  - **折叠列表（Toggle List）**：因纯 Markdown 无原生折叠语法且当前渲染器（`src/preview/markdown-preview.ts`）禁用原始 HTML（`html: false`），用户确认延后至后续版本再设计与开发。
  - **多层级「页面 / 链接到页面」**：与 `INV-5` 单一纯净工作界面不符，不纳入本产品路线；由 Markdown 原生「链接」`[文字](url)` 替代。

## Open questions
暂无阻塞性问题。
