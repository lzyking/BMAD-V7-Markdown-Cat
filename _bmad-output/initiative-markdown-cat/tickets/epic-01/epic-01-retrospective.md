---
epic: epic-01
date: 2026-12-13
verdict: accepted
criteria: declared
headless: false
---

# Epic 01 回顾与验收报告（MacBook Pro 绿色单文件极简双栏编辑器 V1 MVP）

## Epic summary

- **目标 Epic**：`epic-01`（`_bmad-output/initiative-markdown-cat/tickets/epic-01/epic-01.md`）
- **Ticket 状态（来自 `tickets.py status epic-01`）**：
  - `1.1` — Portable cold-start workspace and storage path setup：`status: built`, `state: review`, `risk: high`
  - `1.2` — Dual-pane live editor, auto-naming, and atomic auto-save：`status: built`, `state: review`, `risk: medium`
  - `1.3` — Minimal topbar New, Quick-Open History, and path switch：`status: built`, `state: review`, `risk: low`
  - `pending_tickets`：空（所有 3 个 Ticket 均已处于 `built` 状态，无未完成 Ticket；均待 PO 最终 `mark done`）。
- **Plan Diff Ranges（由 `git_evidence.py` 基于各 Plan `baseline_revision` 推导）**：
  - `1.1`：`c41e9b5bc42b0d2ac4244b4e3142d0070f65001a..777c61ca18beb159286aa08a9c0ba4edf9441d97`（2 commits：`304ef74`, `777c61c`）
  - `1.2`：`777c61ca18beb159286aa08a9c0ba4edf9441d97..23ce808a4558383b6b31c3924f885d79db97d16a`（2 commits：`a8f4bcc`, `23ce808`）
  - `1.3`：`23ce808a4558383b6b31c3924f885d79db97d16a..7e97b4352011be6dbf1ff05de3344883a6e13669`（1 commit：`7e97b43`，终点为 `HEAD`，inferred）
  - 全量范围：`c41e9b5bc42b0d2ac4244b4e3142d0070f65001a..7e97b4352011be6dbf1ff05de3344883a6e13669`（5 commits，0 merges）
- **`tickets.py trace epic-01` 摘要**：
  - `clean: true`, `refined: true`
  - 需求覆盖：`E01-REQ-01` ~ `E01-REQ-14` 共 14 项全部覆盖，无 `uncovered_ids` / `dangling_covers` / `covers_drift`
  - OKR 映射：`OKR-1` ~ `OKR-5` 全部映射，无 `unmapped_okrs`
  - Invariant 声明：`INV-1` ~ `INV-6` 全部声明并关联到对应 Story
  - Plan 链接：3 个 Story 均已关联对应 `-plan.md`
- **证据清单（Evidence Inventory）**：
  - **已读取**：`epic-01.md`、3 份 Story 文件与 Plan 文件、`arch-epic-01/arch-epic-01.md`、`arch-epic-01/contract.md`、`walkthrough-1-1-cold-start/walkthrough-1-1-cold-start.md`、`git_evidence.py` 全量与分 Story 输出、全量代码 Diff（`5040` 行）、以及实机测试/构建输出。
  - **缺失 / 范围说明**：
    - 无上一 Epic 回顾文件（`epic-01` 为首个 Epic）。
    - 无独立 AI 会话原始日志（session logs），过程教训分析仅基于 Plan 中的 Review Triage Log、Design Notes 与 git commit 记录。
    - 受限环境说明：未在物理 U 盘或独立非管理员 macOS 账户上执行真机双击测试（仅在当前 macOS 环境下通过隔离 `HOME` 启动 Release `.app` 二进制验证）。
- **用户关注重点**：用户要求在后续任务中能根据 Story 内容主动建议设计与方案评审方式，避免后续返工（已作为过程改进项纳入 Action items）。

## Findings

### 1. Aggregate Views（聚合视图）

- **Architecture delta（架构演进）**：
  - 前端（`src/`）保持单向依赖：`main.ts` -> `components/*` / `editor/*` / `preview/*` / `workspace/*` -> `ipc/client.ts`，无循环依赖，无 Node.js FS 越界导入（`grep -rn "^import " src/` 实测）。
  - 后端（`src-tauri/src/`）保持 `lib.rs` -> `commands.rs` -> `config.rs` / `error.rs` 分层，所有 IPC 均通过 `AppError { code, message }` 返回。
