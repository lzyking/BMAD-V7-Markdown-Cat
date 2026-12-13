# Round 2 — Push 3: User Focus Group

1. **点击 `.slash-item` 插入**：补充鼠标点击 `.slash-item` 触发与 `Enter` 相同的插入并关闭面板（可选悬停高亮），并在 `main.test.ts` 补测。
2. **`setValue` 标记**：`cm-editor.ts` `setValue` 需附带 `Transaction.userEvent.of("setValue")`（或 `Annotation`）以便 `updateListener` 过滤。
3. **空匹配自动关闭后退格恢复**：区分 `Esc` 主动关闭（锁定 `dismissedFrom`）与空匹配自动关闭（退格回到 `filterSlashCommands(query).length > 0` 的有效前缀时允许重新打开）。
4. **13 项关键词与落点权威依据**：明确 13 项命令的中文/英文关键词、快捷键提示与光标/选区落点以 `EXPERIENCE.md` 与 `epic-02-prototype.html` 为准。
5. **`.cm-scroller` 滚动与 `window.resize`**：面板打开期间滚动 `.cm-scroller` 或缩放窗口时，同步重定位或关闭面板，避免浮层停留在旧坐标。
