# Advanced Elicitation Report — Story 2-1 (`story-antigravity-theme-switcher-statusbar-and-sync-scroll.md`)

**Target:** `_bmad-output/initiative-markdown-cat/tickets/epic-02/tickets/story-antigravity-theme-switcher-statusbar-and-sync-scroll.md`

---

## Round 1

**Methods & Push Files:**
- Push 1 (`wrong`): `round-1-push-1-edge-case-sweep.md`
- Push 2 (`missing`): `round-1-push-2-assumption-audit.md`
- Push 3 (`future`, wildcard): `round-1-push-3-inversion-analysis.md`

### Proposed Revision

1. **定义中英文混排字数/字符数统计口径与空文档基线**（位置：`Requirements / E02-REQ-06` 及 `Verification / E02-REQ-06`）
   - **Driven by:** Push 1, Push 2, Push 3
   - **Before (`Requirements / E02-REQ-06`):**
     `- **E02-REQ-06 (OKR-4) — Live CJK and word counter:** WHEN document content changes, Statusbar shall update `{words} 字 · {chars} 字符` within the 30 ms render budget.`
   - **After (`Requirements / E02-REQ-06`):**
     `- **E02-REQ-06 (OKR-4) — Live CJK and word counter:** WHEN document content changes (including typing, `New`, or loading history), the 24 px Statusbar shall update `{words} 字 · {chars} 字符` within the 30 ms render budget (`words` = CJK characters counted individually + contiguous ASCII alphanumeric tokens; `chars` = total character length including spaces and punctuation; empty document displays `0 字 · 0 字符`).`
   - **Before (`Verification / E02-REQ-06`):**
     `| E02-REQ-06 | Type CJK + English words in a 10,000-char document | Statusbar shows accurate `{words} 字 · {chars} 字符` within `<= 30 ms` (`OKR-4`) | Unit test + performance test |`
   - **After (`Verification / E02-REQ-06`):**
     `| E02-REQ-06 | Empty doc (`""`), pure whitespace/punctuation, mixed CJK + English (`"你好 world 123!"`), and 10,000-char document | Empty shows `0 字 · 0 字符`; mixed text matches CJK-char + ASCII-word rule; 10,000-char update finishes within `<= 30 ms` (`OKR-4`) | Unit test + performance test |`

2. **明确同步滚动开关为会话级状态、精确文案与重开行为**（位置：`Requirements / E02-REQ-07`）
   - **Driven by:** Push 1, Push 2
   - **Before:**
     `- **E02-REQ-07 — Default sync scroll and toggle:** Workspace UI shall enable dual-pane sync scroll at startup and toggle it via the persistent statusbar `同步滚动` button.`
   - **After:**
     `- **E02-REQ-07 — Default sync scroll and toggle:** Workspace UI shall enable dual-pane sync scroll at startup (`同步滚动: 开`) and toggle between `同步滚动: 开` and `同步滚动: 关` via the statusbar button without wrapping; this toggle is session-only (not persisted to `config.json`), and re-enabling preserves current scroll positions until the next scroll event.`

3. **补全双侧可滚动检查、比例钳制与异步释放 `isSyncing` 锁**（位置：`Requirements / E02-REQ-08` 及 `Verification / E02-REQ-08`）
   - **Driven by:** Push 1, Push 2, Push 3
   - **Before (`Requirements / E02-REQ-08`):**
     `- **E02-REQ-08 — Loop-free bidirectional scroll sync:** WHEN either pane scrolls with sync enabled and the source pane is scrollable, Workspace UI shall sync the opposite pane using an `isSyncing` guard.`
   - **After (`Requirements / E02-REQ-08`):**
     `- **E02-REQ-08 — Loop-free bidirectional scroll sync:** WHEN either pane scrolls with sync enabled and both source and target panes are scrollable (`scrollHeight > clientHeight`), Workspace UI shall sync the opposite pane proportionally (`ratio = clamp(src.scrollTop / (src.scrollHeight - src.clientHeight), 0, 1)`) using an `isSyncing` guard released asynchronously on the next animation frame (`requestAnimationFrame`) to prevent WebView scroll feedback loops.`
   - **Before (`Verification / E02-REQ-08`):**
     `| E02-REQ-08 | Scroll source or preview pane with sync on; test non-scrollable pane (`scrollHeight <= clientHeight`) | Opposite pane scrolls proportionally without feedback loop; non-scrollable pane skips sync | Unit / DOM test |`
   - **After (`Verification / E02-REQ-08`):**
     `| E02-REQ-08 | Scroll editor or preview with sync on; overscroll/negative `scrollTop`; source or target `scrollHeight <= clientHeight`; rapid alternating scrolls | Opposite pane scrolls proportionally within `[0, max]`; non-scrollable source or target skips sync; `rAF`-released guard prevents feedback loops | Unit / DOM test |`