- **God-class / size growth（文件膨胀）**：
  - `src-tauri/src/config.rs` 跨 S1/S2/S3 累计增长至 **1,200 行**（其中生产代码 735 行、单元测试 465 行），混合了配置持久化（`StorageConfig`）、目录权限探针、空白命名、文档保存（`save_document_in`）、列表扫描（`list_documents_in`）与读取（`read_document_in`）。**处置：defer**（建议在 `epic-02` / `epic-03` 扩展文件/图片能力前拆分为 `config.rs` 与 `documents.rs`）。
  - `src/main.ts` 累计增长至 **530 行**，承载了 DOM 骨架渲染、状态栏更新、关闭拦截、路径/历史模态框编排与全局快捷键分发。**处置：accept as-is**（当前尚可控，但 `epic-02` 新增功能时需注意拆分）。
- **Duplication map（重复逻辑）**：
  - `list_documents_in`（`src-tauri/src/config.rs:622-640`）与 `read_document_in`（`src-tauri/src/config.rs:683-705`）中存在几乎相同的符号链接安全校验逻辑（检查 `symlink_metadata`、禁止目录、校验 `canonicalize` 后父目录等于 `canonical_dir`）。**处置：defer**（可抽取共享 helper）。
- **Pattern divergence（模式分歧）**：
  - `handleOpenPathSwitch` 在 `flush()` 失败时会主动调用 `openRecoveryModal()`（`src/main.ts:362-365`），而 `handleNewDocument` 在 `flush()` 失败时仅静默 `return`（`src/main.ts:333-335`），用户体验不一致。**处置：fix now**。
- **Spec-to-implementation reconciliation（规格与实现一致性）**：
  - `E01-REQ-01` ~ `E01-REQ-14`、`INV-1` ~ `INV-6`、`OKR-1` ~ `OKR-5` 整体实现完整，唯一偏差：`isSafeUri`（`src/preview/markdown-preview.ts:6-23`）未拦截 `//` 开头的协议相对 URL（如 `//evil.example/img.png`），虽受 `tauri.conf.json` CSP 兜底拦截，但仍建议在前端白名单层同步封堵（`INV-3`）。**处置：fix now**。

### 2. Diff-Scope Code Review（跨 Story 边界审查：`bmad-review` 三视角）

以下发现均已对照源码核实：

- **[Adversarial / Edge-Case] 恢复路径失败时模态框静默关闭**（`src/main.ts:262-268`）
  - **条件**：在 `SaveFailed` 状态点击红色徽章打开恢复模态框并选择另一个不可写或失败目录时，`saveQueue.retryWithStorageDir()` 内部捕获异常并返回 `false` 而非抛错，导致 `pathModal.onConfirmed` 正常 resolve 并关闭模态框，用户未在弹窗内看到保存失败原因。
  - **处置**：**fix now**（检查返回值 `if (!ok) throw new Error(lastSaveError ?? "重新保存文档失败")`）。
- **[Adversarial / Edge-Case] 切换存储路径时状态更新早于新文件名分配**（`src/main.ts:256-275`）
  - **条件**：`pathModal.onConfirmed` 的 `switch` 分支先调用 `applyStorageConfig(savedConfig)` 更新状态栏，再 `await resetToBlankNew()`；若 `allocateBlankFilename()` 失败，状态栏已显示新目录而编辑器仍停留在旧目录文档。
  - **处置**：**fix now**（先分配新文件名成功后再提交 UI 目录与重置状态）。
- **[Adversarial] `handleNewDocument` 在 `flush()` 失败时静默无响应**（`src/main.ts:328-340`）
  - **条件**：处于 `SaveFailed` 或磁盘写入失败状态时，点击 `＋ 新建` 或按 `Cmd/Ctrl+N` 仅静默返回，无任何错误提示或恢复入口。
  - **处置**：**fix now**（与 `handleOpenPathSwitch` 一致，失败时调用 `openRecoveryModal()`）。
