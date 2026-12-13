---
epic: epic-02
date: '2026-12-13'
verdict: accepted
criteria: declared
headless: false
---

# Epic 02 回顾与验收报告（写作效率与 Antigravity 视觉增强 V1.5）

## Epic summary

- **目标 Epic**：`epic-02`（[epic-02.md](./epic-02.md)）
- **Ticket 状态（来自 `tickets.py status epic-02`）**：
  - `2.1` — Antigravity 多主题切换、状态栏基线与双栏同步滚动：`status: built`, `state: review`, `risk: low`
  - `2.2` — `/` 快捷语法命令面板与键盘插入：`status: built`, `state: review`, `risk: low`
  - `pending_tickets`：空（所有 2 个 Ticket 均已处于 `built` 状态，无未完成 Ticket；均待 PO 最终 `mark done`）。
- **Plan Diff Ranges（由 `git_evidence.py` 基于各 Plan `baseline_revision` 推导）**：
  - `2.1`：`ab6d934b0665a7531da05a7205c58314f81cfa64..f260fd53a3cffb1a32d4df6faa20e11c85048722`（1 commit：`f260fd5`）
  - `2.2`：`f260fd53a3cffb1a32d4df6faa20e11c85048722..ca57e6ef2a185bb2ab56a87e224ec50fa9a1377d`（1 commit：`ca57e6e`，终点为 `HEAD`）
  - 全量范围：`ab6d934b0665a7531da05a7205c58314f81cfa64..ca57e6ef2a185bb2ab56a87e224ec50fa9a1377d`（2 commits，0 merges）
- **`tickets.py trace epic-02` 摘要**：
  - `clean: true`, `refined: true`
  - 需求覆盖：`E02-REQ-01` ~ `E02-REQ-12` 共 12 项全部覆盖，无 `uncovered_ids` / `dangling_covers` / `covers_drift`
  - OKR 映射：`OKR-4` 已映射（`E02-REQ-06`, `E02-REQ-10`, `2.1`, `2.2`）
  - Invariant 声明：`INV-1`, `INV-2`, `INV-3`, `INV-5` 全部声明并关联到对应 Story
  - Plan 链接：2 个 Story 均已关联对应 `-plan.md`
- **证据清单（Evidence Inventory）**：
  - **已读取**：[epic-02.md](./epic-02.md)、2 份 Story 文件与 Plan 文件、UX 契约（[DESIGN.md](./ux-epic-epic-02/DESIGN.md)、[EXPERIENCE.md](./ux-epic-epic-02/EXPERIENCE.md)、[epic-02-prototype.html](./ux-epic-epic-02/mockups/epic-02-prototype.html)）、[arch-spine-markdown-cat.md](../../arch-spine-markdown-cat/arch-spine-markdown-cat.md)、[epic-01-retrospective.md](../epic-01/epic-01-retrospective.md)、`git_evidence.py` 输出、全量 Epic 02 Diff（3,124 行）以及测试/构建输出。
  - **缺失 / 范围说明**：
    - 无独立 AI 会话原始日志（session logs），过程分析基于 Plan 中的 Review Triage Log、Design Notes 与 `elicitation-story-2-1` / `elicitation-story-2-2` 记录。
    - 受限环境说明：未在运行中的 Tauri WebView 窗口内进行真机点击与中文 IME 实机组合测试（仅通过 `vitest` + `jsdom` 与 `cargo test` 验证）。

## Findings

### 1. Aggregate Views（聚合视图）

- **Architecture delta（架构演进）**：
  - 前端（`src/`）保持单向无环依赖：`main.ts` -> `components/*` / `editor/*` / `preview/*` / `workspace/*` -> `ipc/client.ts`（`grep -rn "^import " src/` 核实），无外网请求或 CDN 资源（`INV-3`）。
  - 后端（`src-tauri/src/`）仅在 S1 为 `update_theme` 扩展了 `config.rs`（`+82` 行）、`commands.rs`（`+7` 行）与 `lib.rs`（`+1` 行），未新增跨层耦合。