4. **锁定 `dataset.theme` 规范枚举值并要求 CodeMirror 6 消费全部 `--mc-*` 变量**（位置：`Requirements / E02-REQ-09` 及 `Verification / E02-REQ-09`）
   - **Driven by:** Push 1, Push 2, Push 3
   - **Before (`Requirements / E02-REQ-09`):**
     `- **E02-REQ-09 — Three static Antigravity themes:** Workspace UI shall provide `Obsidian Studio`, `Midnight Graphite`, and `Paper Studio` palettes via `--mc-*` CSS variables on `document.documentElement.dataset.theme`.`
   - **After (`Requirements / E02-REQ-09`):**
     `- **E02-REQ-09 — Three static Antigravity themes:** Workspace UI shall provide `Obsidian Studio` (`obsidian`), `Midnight Graphite` (`graphite`), and `Paper Studio` (`paper`) palettes via `--mc-*` CSS variables (including `--mc-syntax-*` consumed by CodeMirror 6 without remounting the editor) on `document.documentElement.dataset.theme`.`
   - **Before (`Verification / E02-REQ-09`):**
     `| E02-REQ-09 | Switch `dataset.theme` across all 3 presets | All `--mc-*` tokens in `DESIGN.md` apply to editor, preview, topbar, and statusbar | CSS / DOM test |`
   - **After (`Verification / E02-REQ-09`):**
     `| E02-REQ-09 | Switch `dataset.theme` across `obsidian`, `graphite`, `paper` | All `--mc-*` tokens in `DESIGN.md` (including `--mc-syntax-*`) apply synchronously to editor, preview, topbar, and statusbar without editor remount | CSS / DOM test |`

5. **补全单实例主题浮层（Popover）的双向锚定、键盘导航与关闭契约**（位置：`Requirements / E02-REQ-10` 及 `Verification / E02-REQ-10`）
   - **Driven by:** Push 1, Push 2, Push 3
   - **Before (`Requirements / E02-REQ-10`):**
     `- **E02-REQ-10 (OKR-4) — Dual-entry flicker-free theme switch:** WHEN the writer selects a theme from the topbar `主题` or statusbar picker, Workspace UI shall apply it synchronously without reload.`
   - **After (`Requirements / E02-REQ-10`):**
     `- **E02-REQ-10 (OKR-4) — Dual-entry flicker-free theme switch:** WHEN the writer opens the topbar `主题` or statusbar picker, Workspace UI shall display a single-instance `theme-popover` (anchored downward from topbar / upward from statusbar, supporting `↑`/`↓`/`Enter`/`Esc` and outside-click close), apply the selected theme synchronously without reload, keep both triggers synchronized, and close without redundant writes if the active theme is re-selected.`
   - **Before (`Verification / E02-REQ-10`):**
     `| E02-REQ-10 | Select `Paper Studio` from topbar `主题` or statusbar picker | Both topbar/statusbar indicators update synchronously without page reload | DOM / integration test |`
   - **After (`Verification / E02-REQ-10`):**
     `| E02-REQ-10 | Open from topbar `主题` and statusbar picker; navigate with `↑`/`↓`/`Enter`/`Esc` or click outside; select `Paper Studio` (`paper`) | Single-instance popover anchors downward/upward respectively, closes on select/`Esc`/outside click, and updates both indicators synchronously without reload | DOM / integration test |`