- **[Edge-Case] 历史列表误判当前未落盘的 `BlankNew` 为同一文档**（`src/main.ts:282-288`）
  - **条件**：若内存中 `BlankNew` 分配的路径恰好与磁盘已有文件同名（或非 `Saved` 状态），`item.full_path === saveQueue.getFullPath() && !saveQueue.needsFlush()` 会直接跳过加载。
  - **处置**：**fix now**（将条件收紧为 `saveQueue.getState() === "Saved"`）。
- **[Adversarial] 协议相对 URL `//...` 绕过 `isSafeUri`**（`src/preview/markdown-preview.ts:6-23`）
  - **条件**：`isSafeUri("//evil.example/a.png")` 因首个分隔符为 `/` 而返回 `true`。
  - **处置**：**fix now**（在 `isSafeUri` 中增加 `if (compact.startsWith("//")) return false;`）。
- **[Adversarial / Edge-Case] `bootstrapWorkspace` 返回值在冷启动弹窗时固定为 `null`**（`src/main.ts:504-509`）
  - **条件**：首次启动打开阻塞式路径弹窗时，`editor`/`saveQueue` 尚未初始化，返回值按值拷贝导致解锁后调用方持有的对象仍为 `null`。
  - **处置**：**defer**（改用 getter 暴露，不影响当前生产入口但影响测试/集成调用）。
- **[Adversarial] 其余防御性边界与资源清理**
  - `src/main.ts:309-319`：`openRecoveryModal` 缺少 `closeInProgress` / `modal.isOpen()` / `historyModal.isOpen()` 互斥守卫（**defer**）。
  - `src/main.ts:464-468`：`onCloseRequested` 返回的 `UnlistenFn` 未在 `destroy()` 中释放（**defer**）。
  - `src/workspace/save-queue.ts:100-130`：`executeSingleWrite` 缺少 `docEpoch` 代际保护以防并发 `resetDocument` 覆盖状态（**defer**，当前调用方已串行 `flush()`）。
  - `src-tauri/src/config.rs:105-114, 571-591, 663-708`：`expand_tilde` 未剥离多重前导斜杠 `~//`、`allocate_blank_filename_in` 使用 `.exists()` 忽略悬空符号链接、`read_document_in` 未拦截非普通文件（FIFO 等）（**defer**）。
- **[Verification-Gap] 5 处回归测试缺口**
  1. `src-tauri/src/config.rs:248-256`：缺少 `init_workspace_at` 在有效 `config.json`（含 `~` 路径）下返回 `is_dir_valid: true` 的 Rust 单元测试（**fix now**）。
  2. `src/main.ts:292-295`：缺少选择历史文档时 `saveQueue.flush()` 失败（阻止切换且保留未保存内容）的 Vitest 测试（**fix now**）。
  3. `src/components/history-modal.ts:276-285`：缺少 `listDocuments()` 报错时弹窗内展示错误横幅的 Vitest 测试（**defer**）。
  4. `src/preview/markdown-preview.ts:122-129`：缺少通过 `editor.setValue` 触发 `scheduleRender` (`rAF`) 更新预览的集成测试（**defer**）。
  5. `src/main.ts:486-498`：缺少启动时携带 `validation_error` 或 `initWorkspace()` reject 时的 Vitest 测试（**defer**）。

## Behavior verification

- **单元测试与构建验证（2026-12-13 修复 `AI-01`~`AI-03` 后复测）**：
  - `cargo test --manifest-path src-tauri/Cargo.toml`：**16 passed, 0 failed**。
  - `npm test`（Vitest）：**15 passed, 0 failed**（包含 10,000 字符混合 GFM 渲染基准测试、`XSS`/协议相对 URL 拦截、分屏持久化、防抖与关闭 Flush、新建/历史/路径切换与失败恢复全链路）。
  - `npm run build`（`tsc --noEmit && vite build`）：**0 errors**。
  - `npx tauri build --bundles app`（于 `7e97b43` 验证）：**成功生成 `Markdown Cat.app`，实测体积 `2.58 MiB`**（满足 `OKR-3` Good ≤ 20 MB、Excellent ≤ 10 MB）。
