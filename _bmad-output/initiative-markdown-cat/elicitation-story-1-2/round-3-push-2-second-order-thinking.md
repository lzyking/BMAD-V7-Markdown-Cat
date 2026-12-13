# Round 3 — Push 2: Second-Order Thinking

- **Target**: `_bmad-output/initiative-markdown-cat/tickets/epic-01/tickets/story-dual-pane-live-editor-auto-naming-and-atomic-auto-save.md`
- **Method**: Second-Order Thinking (`missing`)

### 一、关键举措的二阶效应推演

#### 1. `E01-REQ-06` / `E01-REQ-07`：`splitRatio` 拖拽/双击复位并序列化读写 `config.json`
- **一阶效应**：用户在 `pointerup` / `pointercancel` 或双击分隔条时，前端将 `splitRatio` 夹逼到 `[0.25, 0.75]`（缺失或非有限数回退 `0.5`），并通过“读-改-原子写”更新 `~/.markdown-cat/config.json`，同时保留 `storagePath` 与未知字段。
- **二阶连锁反应**：
  1. **跨功能写 `config.json` 竞态**：Story 1.2 仅规定 `splitRatio` 侧序列化写盘，但 `E01-REQ-11` 触发 Story 1.1 路径弹窗确认新目录时同样会写 `config.json` 的 `storagePath`。若两者未共用同一个 Rust 宿主层进程内互斥锁/单写队列，重选路径后紧接着拖拽分隔条（或异步落盘交叉）可能用旧快照覆盖刚更新的 `storagePath` 或 `splitRatio`。
  2. **外部链接/相对路径点击导致单窗口导航丢失内存**：`E01-REQ-06` 放行了 `http:`、`https:`、`mailto:` 与相对/锚点链接，但未约束右栏渲染后 `<a>` 的点击行为。在 Tauri WebView 中，用户点击预览区链接若未被拦截，WebView 会直接跳转离开编辑器页面，导致未保存/未绑定的内存文档丢失并破坏 `INV-5` 单窗口约束。
- **应对措施**：
  1. 在 `Invariants & Boundaries` 明确 `config.json` 的“读-改-原子写”由 Rust 宿主层统一串行通道承接（覆盖 `splitRatio` 与 Story 1.1/1.2 恢复时的 `storagePath` 更新）。
  2. 在 `E01-REQ-06` 补充预览区链接点击行为：外部允许协议（`http:`/`https:`/`mailto:`）拦截后交由系统默认方式打开或禁止原地导航，页内锚点仅滚动预览区，禁止任何链接导致当前 WebView 发生页面跳转。

#### 2. `E01-REQ-08`：仅 `docChanged` 触发 `markdown-it` 主线程实时渲染与 ≤ 30 ms 合并更新
- **一阶效应**：仅在文档内容变更时运行 `markdown-it` 解析与右栏 DOM 更新，在 10,000 字符文档下保持 ≤ 30 ms，并在高频输入时合并更新、停笔时渲染最终快照。
- **二阶连锁反应**：
  1. **性能指标与合并机制口径歧义**：若开发采用较长防抖窗口做 coalescing，虽然不卡主线程但会让用户感知到预览明显滞后；若仅测单次 `parse + patch` 耗时而不含合并调度，Verification 中的 `EditorView.updateListener to DOM benchmark` 无法验证“既不阻塞输入又不滞后”。
  2. **全量 DOM 替换导致右栏滚动条跳回**：本 Story 不含同步滚动，若每次 `docChanged` 直接整块替换预览容器 `innerHTML`，用户在右栏向下翻阅 10,000 字符文档时，只要左栏微调输入，右栏就会被重置回顶部并触发闪烁，严重破坏双栏对照写作体验。
- **应对措施**：
  1. 明确 coalescing 机制（如基于 `requestAnimationFrame` 或单帧调度合并同帧多次 `docChanged`），并将 `≤ 30 ms` 明确界定为“单次 `markdown-it` 解析 + 预览 DOM 更新的主线程执行时间”。
  2. 明确右栏更新时需尽量保持右栏容器当前的 `scrollTop`（或在更新前后保存/恢复滚动偏移），避免无关的视口归零跳动。