6. **明确 `StorageConfig.extra` 持久化通道与畸形/非字符串配置回退**（位置：`Requirements / E02-REQ-11` 及 `Verification / E02-REQ-11`）
   - **Driven by:** Push 1, Push 2, Push 3
   - **Before (`Requirements / E02-REQ-11`):**
     `- **E02-REQ-11 — Theme config persistence and fallback:** Host Core shall persist `theme` in `~/.markdown-cat/config.json` and fall back to `Obsidian Studio` if missing or unknown.`
   - **After (`Requirements / E02-REQ-11`):**
     `- **E02-REQ-11 — Theme config persistence and fallback:** Host Core shall persist `theme` (`obsidian` | `graphite` | `paper`) in `~/.markdown-cat/config.json` via `StorageConfig.extra` (preserving `version`, `storage_dir`, `split_ratio`), and fall back non-blockingly to `Obsidian Studio` (`obsidian`) if the file is missing, malformed JSON, or `theme` is missing, non-string, empty, or unknown.`
   - **Before (`Verification / E02-REQ-11`):**
     `| E02-REQ-11 | Persist `theme` via config save; reload with missing or unknown `theme` | Valid `theme` restores; missing/unknown falls back to `Obsidian Studio` (`obsidian`) | Rust + frontend test |`
   - **After (`Verification / E02-REQ-11`):**
     `| E02-REQ-11 | Persist `theme` via `StorageConfig.extra`; reload with legacy config, malformed JSON, non-string (`123`/`null`), or unknown `theme` | Valid `theme` restores and preserves `StorageConfig` fields; invalid/missing/corrupt cases fall back to `obsidian` without blocking startup | Rust + frontend test |`

7. **界定写盘失败徽章与 `saveQueue` 解耦及后续恢复清除条件**（位置：`Requirements / E02-REQ-12` 及 `Verification / E02-REQ-12`）
   - **Driven by:** Push 1, Push 2, Push 3
   - **Before (`Requirements / E02-REQ-12`):**
     `- **E02-REQ-12 — Theme write-failure resilience:** IF saving `theme` to `~/.markdown-cat/config.json` fails, THEN Workspace UI shall keep the active session theme and show the save-failed badge.`
   - **After (`Requirements / E02-REQ-12`):**
     `- **E02-REQ-12 — Theme write-failure resilience:** IF saving `theme` to `~/.markdown-cat/config.json` fails, THEN Workspace UI shall keep the active session theme, leave existing `StorageConfig` fields and `.md` `saveQueue` untouched, display the topbar save-failed badge, and clear it on a subsequent successful `theme` save.`
   - **Before (`Verification / E02-REQ-12`):**
     `| E02-REQ-12 | Simulate read-only/unwritable `~/.markdown-cat/config.json` during theme switch | Active UI keeps chosen theme and displays topbar save-failed badge | Negative test |`
   - **After (`Verification / E02-REQ-12`):**
     `| E02-REQ-12 | Simulate read-only/unwritable `~/.markdown-cat/config.json` during theme switch, then restore writability and switch again | Active UI keeps chosen theme, preserves `StorageConfig` & `saveQueue`, displays topbar save-failed badge, and clears it on subsequent successful save | Negative test |`

8. **显式声明 Story 2（`/` 快捷语法面板）不在本 Story 范围**（位置：`Invariants & Boundaries`）
   - **Driven by:** Push 3
   - **Before:**
     `- Must not change: Existing `StorageConfig` fields (`version`, `storage_dir`, `split_ratio`), debounced `.md` auto-save queue, and topbar New / Open History / Storage Path flows.`
   - **After:**
     `- Must not change: Existing `StorageConfig` fields (`version`, `storage_dir`, `split_ratio`), debounced `.md` auto-save queue, and topbar New / Open History / Storage Path flows.
- Out of scope: `/` slash syntax command palette (`E02-REQ-01..05` / `slash-popover`), covered by Story 2.`

