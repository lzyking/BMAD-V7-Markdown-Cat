# Round 1 — Push 3: Pre-mortem Analysis

假设本次 `/ 快捷语法命令面板与键盘插入` 的实现已经失败：
1. **构建阶段卡在 `replaceRange` 与光标定位：** 未约定 `replaceRange` 选区偏移参数，导致成对语法或代码块插入后光标落在符号外侧。
2. **IME 与高优先级快捷键冲突：** `Prec.highest(keymap.of(...))` 拿不到 `KeyboardEvent`；未定义关闭态/空匹配态 `Enter`/`ArrowUp`/`ArrowDown` 返回值；`Escape` 冒泡触发 `handleGlobalKeyDown`。
3. **测试阶段暴露 `Esc` 重弹与 `jsdom` 盲区：** `Esc` 未写入 `dismissedFrom` 导致继续输入重开；`jsdom` 下 `coordsAtPos` 返回 `null` 且无几何注入接口；`OKR-4` 未区分 `renderNow` 与 `scheduleRender` 且未限定 `doc.lineAt(head).text`。

## Findings

1. **`## Tasks & Acceptance` (L68, L70) & `## Code Map` (L58) — `replaceRange` 与光标/选区定位:** 明确 `replaceRange(from, to, insert, selectionOffset?)` 并在同一 transaction 中设置 `EditorSelection.range`。
2. **`## Design Notes` (L85) & `## I/O & Edge-Case Matrix` (`E02-REQ-04`, L51) — `Esc` 抑制与 `dismissedFrom` 状态机:** `Esc` 关闭与空匹配超额输入均将 `dismissedFrom` 设为当前 `/` 索引，直到离开或删除越过该 token 才解除抑制。
3. **`## Tasks & Acceptance` (L70) & `## Code Map` (L58) — `Prec.highest(keymap.of(...))` 的 IME 守卫与空匹配按键行为:** 检查 `view.composing`（及 DOM `keydown` 的 `isComposing || keyCode === 229`）；关闭态一律返回 `false`；空匹配态 `Enter` 关闭并返回 `false`，`ArrowUp`/`ArrowDown` 无操作。
4. **`## Code Map` (L62) & `## Tasks & Acceptance` (L70) — `src/main.ts` 的 `handleGlobalKeyDown` 与 CM6 `Escape` 冲突:** 在 `handleGlobalKeyDown` 中增加对 `slashPopover.isOpen()` 的守卫，防止同一记 `Escape` 触发双重关闭副作用。
5. **`## I/O & Edge-Case Matrix` (`E02-REQ-05`, L52) & `## Tasks & Acceptance` (L71) — `jsdom` 下的视口翻转与夹紧测试:** 为 `createSlashPopover` 提供可测的几何读取/注入接口或 `coordsAtPos` mock 边界。
6. **`## Tasks & Acceptance` (L70, L71, L74) & `## Code Map` (L59) — `OKR-4` (`<= 30 ms`) 测量口径与 `updateListener` 开销:** `/` 触发匹配仅读取 `view.state.doc.lineAt(head).text`（不调用 `doc.toString()`），并在 Task 4 明确 `OKR-4` 测量同步 `renderNow`（或 flush 后的 `scheduleRender`）。