#### 3. `E01-REQ-09` & `E01-REQ-10`：启动内存命名 + 首次原子排他创建 + 临时文件原子覆盖写盘
- **一阶效应**：启动时不创建 0 字节文件，仅在内存中分配 `YYYYMMDD-HHMMSS.md`；首次实际写盘时原子排他创建（冲突则 `-1`、`-2`… 递增）并绑定路径；日常防抖 500 ms 写盘则通过同目录隐藏非 `.md` 临时文件 + `fsync` + `rename` 完成。
- **二阶连锁反应**：
  1. **“首次排他创建”与“临时文件 + rename”存在机制断层与 0 字节残留风险**：`E01-REQ-09` 要求首次写入用原子排他创建（如 `O_CREAT | O_EXCL`）抢占目标路径，而 `E01-REQ-10` 要求通过“临时文件 + `fsync` + `rename`”落盘。如果先排他创建目标 `.md` 占坑再 `rename` 覆盖，在写入或 `fsync` 失败（如 `ENOSPC`）时会留下一个 0 字节的垃圾 `.md` 文件；如果直接写临时文件再 `rename`，POSIX 的 `rename` 会静默覆盖已有同名文件而非排他创建，无法满足冲突递增语义。
  2. **首次写盘异步飞行期间的二次触发竞态**：首次写入尚未完成路径绑定时，如果用户继续输入并再次触发 500 ms 保存或关窗 flush，而“按文档串行化写入”未在路径绑定前生效，第二次写入会同样走“未绑定分支”，从而产生两个不同编号的文件（如 `...-1.md` 与 `...-2.md`）。
  3. **“输入后又删空”的脏态边界**：用户启动后输入字符，在 500 ms 内全部删除回到空内容并停笔/关窗。按 `excluding unedited/pre-first-save empty buffers` 字面理解，它既是“首次保存前空缓冲区”又曾产生过 `docChanged`（dirty），实现上容易误判为需要写一个 0 字节文件。
- **应对措施**：
  1. 明确首次写盘的原子组合流程：先将完整内容写入同目录唯一隐藏非 `.md` 临时文件并 `fsync`，再尝试将临时文件原子排他链接/重命名到候选目标名（或以 `create_new` 占坑并在写入失败时负责 `unlink` 清理空壳），确保失败时绝不残留 0 字节 `.md` 文件。
  2. 明确首次路径解析与绑定必须在同一 per-document 串行写入队列的锁内完成，后续写入等待首次绑定结果。
  3. 明确“未曾落盘且当前文本为空”无论中间是否敲过字均不写盘、不创建 0 字节文件。

#### 4. `E01-REQ-10` & `E01-REQ-11`：关窗 flush 阻塞、写失败红标与复用 Story 1.1 路径弹窗恢复
- **一阶效应**：脏状态关窗触发 `CloseRequested` 拦截并 flush；若任何写盘失败，保留内存内容并显示可点击红标；点击红标打开 Story 1.1 路径弹窗，取消则维持现状，确认有效目录则按 `E01-REQ-09` 解决冲突、重绑路径、立即写盘并清除红标。
- **二阶连锁反应**：
  1. **写失败后用户不点红标而继续编辑的行为未定义**：显示红标后，用户可能直接继续打字。500 ms 后自动保存是否继续向失败的原路径重试（并在成功时自动消掉红标），还是暂停自动保存等待用户点击红标？不写明会导致两种截然不同的实现。
  2. **`CloseRequested` 异步 flush 期间的并发输入与重复关窗**：拦截 `CloseRequested` 到异步 `fsync` 完成之间存在时间窗口，若用户此时再次点击关闭按钮或继续输入字符，未锁定/未校验最新 revision 就直接执行销毁窗口，仍可能丢掉关窗瞬间的最后编辑或触发二次弹窗。
  3. **复用 Story 1.1 弹窗的语义冲突与二次写盘失败**：Story 1.1 启动弹窗在“取消”时可能阻止进入主界面或退出，而在 `E01-REQ-11` 中“取消”必须停留在当前编辑器并保留红标；此外，确认新目录后“立即原子写盘”若再次遭遇 `ENOSPC` 或权限变化，若先清除了旧错误状态或已覆盖 `config.json`，会导致状态不一致。
- **应对措施**：
  1. 明确写失败红标出现后，后续编辑仍按 500 ms 防抖继续尝试向当前绑定路径写盘（成功即清除红标）。
  2. 明确 `CloseRequested` 触发 flush 期间禁止重复进入关闭流程，且关闭前校验最终落盘 revision 与最新编辑 revision 一致。
  3. 明确 `E01-REQ-11` 调用 Story 1.1 路径弹窗处于“恢复模式”：取消不退出应用；确认有效目录后先完成原子写盘，写入成功再清除红标。

## Findings

1. **位置**：`E01-REQ-06` 与 `Invariants & Boundaries`
   - **存在的问题或缺失**：仅要求 `splitRatio` 通过“序列化 read-modify-atomic-write”写入 `~/.markdown-cat/config.json`，但未将 `E01-REQ-11` 复用 Story 1.1 弹窗修改 `storagePath` 纳入同一串行写通道，存在跨命令写 `config.json` 互相覆盖字段的风险。
   - **具体修改建议**：在 `Invariants & Boundaries` 补充说明：Rust 宿主层对 `~/.markdown-cat/config.json` 的所有读写（包括 Story 1.2 的 `splitRatio` 更新与 `E01-REQ-11` 触发的 `storagePath` 更新）必须经过同一个进程内串行化队列/互斥锁执行 read-modify-atomic-write。