### Set-Aside Findings

- **超大文档（100,000+ 字符）或 IME `compositionupdate` 防抖采样**（Push 1）：`OKR-4` 明确将实时字数统计的性能基准限定在 10,000 字符以内 `<= 30 ms`，纯 O(n) 计数在此规模下通常远低于 5 ms，暂不引入防抖/IME 采样状态机以免增加复杂度；若后续实测超长文档卡顿可再按需优化。

### Resolution Status (Round 1)

- Change 1 (`E02-REQ-06` & Verification): **applied**
- Change 2 (`E02-REQ-07`): **applied**
- Change 3 (`E02-REQ-08` & Verification): **applied**
- Change 4 (`E02-REQ-09` & Verification): **applied**
- Change 5 (`E02-REQ-10` & Verification): **applied**
- Change 6 (`E02-REQ-11` & Verification): **applied**
- Change 7 (`E02-REQ-12` & Verification): **applied**
- Change 8 (`Invariants & Boundaries`): **applied**

---

## Round 2

**Methods & Push Files:**
- Push 1 (`simplify`): `round-2-push-1-subtraction.md`
- Push 2 (`other-side`): `round-2-push-2-red-team.md`
- Push 3 (`premise`, wildcard): `round-2-push-3-constraint-injection.md`

### Proposed Revision

1. **精简 `Description` 与 `E02-REQ-06` 并明确 CJK 标点/ASCII 分词及字符计数口径**（位置：`Description`、`Requirements / E02-REQ-06`、`Verification / E02-REQ-06`）
   - **Driven by:** Push 1, Push 2, Push 3
   - **Before (`Description`):**
     `Writers see live `{words} 字 · {chars} 字符` counts, toggle dual-pane sync scroll in the 24 px statusbar, and switch between three Antigravity `--mc-*` themes from topbar or statusbar without reload or flicker.`
   - **After (`Description`):**
     `Writers see live `{words} 字 · {chars} 字符` counts, toggle dual-pane sync scroll in the statusbar, and switch between three Antigravity themes from topbar or statusbar without reload or flicker.`
   - **Before (`Requirements / E02-REQ-06`):**
     `- **E02-REQ-06 (OKR-4) — Live CJK and word counter:** WHEN document content changes (including typing, `New`, or loading history), the 24 px Statusbar shall update `{words} 字 · {chars} 字符` within the 30 ms render budget (`words` = CJK characters counted individually + contiguous ASCII alphanumeric tokens; `chars` = total character length including spaces and punctuation; empty document displays `0 字 · 0 字符`).`
   - **After (`Requirements / E02-REQ-06`):**
     `- **E02-REQ-06 (OKR-4) — Live CJK and word counter:** WHEN document content changes, Statusbar shall update `{words} 字 · {chars} 字符` within the 30 ms render budget (`words` = CJK ideographs/kana/hangul excluding punctuation + contiguous `[A-Za-z0-9]+` tokens; `chars` = `text.length` including spaces and punctuation).`
   - **Before (`Verification / E02-REQ-06`):**
     `| E02-REQ-06 | Empty doc (`""`), pure whitespace/punctuation, mixed CJK + English (`"你好 world 123!"`), and 10,000-char document | Empty shows `0 字 · 0 字符`; mixed text matches CJK-char + ASCII-word rule; 10,000-char update finishes within `<= 30 ms` (`OKR-4`) | Unit test + performance test |`
   - **After (`Verification / E02-REQ-06`):**
     `| E02-REQ-06 | Empty doc (`""`), whitespace/CJK punctuation (`"  ，。"`), mixed text (`"你好 snake_case 123!"`), and 10,000-char document | Empty shows `0 字 · 0 字符`; whitespace/punctuation shows `0 字 · N 字符`; mixed text counts `5 字`; 10,000-char update finishes in `<= 30 ms` (`OKR-4`) | Unit test + performance test |`