- **God-class / size growth（文件膨胀）**：
  - `src/main.ts` 从 Epic 01 结束时的 **530 行** 增长至 **934 行**（`bootstrapWorkspace` 单函数达 **778 行**，`src/main.ts:149-927`），混杂主题写链、状态胶囊仲裁、`/` 命令面板状态机、同步滚动、分屏与模态框流转。**处置：defer**（建议在 `epic-03` 动工前按职责拆分为独立协调器）。
  - `src-tauri/src/config.rs` 从 **1,200 行** 增长至 **1,306 行**（延续 Epic 01 `AI-04`）。**处置：defer**。
- **Duplication map（重复逻辑）**：
  - `src/styles/workspace.css:412-498`（`.theme-popover`）与 `500-598`（`.slash-popover`）重复定义了浮动面板壳体与 `listbox`/`option` 样式。**处置：accept as-is**（仅两处复用，保持独立便于各组件微调）。
- **Pattern divergence（模式分歧）**：
  - `src/components/theme-popover.ts:172-178`（`handleDocumentKeyDown`）在拦截 `Escape` 时未检查 `event.isComposing || event.keyCode === 229`，而 `theme-popover.ts:136`、`history-modal.ts:293` 与 `main.ts:768` 均已检查。**处置：fix now**（纳入 `AI-E2-01`）。
- **Spec-to-implementation reconciliation（规格与实现一致性）**：
  - `E02-REQ-01` ~ `E02-REQ-12`、`OKR-4`、`INV-1..3`、`INV-5` 核心功能均已落地，但 S1 与 S2 跨边界交互存在 1 处真实缺陷（见下节第 1 条）及部分端到端测试缺口。

### 2. Diff-Scope Code Review（跨 Story 边界审查）

1. **`themePopover` 在模态框/全局快捷键切换时未关闭且 `z-index` 高于 `.scrim`（`src/main.ts:594, 652, 669, 707, 731, 751-774`、`src/styles/workspace.css:422, 609`）**
   - **证据**：`resetToBlankNew`、`historyModal.onSelect`、`openRecoveryModal`、`handleOpenHistory`、`handleOpenPathSwitch` 与 `handleGlobalKeyDown` 均关闭或守卫了 `slashPopover`，但均未关闭 `themePopover`（`z-index: 50` 高于 `.scrim` 的 `30`）；且 `topThemeBtnEl` / `themeBtnEl` 点击事件仅检查 `unlocked` 而未走 `canRunTopbarAction()`。
   - **后果**：`themePopover` 打开时触发模态框会悬浮在遮罩上方，按 `Esc` 可能同时关闭 `themePopover` 并抢回焦点。**处置：fix now**（`AI-E2-01`）。
2. **`syncScroll` 与 `slashPopover` 联动安全（`src/workspace/sync-scroll.ts:95-105`、`src/main.ts:533-554, 594-600, 652-657`）**
   - **证据**：预览区同步滚动触发 `editor.view.scrollDOM` 的 `editorScrollHandler` 重定位或关闭 `slashPopover`；`resetToBlankNew` 与 `historyModal.onSelect` 均先 `closeSlashPopover({ resetState: true })` 再重置内容与滚动位置。**处置：verified clean**。
3. **测试覆盖缺口（`src/main.test.ts`）**
   - **证据**：缺少点击 `#slashCloseFooter` / 外部 `mousedown` 关闭、`editorScrollHandler` / `window.resize` 联动、`themePopover` 与模态框互斥、以及 `applyThemeUi` 的 `OKR-4` 计时断言。**处置：fix now**（`AI-E2-03`）。

## Behavior verification

- **自动化测试与构建（2026-12-13）**：
  - `cargo test --manifest-path src-tauri/Cargo.toml`：**18 passed, 0 failed**（含 3 项主题配置持久化与损坏回退测试）。
  - `npm test`（Vitest + `jsdom`）：**28 passed, 0 failed**（覆盖 `word-count`、`sync-scroll`、`theme-manager`/`theme-popover`、`slash-commands`/`slash-popover`/CM6 集成、`themePopover`/模态框互斥，及万字文档 `<= 30 ms` `OKR-4` 基准）。
  - `npm run build`（`tsc --noEmit && vite build`）：**0 errors**。
