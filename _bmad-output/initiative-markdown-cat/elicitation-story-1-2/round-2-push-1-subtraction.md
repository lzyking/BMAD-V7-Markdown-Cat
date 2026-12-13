# Round 2 — Push 1: Subtraction

- **Target**: `_bmad-output/initiative-markdown-cat/tickets/epic-01/tickets/story-dual-pane-live-editor-auto-naming-and-atomic-auto-save.md`
- **Method**: Subtraction (`simplify`)

#### 可删减项清单（What to remove | What is lost | What is gained）
- 去掉 `## Verification` 末尾的 `Verify:` 整段摘要（第 62 行） | 失去：表格之外的一段纯文本通读式验收复述 | 得到：消除与上方 6 行验收表 100% 重复的冗余内容，避免后续改表时出现双处维护不一致。
- 去掉 `E01-REQ-09` 中的跨 Story 耦合括号 `(or when the reusable naming helper is invoked by Story 1.3 New)` | 失去：在 1.2 条款中提前点名 1.3 调用方的提示 | 得到：保持 Story 1.2 需求边界纯净，不把未在本 Story 验收的 1.3 入口写进 1.2 必达条件。
- 去掉 `E01-REQ-07` 中重复的持久化机制描述 `via read-modify-atomic-write to ~/.markdown-cat/config.json` | 失去：在双击重置条款里再次展开配置文件路径与原子读写细节 | 得到：消除与 `E01-REQ-06` 及 `Invariants & Boundaries` 的重复表述，使 07 聚焦于“双击重置为 50% 并持久化”。
- 去掉 `E01-REQ-08` 中的实现举例 `(e.g., via requestAnimationFrame)` 与未定义术语 `when larger or complex documents exceed the frame budget` | 失去：对 `rAF` 合并手段的举例及“帧预算”的口语化说明 | 得到：消除未定义指标（16.6 ms 帧预算与 30 ms 上限）的歧义，只约束可测延迟与输入不卡顿结果。
- 去掉 `E01-REQ-11` 中举例性质的错误枚举 `(missing folder, read-only permission, ENOSPC, or file lock)` | 失去：四种常见 I/O 错误的名称提示 | 得到：减少修饰噪音，避免实现误以为只需处理这 4 类错误（`any storage I/O error` 已完整覆盖，具体测试场景仍保留在 Verification 表中）。

#### 精简后的关键条款草案（Requirements & Verification）

- **E01-REQ-06 — Resizable dual-pane workspace:** Workspace UI shall render left CodeMirror 6 source and right `markdown-it` preview panes (raw HTML disabled or sanitized and dangerous URL schemes such as `javascript:` blocked) with a 25%–75% draggable divider, persisting the clamped `splitRatio` on drag end (`pointerup`) via read-modify-atomic-write to `~/.markdown-cat/config.json`, clamping out-of-range startup numbers to 25%–75% and falling back to 50% on invalid/missing values.
- **E01-REQ-07 — Divider double-click reset:** WHEN the user double-clicks the split divider, Workspace UI shall reset `splitRatio` to 50% and persist it to `~/.markdown-cat/config.json`.
- **E01-REQ-08 (OKR-4) — Live preview latency:** WHEN typing in a 10,000-character document, `markdown-it` shall update the preview pane DOM within 30 ms, coalescing rapid updates so source typing never stalls.
- **E01-REQ-09 — Blank new document auto-naming:** WHEN startup completes, Host Core shall assign a local `YYYYMMDD-HHMMSS.md` filename in memory without creating a 0-byte file on disk, and resolve collisions atomically on first write using sequential numeric suffixes (`-1`, `-2`, …) until unused.
- **E01-REQ-10 (OKR-5) — Debounced atomic auto-save:** WHEN editing pauses for 500 ms (or immediately before window close if dirty, including cleared empty content after prior edits), Host Core shall atomically write the `.md` file via a same-directory hidden non-`.md` temp file, `fsync`, and rename; Workspace UI shall display `保存中…` → `已自动保存` only when the completed revision matches the latest edit revision.
- **E01-REQ-11 — Write-failure recovery status:** IF auto-save fails due to any storage I/O error, THEN Workspace UI shall preserve memory content and show a clickable red failure badge; clicking it opens the Story 1.1 path modal, and confirming a valid folder immediately triggers an atomic write of the in-memory content and clears the badge.

