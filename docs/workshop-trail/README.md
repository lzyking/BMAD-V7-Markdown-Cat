# Workshop Trail（全流程留痕目录）

本目录用于自动沉淀 **BMAD Method V7 + Antigravity IDE** 端到端构建软件的完整过程，并在项目上线后一键打包为面向产品经理（PM）与项目经理（PgM）的**单文件 HTML 演示报告**。

## 目录结构

- `decisions/`：关键里程碑与人机决策卡（由 `.agents/rules/workshop-trail.md` 规则引导 Agent 在关键节点自动生成）。
- `screenshots/`：按时间戳命名的关键界面、运行效果与验收截图（`YYYY-MM-DD-HHMMSS-<slug>.png`）。
- `sessions.txt`：记录参与本项目的 Antigravity 会话 ID（每行一个），构建脚本会据此自动读取本地无损对话日志并按时间排序合并。
- `workshop-report.html`：最终生成的单文件 HTML 报告（内嵌 WebP 压缩截图，可直接分享或离线打开）。

## 使用流程

1. **开发过程中**：
   - 正常与 BMAD V7 交互推进需求、设计、拆解、编码与测试。
   - 每开启一个新对话 Session，将该 Session 的 `conversation-id` 追加到 `sessions.txt`（也可在对话中让 Agent 帮你查并写入）。
   - Agent 会在里程碑节点自动往 `decisions/` 写决策卡，并调用浏览器代理（或系统截屏）往 `screenshots/` 存图。
2. **项目上线后**：
   运行以下命令一键生成单文件 HTML：
   ```bash
   python3 scripts/build_workshop_html.py
   ```
   生成的文件位于 `docs/workshop-trail/workshop-report.html`。