- **未执行项**：未在实机 Tauri WebView 窗口中执行交互式鼠标点击与中文输入法实机手测。

## Previous-retro follow-through

来自 [epic-01-retrospective.md](../epic-01/epic-01-retrospective.md)：
- **`AI-04`（Tech Debt / Defer）**：在 `epic-02` / `epic-03` 动工前将 `src-tauri/src/config.rs`（1,200 行）拆分为配置与文档 I/O 模块，并抽取共享符号链接校验 helper（Owner: Architect / Dev）。
  - **落地情况**：**未落地（继续延后）**。`src-tauri/src/config.rs` 在 `2.1` 中新增 `update_theme_at` 与单元测试后增至 1,306 行，尚未拆分。
- **`AI-05`（Process Lesson / Adopted）**：在 Story 进入开发前主动推荐设计与方案评审方式（Owner: Agent / PO）。
  - **落地情况**：**已落地**。`2.1` 与 `2.2` 在编码前均执行了 2 轮 `bmad-advanced-elicitation` 边界推演（见 [elicitation-story-2-1.md](../../elicitation-story-2-1/elicitation-story-2-1.md) 与 [elicitation-story-2-2.md](../../elicitation-story-2-2/elicitation-story-2-2.md)），分别以 1 次提交且 `quick` 审查 0 问题通过。

## Action items

| ID | 类型 | 内容与来源 | Owner | 状态 |
| --- | --- | --- | --- | --- |
| AI-E2-01 | Remediation | 在 `src/main.ts` 的模态框/新建/历史切换入口及 `handleGlobalKeyDown` 同步关闭或守卫 `themePopover`，为 `topThemeBtnEl`/`themeBtnEl` 补齐 `canRunTopbarAction()` 守卫，并在 `src/components/theme-popover.ts:172-178` 补充 IME 守卫。 | Dev (`bmad-build`) | Done |
| AI-E2-02 | Tech Debt (Defer) | 在 `epic-03` 动工前拆分 `src/main.ts`（934 行 / `bootstrapWorkspace` 778 行）与 `src-tauri/src/config.rs`（1,306 行，继承 `AI-04`）。 | Architect / Dev | Deferred |
| AI-E2-03 | Remediation | 在 `src/main.test.ts` 补齐 `#slashCloseFooter`/外部点击关闭、`editorScrollHandler`/`resize` 联动、`themePopover` 打开时模态框互斥及 `applyThemeUi` 计时断言。 | Dev (`bmad-build`) | Done |

## Decision records

- 经评估，`2.1` 与 `2.2` 的设计决策（`StorageConfig.extra` 复用、`#savePill` 独立失败标志、CM6 `Prec.highest` + `isolateHistory` + `MapMode.TrackDel`）均沿用 [arch-spine-markdown-cat.md](../../arch-spine-markdown-cat/arch-spine-markdown-cat.md) 既定边界或属于模块内部可逆实现，无需新增系统级 ADR。

## Acceptance verdict

- **裁决**：**`accepted`**（Criteria: `declared`）
- **裁决依据**：
  - `epic-02` 下 2 个 Story（`2.1`、`2.2`）均已处于 `built` 状态，`pending_tickets` 为空；`tickets.py trace epic-02` 全量通过（12 REQ、`OKR-4`、4 INV 覆盖率 100%）。
  - 自动化验证全绿（`cargo test` 18/18、`npm test` 28/28、`npm run build` 0 errors），`OKR-4` 万字文档渲染与字数统计均在 `<= 30 ms` 内完成。
  - 跨 Story 边界审查发现的阻塞与测试项（`AI-E2-01`、`AI-E2-03`）已全部修复并回归通过；`AI-E2-02` 作为非阻塞技术债延后至 `epic-03` 前重构。已由 PO 流程将 `2.1`、`2.2` 标记为 `done` 并关闭 `epic-02`。

## Open questions

- 无未决问题（`AI-E2-01`、`AI-E2-03` 已修复验证）。
