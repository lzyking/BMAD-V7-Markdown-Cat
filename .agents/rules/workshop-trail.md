---
description: 自动记录 BMAD V7 端到端开发过程的关键决策与界面截图，用于生成 Workshop 单文件 HTML 报告。
---

# Workshop 全流程自动留痕规范

在本工作区进行需求澄清、方案设计、任务拆解、编码实现、测试与发布时，必须遵守以下自动留痕规范：

## 1. 会话 ID 登记
- Antigravity 会自动将完整对话保存在本地 `transcript.jsonl` / `transcript_full.jsonl`。
- 每次进入新 Session 时，检查当前 `conversation-id` 是否已记录在 `docs/workshop-trail/sessions.txt` 中；若未记录，请将其追加到该文件末尾。

## 2. 里程碑决策卡（`docs/workshop-trail/decisions/`）
每当出现以下 **5 类高价值节点** 之一时，必须同步在 `docs/workshop-trail/decisions/` 下新建一个 Markdown 文件，命名格式为 `YYYY-MM-DD-HHMMSS-<slug>.md`（使用本地时间）：
1. **需求澄清与边界收敛**：模糊想法转化为明确目标、用户场景与非目标。
2. **多方案权衡与用户拍板**：Agent 给出选项，用户做出业务或技术取舍。
3. **结构化制品定稿**：PRD、架构设计、Story/Task 拆解清单完成。
4. **阶段性可运行界面或核心功能跑通**。
5. **测试发现异常 -> 定位修复 -> 验收通过**。

决策卡文件格式：
```markdown
---
timestamp: YYYY-MM-DDTHH:MM:SS+08:00
phase: 01-需求澄清 | 02-方案设计 | 03-拆解开发 | 04-测试发布
title: 一句话概括本节点核心进展
bmad_capability: 使用到的 BMAD V7 角色、Skill 或能力名称
---

### 用户输入 / 决策
（简述用户的核心意图或最终拍板）

### BMAD 输出与产物
（简述关键结论及关联的文档/代码路径）
```

## 3. 自动截屏规范（`docs/workshop-trail/screenshots/`）
- **Web 界面 / 本地服务预览**：每当界面成型、功能变更或完成端到端测试时，优先使用 `browser` 子代理打开页面并截取高清界面图，保存到 `docs/workshop-trail/screenshots/YYYY-MM-DD-HHMMSS-<slug>.png`。
- **独立桌面 GUI 应用（macOS）**：若当前产物为非浏览器桌面窗口，在确认界面就绪后，通过 `screencapture` 截取目标窗口并按同样时间戳格式保存到 `docs/workshop-trail/screenshots/`；若无图形界面变化，仅记录决策卡即可，避免无意义截屏。
