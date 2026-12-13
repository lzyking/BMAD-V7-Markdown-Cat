---
title: "Markdown Cat — System UX Design"
template: ux-system
label: "System UX Design"
version: 1.0.0
category: ux-product
status: final
created: "2026-12-13"
updated: "2026-12-13"
sources:
  - ../initiative-markdown-cat.md
  - ../prd-markdown-cat/prd-markdown-cat.md
  - ../arch-spine-markdown-cat/arch-spine-markdown-cat.md
companions:
  - DESIGN.md
  - EXPERIENCE.md
---

# Markdown Cat — System UX Design

## Table of Contents
- [Design brief and foundation](#design-brief-and-foundation)
- [Visual identity and tokens](#visual-identity-and-tokens)
- [Information architecture](#information-architecture)
- [Component and state patterns](#component-and-state-patterns)
- [Interaction and accessibility](#interaction-and-accessibility)
- [Key system flows](#key-system-flows)
- [Artifacts and handoffs](#artifacts-and-handoffs)
- [Open questions](#open-questions)

## Design brief and foundation
- **主契约文件**：[DESIGN.md](./DESIGN.md)、[EXPERIENCE.md](./EXPERIENCE.md)（若与原型或外部稿件冲突，以 `DESIGN.md` 与 `EXPERIENCE.md` 为准）。
- **产品形态与平台**：桌面单机双栏 Markdown 编辑器（Tauri v2 + CodeMirror 6 + `markdown-it`），V1 面向受控 MacBook Pro 纯绿色免安装运行，V2 扩展 Windows 10/11，完全离线（[prd-markdown-cat.md](../prd-markdown-cat/prd-markdown-cat.md)、[arch-spine-markdown-cat.md](../arch-spine-markdown-cat/arch-spine-markdown-cat.md)）。
- **设计系统定位**：采用随界面自然生长的轻量定制 CSS Token 体系（`--mc-*` 变量前缀），不引入重型第三方 UI 组件库，严守单文件体积 ≤ 20 MB 与冷启动 ≤ 1 s。

## Visual identity and tokens
- **默认主视觉**：选定 **Obsidian Studio（黑曜石工作台）**（`#0D1017` 编辑画布、`#0F131C` 预览画布、`#131722` 顶栏与状态栏、`#E6EDF3` 主文字、`#38BDF8` 电光青强调色），详见 [DESIGN.md](./DESIGN.md)。
- **排版与圆角**：全系统原生字体栈（零外网字体请求），右栏阅读宽度锁定 `72ch`，统一 1px 细线层级与克制圆角（`4px` / `8px` / `12px`）。

## Information architecture
- **单一纯净双栏工作区**：`34px` 紧凑单行顶栏（「新建」「打开历史」「存储路径」+ 自动保存状态胶囊）+ 可拖拽双栏主体 + V1 常驻超薄底栏（`24px`，显示当前存储路径与分屏比例），详见 [EXPERIENCE.md#information-architecture](./EXPERIENCE.md#information-architecture)。
- **浮层收敛**：「打开历史」采用居中快速选择浮层（文件名搜索 + 最近修改时间倒序）；路径缺失采用阻断式重设弹窗；E02 预留光标跟随 `/` 快捷语法浮层。

## Component and state patterns
- 共享组件 Token 定义于 [DESIGN.md#components](./DESIGN.md#components)，行为规则与全量异常/空状态（BlankNew、历史为空、搜索无匹配、保存中/失败、启动路径缺失）定义于 [EXPERIENCE.md#component-patterns](./EXPERIENCE.md#component-patterns) 与 [EXPERIENCE.md#state-patterns](./EXPERIENCE.md#state-patterns)。

## Interaction and accessibility
- **无障碍基线**：按用户确认不引入正式 WCAG/ARIA 合规要求，聚焦深色高对比可读性与高频键盘操作（`Cmd/Ctrl+N` 新建、`Cmd/Ctrl+O` 快速打开、`Esc` 关闭浮层）。
- **微文案语气**：克制、直白、零说教中文短语，详见 [EXPERIENCE.md#tone-of-voice](./EXPERIENCE.md#tone-of-voice)。

## Key system flows
- 覆盖 PRD 全部 5 条核心旅程（`UJ-1` 至 `UJ-5`）的跨 Epic 端到端闭环（含失败恢复路径），详见 [EXPERIENCE.md#key-flows](./EXPERIENCE.md#key-flows)。

## Artifacts and handoffs
- **定稿交互原型**：[obsidian-workspace.html](./mockups/obsidian-workspace.html)（含 Obsidian Studio 34px 紧凑顶栏、24px 超薄状态栏、可拖拽双栏、居中快速历史浮层与路径缺失弹窗）。
- **早期探索草稿**：[theme-and-layout-explorer.html](./.working/theme-and-layout-explorer.html)。

## Open questions
- 暂无阻塞系统 UX 契约的未决问题；E01/E02/E03 具体页面微交互细节将按需下放至各 Epic 的 `ux-epic` 设计中展开。
