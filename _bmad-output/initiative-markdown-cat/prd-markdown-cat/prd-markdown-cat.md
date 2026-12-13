---
title: "Markdown Cat — Initiative PRD"
template: prd
status: final
created: "2026-12-13"
updated: "2026-12-13"
sources:
  - ../brainstorm-markdown-cat-portable-editor/brainstorm-markdown-cat-portable-editor.md
---

# Markdown Cat — Initiative PRD

## Table of Contents
- [Problem and users](#problem-and-users)
- [Journeys](#journeys)
- [Scope and non-goals](#scope-and-non-goals)
- [OKRs](#okrs)
- [Invariants](#invariants)
- [Shared nouns and seams](#shared-nouns-and-seams)
- [Capabilities Matrix](#capabilities-matrix)
- [Epic map](#epic-map)
- [Deferred decisions and risks](#deferred-decisions-and-risks)

## Problem and users
- **目标读者**：产品负责人、系统架构师与开发实现 Agent；本文件基于 [brainstorm-markdown-cat-portable-editor.md](../brainstorm-markdown-cat-portable-editor/brainstorm-markdown-cat-portable-editor.md) 与用户访谈形成。
- **核心问题**：在无管理员权限、受 IT 安全管控的企业电脑（MacBook Pro、Win10/11）上，员工缺少可免安装运行的轻量级 Markdown 工具；现有替代品（如 M365 Loop）属于商业闭源软件，无法满足开源、免费、放进 U 盘即插即用的便携诉求。
- **目标用户**：
  1. **首要用户**：在公司受控电脑上高频编写 Markdown 的作者本人（V1 亲自验收）。
  2. **次要用户**：同处受控环境下的同事，以及通过开源免费下载获取该工具的外部轻量级 Markdown 用户（含不熟悉语法的初学者）。
- **非用户（Non-users）**：需要云端多人实时协同、复杂工程知识库管理或重度插件生态的用户。

## Journeys

```mermaid
flowchart LR
    A["双击启动单文件"] --> B{"用户目录配置<br/>与存储路径存在?"}
    B -- "否/失效" --> C["提示选择/重设存储文件夹 (E01)"]
    B -- "是" --> D["直接进入唯一双栏工作区<br/>生成空白新文档 (E01)"]
    C --> D
    D --> E["左栏输入 MD / '/' 快捷语法 (E01/E02)"]
    E --> F["右栏实时所见即所得渲染 (E01)"]
    E --> G["自动命名并无感存盘 .md (E01)"]
    D --> H["菜单栏: 新建 / 打开历史文件 / 导出 (E01/E03)"]
```

- **UJ-1 — 首次启动与路径初始化（E01）**：用户双击单文件启动后，系统检查用户目录配置与默认/自定义存储路径；若首次使用或路径不存在，则提示选择存储文件夹并持久化记忆，随后直接进入工作界面。
- **UJ-2 — 即开即写与自动存盘（E01）**：用户每次启动软件，界面直接打开一篇空白新文件；用户在左侧输入常见 Markdown 语法符号，右侧实时所见即所得渲染，系统自动命名并无感保存为标准 `.md` 文件。
- **UJ-3 — 新建与打开历史文件（E01）**：用户通过简洁顶部菜单栏点击「新建」开启新文档，或点击「打开历史文件」从已设置的存储路径中选取既往 `.md` 文档继续编辑。
- **UJ-4 — 初学者效率与主题切换（E02）**：用户在编辑区输入 `/` 呼出常见 Markdown 语法快捷面板并选中插入；通过菜单栏切换 Antigravity 风格配色 Theme，并在底部状态栏实时查看字数。
- **UJ-5 — 跨平台便携与导出（E03）**：用户在受控 Win10/11 或 MacBook Pro 上通过 U 盘双击运行；支持插入图片并自动拷贝至同级 `assets/` 目录，以及导出为 PDF 或 HTML 格式。

## Scope and non-goals
- **In Now（V1 — E01）**：MacBook Pro 纯绿色单文件双击运行、启动即进入唯一双栏工作区（可拖拽分割线）、空白新文件自动命名与自动存盘（`.md`）、常见 Markdown 语法实时所见即所得渲染、用户目录配置文件记忆存储路径（含分平台默认路径推荐与启动缺失检测重设）、简洁顶部菜单栏（含「新建」「打开历史文件」「设置存储路径」）。
- **Later（V1.5 — E02）**：输入 `/` 快捷语法命令面板、底部状态栏字数统计、左右双栏同步滚动、Antigravity 风格多 Theme 配色。
- **Later（V2 — E03）**：Windows 10 / Windows 11 单文件绿色版适配、便携图片插入（`assets/` 相对路径）、导出 PDF / HTML。
- **Never（明确非目标）**：复杂左侧文件树 / 多工程管理、云端账号与同步、插件市场、传统安装向导、任何联网数据上报。

## OKRs
**Objective 1**：在受控企业电脑上实现「完全离线、零安装、即开即写」的轻量开源 Markdown 写作体验（由产品所有者本人验收）。

| ID | 衡量指标 | 现状 | Passable（发布底线） | Good（预期目标） | Excellent（理想标杆） | 测量方式与时机 | 关联 Epic |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **OKR-1 — 受控免安装运行率** | 受控机双击无阻运行成功率 | 无开源单文件工具 | MacBook Pro 无管理员权限 100% 运行 | MacBook Pro + U 盘直拷即跑 100% 通过 | MacBook Pro 与 Win10/11 均 100% 免安装运行 | 实机双击启动测试（每次发版） | E01, E03 |
| **OKR-2 — 冷启动耗时** | 双击图标到工作区可输入耗时 | N/A | ≤ 2 s | ≤ 1 s | ≤ 0.5 s | 实机冷启动计时（每次发版） | E01 |
| **OKR-3 — 单文件体积** | 独立可执行文件磁盘占用 | N/A | ≤ 50 MB | ≤ 20 MB | ≤ 10 MB | 构建产物大小检查（每次构建） | E01, E03 |
| **OKR-4 — 所见即所得延迟** | 键入到右栏渲染更新耗时 | N/A | ≤ 100 ms | ≤ 30 ms | ≤ 16 ms | 万字文档连续键入基准测试 | E01 |
| **OKR-5 — 自动存盘零丢失** | 自动落盘及时性与完整性 | N/A | 停笔 ≤ 2 s 自动保存 `.md` | 停笔 ≤ 1 s 自动保存，零丢失 | 实时防抖落盘且具备异常恢复 | 强退/拔 U 盘前写入测试 | E01 |

- **Counter-metrics（反制指标）**：
  - **零系统残留**（约束 OKR-1 / OKR-3）：禁止为提速或保存配置而写入 Windows 注册表或系统受保护目录。
  - **单窗口纯净度**（约束 OKR-2）：禁止使用启动页（Splash Screen）或引导弹窗掩盖冷启动耗时。

## Invariants
- **INV-1 — 纯绿色单文件交付：** The application shall execute as a single portable executable without an installer or administrator privileges.
- **INV-2 — 零系统注册表与受保护目录写入：** The application shall not write to the Windows Registry or OS-protected system directories.
- **INV-3 — 完全离线运行：** The application shall operate offline without initiating outbound network requests.
- **INV-4 — 用户目录配置与启动路径校验：** IF the active storage folder is missing at startup, THEN the application shall prompt for a new folder and save it.
- **INV-5 — 单一纯净工作界面：** The application shall display only the dual-pane main workspace at startup without extra splash or welcome windows.
- **INV-6 — 标准 Markdown 自动落盘：** The application shall automatically save created documents as standard `.md` files in the active storage folder.

## Shared nouns and seams

| 名词 | 含义 | 主要状态 | 归属存储 |
| :--- | :--- | :--- | :--- |
| **MarkdownDocument** | 当前编辑的标准 `.md` 文本文件 | `BlankNew` -> `AutoNamed` -> `AutoSaved` / `Loaded` | 用户配置的本地存储文件夹 |
| **StorageConfig** | 存储在用户目录下的路径与偏好配置 | `Default` / `Custom` -> `InvalidMissing` | 用户目录（如 `~/.markdown-cat/` 或同级用户配置） |
| **EditorWorkspace** | 双栏可拖拽编辑与实时预览工作区 | `Editing`（含左右分割比例） | 内存态 + 窗口配置 |
| **SlashCommand** | `/` 触发的 Markdown 语法快捷项（E02） | `Triggered` -> `Selected` -> `Inserted` | 应用内置静态词表 |
| **ThemePreset** | Antigravity 风格配色方案（E02） | `ActiveTheme` | 用户目录配置文件 |
| **ExportArtifact** | 导出的 PDF/HTML 文件及 `assets/` 图片（E03） | `Exported` / `AssetCopied` | 目标导出目录 / 同级 `assets/` |

- **外部边界（Seams）**：
  - **本地文件系统（OS User Directory & Storage Folder）**：跨 `E01/E02/E03` 读写用户目录配置、`.md` 文档及同级 `assets/` 图片资源。
  - **操作系统原生打印/WebView 渲染层（E03）**：负责无外部重依赖的 PDF / HTML 导出能力。

## Capabilities Matrix

| ID | Capability | Owning Epics | OKRs Moved |
| :--- | :--- | :--- | :--- |
| **CAP-1** | 纯绿色单文件免安装与完全离线运行 | E01, E03 | OKR-1, OKR-2, OKR-3 |
| **CAP-2** | 可拖拽双栏编辑与实时所见即所得渲染 | E01 | OKR-4 |
| **CAP-3** | 用户目录路径配置、默认推荐与缺失重设 | E01, E03 | OKR-1, OKR-5 |
| **CAP-4** | 启动即空白新文件、自动命名与 `.md` 自动存盘 | E01 | OKR-5 |
| **CAP-5** | 简洁顶部菜单栏（新建 / 打开历史文件 / 路径设置） | E01 | OKR-2 |
| **CAP-6** | `/` 快捷语法面板、底部字数统计与 Antigravity 多主题 | E02 | OKR-4 |
| **CAP-7** | 便携图片插入（`assets/`）与 PDF/HTML 导出 | E03 | OKR-1 |

## Epic map

### E01: MacBook Pro 绿色单文件极简双栏编辑器（V1 MVP）
- **Owns**: `CAP-1`, `CAP-2`, `CAP-3`, `CAP-4`, `CAP-5`
- **Delivers**: 面向受控 MacBook Pro 的单文件免安装离线 Markdown 编辑器，启动即进入唯一双栏工作区并自动新建/存盘 `.md` 文件。
- **Done when**: 用户本人可在受控 MacBook Pro（及 U 盘拷贝）上双击直接启动，验证双栏拖拽、常见 Markdown 实时渲染、路径缺失重设、自动存盘及「新建/打开历史文件」全部通过。
- **Moves**: `OKR-1`, `OKR-2`, `OKR-3`, `OKR-4`, `OKR-5`
- **Needs**: 无前置 Epic（首选第一个启动）。
- **Saved for this epic**:
  - 每次打开软件后显示一个空白的新文件，并按 `YYYYMMDD-HHMMSS.md` 规则自动命名存盘
  - 菜单栏需包含「新建 / 打开历史文件」并保持简洁
  - 记住存储路径的配置文件放在用户目录；启动时检测路径是否存在，缺失则提示重设

### E02: 写作效率与 Antigravity 视觉增强（V1.5）
- **Owns**: `CAP-6`
- **Delivers**: 为初学者与高频写作者提供 `/` 快捷语法命令面板、底部字数统计、双栏同步滚动及 Antigravity 风格多套 Theme 切换。
- **Done when**: 输入 `/` 可快速选择并插入常见语法（`#`、`##`、`###`、分隔符、待办事项等），底部字数实时更新，多主题切换无闪烁。
- **Moves**: `OKR-4`
- **Needs**: `E01` 提供的双栏工作区与用户目录配置持久化。
- **Saved for this epic**:
  - 支持多款 Theme 配色切换，参考 Antigravity 的风格
  - 输入 `/` 快速提醒并插入 `#`、`##`、`###`、分隔符、待办事项等用法
  - 底部状态栏实时显示字数；左右两栏同步滚动

### E03: Win10/11 跨平台与便携图片/导出扩展（V2）
- **Owns**: `CAP-1`, `CAP-3`, `CAP-7`
- **Delivers**: 适配受控 Windows 10/11 的单文件绿色版（含 Windows 默认路径推荐），并补齐便携图片插入与 PDF/HTML 导出能力。
- **Done when**: 在受控 Win10/11（无管理员权限、不写注册表）可双击运行，图片自动拷贝至同级 `assets/` 并正常渲染，PDF/HTML 导出格式正确。
- **Moves**: `OKR-1`, `OKR-3`
- **Needs**: `E01` 的核心编辑器与路径管理契约。
- **Saved for this epic**:
  - Windows 10 / Windows 11 分别给出默认文件存储位置供选择
  - 支持图片插入（自动拷贝至同级 `assets/` 目录保持绿色便携）
  - 支持导出 PDF 与 HTML 格式

## Deferred decisions and risks

| ID | 待定问题 / 决策 | 归属（Epic / 负责人） | 需拍板时机 |
| :--- | :--- | :--- | :--- |
| **OQ-1 — 默认存储路径** | Mac 与 Windows 各自推荐的默认存储文件夹具体路径（如 `~/Documents/MarkdownCat`） | E01 / Winston（架构师）& 产品所有者 | E01 架构/开发前 |
| **OQ-2 — 自动命名规则** | **已拍板**：采用时间戳 `YYYYMMDD-HHMMSS.md` 自动命名存盘 | E01 / 产品所有者（已确认） | 已在架构阶段拍板 |
| **OQ-3 — 单文件跨平台技术栈** | 兼顾 ≤20MB 体积、≤1s 冷启动、Mac V1 与 Win10/11 V2 的具体技术栈选型（如 Tauri vs 原生） | 架构设计 / Winston（`bmad-agent-architect`） | E01 开发前 |

- **全局风险与缓解**：
  - **企业受控机安全拦截风险（Gatekeeper / SmartScreen）**：即使不写注册表且免安装，未签名可执行文件在部分企业机上仍可能触发系统弹窗。缓解：在架构选型阶段优先评估原生签名/轻量化产物，并在开源发布说明中给出受控机最小权限运行指引。
  - **U 盘拔出/移动导致路径失效**：跨电脑使用 U 盘时盘符或绝对路径可能变化。缓解：由 `INV-4` 兜底，每次启动强制校验路径存在性并引导重设。
