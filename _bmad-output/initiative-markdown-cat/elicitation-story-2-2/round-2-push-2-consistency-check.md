# Round 2 — Push 2: Consistency Check

1. **`dismissedFrom` 在光标离开时清除（L85） vs 前文编辑不重弹（L71）**：前文编辑必然移动光标，保留 L71，改为通过 `tr.changes.mapPos` 映射且仅在 `resetValue`、删除越过 `/` 或触发新 `/` token 时清除。
2. **`updateListener` 忽略 `setValue`（L70） vs 未修改 `setValue`（L58）**：保留 L70，补充修改 `cm-editor.ts` 的 `setValue` 附带 `Transaction.userEvent.of("setValue")`。
3. **`vh < 340 px`（L52） vs `.slash-list` `max-height: 280px` + 头尾（L60-61）**：完整 13 项高度加头尾与边距已超 `340 px`，改为 `vh < 66 + height`（完整 13 项约 `410 px`）。
4. **`/zzz -> extra char`（L51, L71） vs 首个失配显示提示、继续输入关闭（L85）**：`/z` 或 `/zz` 已失配，改为 `/to` -> `/tox`（首个失配显示提示）-> `/toxz`（关闭），或 `/z` -> `/zz`。
5. **`matchSlashTrigger(doc, pos)`（L68） vs 仅读取 `doc.lineAt(head).text`（L70, L84）**：改为纯字符串签名 `matchSlashTrigger(lineText, cursorInLine)`，避免 `slash-commands.ts` 耦合 CM6 `Text`。