2. **精简 `E02-REQ-07` 重复表述并补齐 24 px 状态栏窄窗口不收缩约束**（位置：`Requirements / E02-REQ-07`）
   - **Driven by:** Push 1, Push 2
   - **Before:**
     `- **E02-REQ-07 — Default sync scroll and toggle:** Workspace UI shall enable dual-pane sync scroll at startup (`同步滚动: 开`) and toggle between `同步滚动: 开` and `同步滚动: 关` via the statusbar button without wrapping; this toggle is session-only (not persisted to `config.json`), and re-enabling preserves current scroll positions until the next scroll event.`
   - **After:**
     `- **E02-REQ-07 — Default sync scroll and toggle:** Workspace UI shall enable dual-pane sync scroll at startup (`同步滚动: 开`) and toggle between `同步滚动: 开` and `同步滚动: 关` via the session-only 24 px statusbar button (non-wrapping, non-shrinking controls).`

3. **去实现绑定并加固 `E02-REQ-08`：瞬时同步、`< 1px` 跳过、防跨帧回环与文档切换重置**（位置：`Requirements / E02-REQ-08`、`Verification / E02-REQ-08`）
   - **Driven by:** Push 1, Push 2, Push 3
   - **Before (`Requirements / E02-REQ-08`):**
     `- **E02-REQ-08 — Loop-free bidirectional scroll sync:** WHEN either pane scrolls with sync enabled and both source and target panes are scrollable (`scrollHeight > clientHeight`), Workspace UI shall sync the opposite pane proportionally (`ratio = clamp(src.scrollTop / (src.scrollHeight - src.clientHeight), 0, 1)`) using an `isSyncing` guard released asynchronously on the next animation frame (`requestAnimationFrame`) to prevent WebView scroll feedback loops.`
   - **After (`Requirements / E02-REQ-08`):**
     `- **E02-REQ-08 — Loop-free bidirectional scroll sync:** WHEN either pane scrolls with sync enabled and both panes are scrollable, Workspace UI shall immediately (without smooth-scroll animation) sync the opposite pane proportionally within `[0, 1]`, skip no-op updates (`< 1 px`), guard against asynchronous/cross-frame scroll feedback loops, and reset scroll positions on `New` or history load.`
   - **Before (`Verification / E02-REQ-08`):**
     `| E02-REQ-08 | Scroll editor or preview with sync on; overscroll/negative `scrollTop`; source or target `scrollHeight <= clientHeight`; rapid alternating scrolls | Opposite pane scrolls proportionally within `[0, max]`; non-scrollable source or target skips sync; `rAF`-released guard prevents feedback loops | Unit / DOM test |`
   - **After (`Verification / E02-REQ-08`):**
     `| E02-REQ-08 | Scroll either pane; overscroll/negative offset; non-scrollable source or target; `< 1 px` delta; delayed passive `scroll` event | Opposite pane syncs within `[0, max]`; non-scrollable or `< 1 px` skips; passive/cross-frame `scroll` does not bounce back while subsequent user scroll syncs normally | Unit / DOM test |`

4. **精简 `E02-REQ-09` 并确保 CodeMirror 6 表面/光标/选区全量消费 `--mc-*`（无硬编码色值）**（位置：`Requirements / E02-REQ-09`）
   - **Driven by:** Push 1, Push 2
   - **Before:**
     `- **E02-REQ-09 — Three static Antigravity themes:** Workspace UI shall provide `Obsidian Studio` (`obsidian`), `Midnight Graphite` (`graphite`), and `Paper Studio` (`paper`) palettes via `--mc-*` CSS variables (including `--mc-syntax-*` consumed by CodeMirror 6 without remounting the editor) on `document.documentElement.dataset.theme`.`
   - **After:**
     `- **E02-REQ-09 — Three static Antigravity themes:** Workspace UI shall provide `Obsidian Studio` (`obsidian`), `Midnight Graphite` (`graphite`), and `Paper Studio` (`paper`) palettes via `--mc-*` CSS variables on `document.documentElement.dataset.theme`, with all editor surfaces, caret, selection, and syntax styles bound to `--mc-*` tokens (zero hardcoded colors).`