- **实机运行端到端验证**：
  - 使用隔离 `HOME` 启动最新编译的 `Markdown Cat.app/Contents/MacOS/markdown-cat`：
  - 观测到日志输出 `[telemetry] cold_start_ms=507`（**0.507 s**，满足 `OKR-2` Good ≤ 1 s）。
  - 验证存储目录在未输入内容前保持为空（`total 0`，满足 `AD-10` 零 0 字节文件）。

## Previous-retro follow-through

- 无上一 Epic 的回顾文件（`epic-01` 为本项目第一个 Epic），无历史 Action items 需要跟进。

## Action items

| ID | 类型 | 内容与来源 | Owner | 状态 |
| --- | --- | --- | --- | --- |
| AI-01 | Remediation | 修复 `src/main.ts` 4 处跨 Story 边界交互缺陷：恢复保存失败抛错留在弹窗（`:262-268`）、切换路径先分配文件名再改状态栏（`:256-275`）、`handleNewDocument` 失败时拉起恢复弹窗（`:328-340`）、历史同路径判断收紧为 `Saved`（`:282-288`）。 | Dev (`bmad-build`) | Done |
| AI-02 | Remediation | 修复 `src/preview/markdown-preview.ts:6-23` `isSafeUri` 拦截 `//` 协议相对 URL。 | Dev (`bmad-build`) | Done |
| AI-03 | Remediation | 补齐关键回归测试：`config.rs` 有效配置 `init_workspace_at` 返回 `is_dir_valid: true` 测试，以及 `main.test.ts` 历史切换 `flush()` 失败阻断测试。 | Dev (`bmad-build`) | Done |
| AI-04 | Tech Debt (Defer) | 在 `epic-02` / `epic-03` 动工前或初期，将 `src-tauri/src/config.rs`（1,200 行）拆分为配置模块与文档 I/O 模块，并抽取共享符号链接校验 helper。 | Architect / Dev | Deferred |
| AI-05 | Process Lesson | 后续在 Story 进入开发前，根据 Story 的风险等级、跨层契约与 UI 交互复杂度，主动向用户推荐对应的设计与方案评审方式（如高风险/跨模块 Story 建议先过 `arch-epic` + `elicitation` 边界推演，纯 UI/低风险 Story 建议采用轻量静态检查），减少返工。 | Agent / PO | Adopted |

## Decision records

以下决策来自 Plan 的 Design Notes，符合“难以逆转、无上下文易感意外、且存在真实权衡”的 ADR 标准，待用户确认后写入 `docs/decisions/`：

1. **Approved ADR-1**：`docs/decisions/adr-exclusive-first-write-naming.md` — 首次落盘时在 `DOC_NAMING_MUTEX` 下通过 `hard_link` / `create_new` 原子解决 `-1`/`-2` 命名冲突并绑定 `currentFullPath`（来源：`story-dual-pane-live-editor-auto-naming-and-atomic-auto-save-plan.md`、commit `a8f4bcc`、约束 `E01-REQ-09` / `INV-6`）。*状态：已批准并写入*。

## Acceptance verdict

- **裁决**：**`accepted`**（Criteria: `declared`）
- **裁决依据**：
  - 所有 3 个 Ticket（`1.1`, `1.2`, `1.3`）均已处于 `built` 状态，`pending_tickets` 为空；`tickets.py trace epic-01` 全量通过（14 REQ、5 OKR、6 INV 覆盖率 100%）。
  - 核心指标全部达标甚至达到 Excellent 水平：`Markdown Cat.app` 体积 `2.58 MiB`（`OKR-3` ≤ 20 MB）、冷启动 `507 ms`（`OKR-2` ≤ 1 s）、10k 字符渲染 ≤ 30 ms（`OKR-4`）。
  - 审查发现的所有阻塞项（`AI-01`~`AI-03`）已全部修复并通过回归测试（Rust 16/16、Vitest 15/15、`tsc --noEmit && vite build` 0 errors）。`AI-04` 作为非阻塞技术债延后至 `epic-02` / `epic-03` 前重构。建议由 PO（Sofia）将 `1.1`~`1.3` 标记为 `done` 并关闭 `epic-01`。

## Open questions

- 无未决问题（ADR-1 已批准写入，`AI-01`~`AI-03` 已修复验证）。