## Findings

1. **位置**：`## Verification` 表格第 4 行（`E01-REQ-09`）
   - **存在的问题或缺失**：输入条件写为 `trigger 3 writes within 1 second when ...-1.md exists`，但预期输出却写为 `sequential YYYYMMDD-HHMMSS.md, ...-1.md, ...-2.md created without overwrite`。若 `...-1.md` 在测试前已存在，同秒内的 3 次写入应跳过已存在的 `...-1.md`，实际生成 `YYYYMMDD-HHMMSS.md`、`...-2.md`、`...-3.md`；当前预期输出与前提条件自相矛盾，QA 按字面执行必然误判失败。
   - **具体修改建议**：将预期输出改为 `existing ...-1.md remains untouched; 3 new files created as YYYYMMDD-HHMMSS.md, ...-2.md, ...-3.md without overwrite`（或将输入条件改为预置 `...-1.md` 并触发 2 次写入）。

2. **位置**：`## Verification` 表格第 1 行（`E01-REQ-06 / 07`）与 `## Requirements` -> `E01-REQ-06`
   - **存在的问题或缺失**：用例输入写为 `Drag divider beyond 20%`，表述含糊且只覆盖下界一侧（20% 小于 25% 下限，并非“beyond”，且未覆盖 `> 75%` 上限钳制）；同时 `clamping/falling back to 50% on invalid startup values` 未明确“数值越界（如 `10`、`90`）”与“非法/缺失值（如 `null`、字符串、`NaN`）”各自对应钳制还是回退 `50%`。
   - **具体修改建议**：在 `E01-REQ-06` 中区分数值越界钳制到 `25%–75%`、非数值/缺失回退到 `50%`；在 Verification 表中改为显式测试双侧越界拖动（`< 25%` 与 `> 75%`，例如 `10%` 和 `90%`）。

3. **位置**：`## Requirements` -> `E01-REQ-10` 与 `E01-REQ-11`（关窗前 flush 失败处理）
   - **存在的问题或缺失**：`E01-REQ-10` 要求在窗口关闭前若存在未保存修改则立即 flush 写盘，但未定义**关窗前 flush 失败**时的行为——若允许窗口继续关闭，会直接违反 `E01-REQ-11`“保留内存内容并通过红标恢复”的要求。
   - **具体修改建议**：在 `E01-REQ-10` 中明确：若关闭前 flush 失败，应拦截/取消本次关窗，并触发 `E01-REQ-11` 的红标错误状态与内存内容保留。

4. **位置**：`## Requirements` -> `E01-REQ-11`（路径弹窗取消与换目录后的命名冲突）
   - **存在的问题或缺失**：未说明用户点击红标打开 Story 1.1 路径弹窗后**直接取消/关闭弹窗**时的状态，也未说明用户**切换到新目录**后若新目录中已存在同名 `YYYYMMDD-HHMMSS.md` 时如何处理（是否重新按 `E01-REQ-09` 递增 `-1`/`-2`）。
   - **具体修改建议**：补充两条边界规则：取消弹窗时保留红标与内存内容；确认有效目录后，若目标文件尚未成功落盘或新目录存在同名冲突，按 `E01-REQ-09` 解析冲突并完成原子写入后清除红标。

5. **位置**：`## Requirements` -> `E01-REQ-08`
   - **存在的问题或缺失**：`when larger or complex documents exceed the frame budget` 引入了未在文档中定义的 `frame budget`（通常指 16.6 ms），与前半句明确的 `within 30 ms` 指标产生阈值冲突。
   - **具体修改建议**：删除 `when larger or complex documents exceed the frame budget`，统一以 `within 30 ms` 作为性能验收标准，并保留“合并高频更新以保证输入不卡顿”的行为要求。

6. **位置**：`## Requirements` -> `E01-REQ-10`（未落盘即清空的边界）
   - **存在的问题或缺失**：`(including cleared empty content after prior edits)` 与 `E01-REQ-09`“空白启动不创建 0 字节文件”之间存在一处边界未界定：若用户启动后输入内容、在首次 500 ms 落盘**之前**又将内容全部删空，500 ms 到期时是否仍需创建 0 字节 `.md` 文件。
   - **具体修改建议**：明确该规则用于“已落盘文件被清空时同步清空磁盘文件”（或明确首次落盘前内容已为空时是否跳过创建 0 字节文件）。