5. **补全 `E02-REQ-10` 触发器文案、同/异触发器点击与键盘焦点规则**（位置：`Requirements / E02-REQ-10`、`Verification / E02-REQ-10`）
   - **Driven by:** Push 1, Push 2, Push 3
   - **Before (`Requirements / E02-REQ-10`):**
     `- **E02-REQ-10 (OKR-4) — Dual-entry flicker-free theme switch:** WHEN the writer opens the topbar `主题` or statusbar picker, Workspace UI shall display a single-instance `theme-popover` (anchored downward from topbar / upward from statusbar, supporting `↑`/`↓`/`Enter`/`Esc` and outside-click close), apply the selected theme synchronously without reload, keep both triggers synchronized, and close without redundant writes if the active theme is re-selected.`
   - **After (`Requirements / E02-REQ-10`):**
     `- **E02-REQ-10 (OKR-4) — Dual-entry flicker-free theme switch:** WHEN the writer activates topbar `主题` or the statusbar theme picker (displaying the active theme name), Workspace UI shall toggle or re-anchor a single-instance `theme-popover` (initial highlight on active theme, wraparound `↑`/`↓`, `Enter`/`Esc`/outside-click close excluding triggers, focus restore), apply the selected theme synchronously without reload, and close without redundant writes if already active.`
   - **Before (`Verification / E02-REQ-10`):**
     `| E02-REQ-10 | Open from topbar `主题` and statusbar picker; navigate with `↑`/`↓`/`Enter`/`Esc` or click outside; select `Paper Studio` (`paper`) | Single-instance popover anchors downward/upward respectively, closes on select/`Esc`/outside click, and updates both indicators synchronously without reload | DOM / integration test |`
   - **After (`Verification / E02-REQ-10`):**
     `| E02-REQ-10 | Toggle same trigger, switch between topbar `主题` and statusbar picker, navigate `↑`/`↓`/`Enter`/`Esc` or click outside, select `paper` | Popover anchors per `DESIGN.md`, toggles/re-anchors cleanly, restores focus on close, updates statusbar label to `Paper Studio` synchronously without reload | DOM / integration test |`

6. **明确 `E02-REQ-11` 启动首帧前解析、`StorageConfig.extra` 顶层键与损坏 JSON 保护**（位置：`Requirements / E02-REQ-11`、`Verification / E02-REQ-11`）
   - **Driven by:** Push 1, Push 2, Push 3
   - **Before (`Requirements / E02-REQ-11`):**
     `- **E02-REQ-11 — Theme config persistence and fallback:** Host Core shall persist `theme` (`obsidian` | `graphite` | `paper`) in `~/.markdown-cat/config.json` via `StorageConfig.extra` (preserving `version`, `storage_dir`, `split_ratio`), and fall back non-blockingly to `Obsidian Studio` (`obsidian`) if the file is missing, malformed JSON, or `theme` is missing, non-string, empty, or unknown.`
   - **After (`Requirements / E02-REQ-11`):**
     `- **E02-REQ-11 — Theme config persistence and fallback:** Host Core shall persist `theme` (exact lowercase `"obsidian"` | `"graphite"` | `"paper"`) as a top-level key in `~/.markdown-cat/config.json` via `StorageConfig.extra` (preserving other unknown `extra` keys), resolve and apply the startup theme before first visible paint, and fall back in-memory without overwriting if the config or `theme` is missing, malformed, or unknown.`
   - **Before (`Verification / E02-REQ-11`):**
     `| E02-REQ-11 | Persist `theme` via `StorageConfig.extra`; reload with legacy config, malformed JSON, non-string (`123`/`null`), or unknown `theme` | Valid `theme` restores and preserves `StorageConfig` fields; invalid/missing/corrupt cases fall back to `obsidian` without blocking startup | Rust + frontend test |`
   - **After (`Verification / E02-REQ-11`):**
     `| E02-REQ-11 | Persist `theme` via `StorageConfig.extra` alongside extra keys; startup with `paper`, legacy config, malformed JSON, non-string, or `"Paper"` | Valid `theme` applies before first paint and preserves `StorageConfig` + extra keys; invalid/corrupt cases fall back in-memory to `obsidian` without overwriting file | Rust + frontend test |`