2. **位置**：`E01-REQ-06` 与 `Verification`（第 3 行 Security）
   - **存在的问题或缺失**：规定了 `markdown-it` 放行 `http:`、`https:`、`mailto:` 及相对/锚点链接，但未定义用户点击预览区链接时的 WebView 行为。若未拦截默认导航，点击相对路径或外部链接会导致当前 Tauri WebView 跳离编辑器页面并丢失未保存内存内容，违背 `INV-5`。
   - **具体修改建议**：在 `E01-REQ-06` 补充：拦截预览区 `<a>` 点击事件，禁止 WebView 发生页面跳转（外部允许协议由系统默认方式打开或忽略，页内 `#fragment` 仅在预览容器内滚动，相对文件链接不触发 WebView 导航）；并在 Security 验证用例中增加“点击链接不导致编辑器页面卸载/丢失内容”的检查项。

3. **位置**：`E01-REQ-08` 与 `Verification`（第 2 行）
   - **存在的问题或缺失**：一方面，“≤ 30 ms”未区分“单次 `markdown-it` 解析 + DOM 更新耗时”与“含 coalescing 合并窗口的端到端延迟”；另一方面，未约束右栏更新时保持滚动位置，10,000 字符文档在全量替换 DOM 时会导致右栏视口跳回顶部。
   - **具体修改建议**：在 `E01-REQ-08` 明确以动画帧（如 `requestAnimationFrame`）或等效单帧机制合并高频 `docChanged`，将 `≤ 30 ms` 界定为合并后单次解析与 DOM 更新的执行耗时，并要求预览 DOM 更新时保留右栏当前滚动位置；同步更新 `Verification` 中的 benchmark 测量口径。

4. **位置**：`E01-REQ-09` 与 `E01-REQ-10`
   - **存在的问题或缺失**：首次写入的“原子排他创建（`E01-REQ-09`）”与“同目录隐藏非 `.md` 临时文件 + `fsync` + `rename`（`E01-REQ-10`）”之间的协同与失败回滚未定义——若先排他创建空 `.md` 再覆盖，写失败/断电会残留 0 字节 `.md` 文件；若直接 `rename`，POSIX 下会覆盖已有同名文件而破坏冲突递增语义。此外，首次写盘异步进行中若再次触发保存，缺少“等待首次路径绑定完成”的约束。
   - **具体修改建议**：在 `E01-REQ-09` / `E01-REQ-10` 明确：所有写入均通过 per-document 串行队列执行；首次写入先将完整内容写入临时文件并 `fsync`，再通过平台原子排他机制落位到目标路径（或 `create_new` 占坑并在任何写入失败时回滚删除该 0 字节文件），保证失败时不残留空 `.md` 文件且后续写入复用已绑定路径。

5. **位置**：`E01-REQ-10` 与 `Verification`（第 4、5 行）
   - **存在的问题或缺失**：
     1) “首次保存前输入字符又全部删除回到空字符串”的边界在 `E01-REQ-10` 中表述存在“已编辑（dirty）但为空”的二义性，且 `Verification` 未覆盖该用例。
     2) `Verification` 第 4 行要求 `Launch without typing; trigger 3 concurrent/sequential first writes within 1 second`，但单窗口单文档场景下无法并发 3 次首次写入，未说明该测试针对的是可复用的命名 helper 还是多实例调用。
   - **具体修改建议**：
     1) 在 `E01-REQ-10` 明确：尚未绑定磁盘路径且当前内容为空时（即使此前曾输入后删空）不执行写盘、不创建 0 字节文件；并在 `Verification` 增加该边界用例。
     2) 将 `Verification` 第 4 行的 `3 concurrent/sequential first writes` 明确为针对 `E01-REQ-09` 命名/首次写入 helper 的并发与串行集成测试（与 `Invariants & Boundaries` 中“naming helper remains reusable for Story 1.3 `New`”对应）。

6. **位置**：`E01-REQ-10` 与 `E01-REQ-11`
   - **存在的问题或缺失**：
     1) `CloseRequested` 异步 flush 期间若用户继续编辑或重复触发关闭，缺少防重入与最终 revision 复核说明。
     2) 出现红标后，若用户未点击红标而是继续编辑，500 ms 后是否继续尝试自动保存（并在成功时清除红标）未定义。
     3) 点击红标确认新目录后，新目录碰撞检测是沿用原内存文件名还是重新生成当前时间戳未说明；且确认新目录后若“立即原子写盘”再次失败，红标与状态处理未明确。
   - **具体修改建议**：
     1) 在 `E01-REQ-10` 补充：关窗 flush 进行中阻止重复关闭触发，且仅当写入完成时的 revision 仍等于最新编辑 revision 才允许窗口关闭。
     2) 在 `E01-REQ-11` 明确：红标状态下继续编辑仍按 500 ms 防抖尝试保存（成功则自动清除红标）；恢复弹窗确认新目录后沿用当前文档已分配文件名执行碰撞检测与立即写盘，仅当写入成功后清除红标，若再次失败则保持红标与内存内容。
     3) 在 `Invariants & Boundaries` 补充：Story 1.2 复用 Story 1.1 路径弹窗时采用“取消不退出、确认后回调重绑并写盘”的恢复契约，不修改 Story 1.1 启动阶段行为。