7. **隔离 `E02-REQ-12` 徽章失败来源并要求主题写盘串行化 / last-write-wins**（位置：`Requirements / E02-REQ-12`、`Verification / E02-REQ-12`）
   - **Driven by:** Push 1, Push 2, Push 3
   - **Before (`Requirements / E02-REQ-12`):**
     `- **E02-REQ-12 — Theme write-failure resilience:** IF saving `theme` to `~/.markdown-cat/config.json` fails, THEN Workspace UI shall keep the active session theme, leave existing `StorageConfig` fields and `.md` `saveQueue` untouched, display the topbar save-failed badge, and clear it on a subsequent successful `theme` save.`
   - **After (`Requirements / E02-REQ-12`):**
     `- **E02-REQ-12 — Theme write-failure resilience:** Host Core/UI shall serialize or last-write-wins order theme writes; IF saving `theme` fails, THEN Workspace UI shall keep the active session theme, track `theme` save failure independently from `.md` document save failure so neither clears the other's topbar save-failed badge, and clear the `theme` failure state on a subsequent latest successful `theme` save.`
   - **Before (`Verification / E02-REQ-12`):**
     `| E02-REQ-12 | Simulate read-only/unwritable `~/.markdown-cat/config.json` during theme switch, then restore writability and switch again | Active UI keeps chosen theme, preserves `StorageConfig` & `saveQueue`, displays topbar save-failed badge, and clears it on subsequent successful save | Negative test |`
   - **After (`Verification / E02-REQ-12`):**
     `| E02-REQ-12 | Rapidly switch themes with out-of-order/failed write; switch theme while `.md` save-failed is active; restore writability and retry | Latest theme wins; active UI keeps theme and shows badge; `.md` and `theme` failure states do not clear each other; subsequent `theme` save clears only `theme` failure | Negative test |`

8. **移除 `Verification` 表格末尾冗余的 `Verify:` 散文段落**（位置：`Verification` 末尾）
   - **Driven by:** Push 1
   - **Before:**
     `Verify: Launch the app, switch themes from both topbar `主题` and statusbar picker, confirm `~/.markdown-cat/config.json` persists `theme` across restart, type mixed CJK/English text to verify live word count, and scroll a long document to verify bidirectional sync and toggle.`
   - **After:**
     *(deleted — fully covered by the 7-row `Verification` table above)*

### Set-Aside Findings (Round 2)

- **损坏 `config.json` 后续首次保存的备份重建策略**（Push 2 Step 5）：若磁盘原文件已为非法 JSON，后续用户切换主题写盘时是备份原文件（`config.json.bak`）后重建还是直接报错，属于后端实现细节，交由实现计划按既有 `config.rs` 错误处理模式决定，暂不写入 Story 需求。
- **保留 `Verification / E02-REQ-09` 中的无重挂载断言**（Push 1 建议仅删 `Requirements` 中的重复描述，已采纳；`Verification` 保留 `without editor remount` 以确保可测）。

### Resolution Status (Round 2)

- Change 1 (`Description`, `E02-REQ-06` & Verification): **applied**
- Change 2 (`E02-REQ-07`): **applied**
- Change 3 (`E02-REQ-08` & Verification): **applied**
- Change 4 (`E02-REQ-09`): **applied**
- Change 5 (`E02-REQ-10` & Verification): **applied**
- Change 6 (`E02-REQ-11` & Verification): **applied**
- Change 7 (`E02-REQ-12` & Verification): **applied**
- Change 8 (`Verification` trailing `Verify:` prose): **applied**
