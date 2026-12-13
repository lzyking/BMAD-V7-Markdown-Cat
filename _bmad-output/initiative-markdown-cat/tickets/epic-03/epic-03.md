---
type: epic
title: "Win10/11 跨平台与便携图片/导出扩展（V2）"
parent: initiative-markdown-cat
covers:
  - CAP-1
  - CAP-3
  - CAP-7
okrs:
  - OKR-1
  - OKR-3
invariants:
  - INV-1
  - INV-2
  - INV-3
  - INV-4
  - INV-6
sources:
  - _bmad-output/initiative-markdown-cat/initiative-markdown-cat.md
  - _bmad-output/initiative-markdown-cat/prd-markdown-cat/prd-markdown-cat.md
companions:
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/DESIGN.md
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/EXPERIENCE.md
  - _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md
after:
  - epic-01
refined: false
risk: medium
---

# Win10/11 跨平台与便携图片/导出扩展（V2）

## Description

适配受控 Windows 10/11 的单文件绿色版（含 Windows 默认路径推荐），并补齐便携图片插入（自动拷贝至同级 `assets/`）与 PDF/HTML 导出能力。

## Outcome

Authors on restricted Windows 10/11 or MacBook Pro machines run the portable executable without admin rights, insert images stored in `./assets/`, and export self-contained PDF or HTML files.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | 受控免安装运行率 | 无开源单文件工具 | MacBook Pro 无管理员权限 100% 运行 | MacBook Pro + U 盘直拷即跑 100% 通过 | MacBook Pro 与 Win10/11 均 100% 免安装运行 | 实机双击启动测试（每次发版） | TBD |
| OKR-3 | 单文件体积 | N/A | ≤ 50 MB | ≤ 20 MB | ≤ 10 MB | 构建产物大小检查（每次构建） | TBD |

## Invariants

- **INV-1 — 纯绿色单文件交付：** The application shall execute as a single portable executable without an installer or administrator privileges.
- **INV-2 — 零系统注册表与受保护目录写入：** The application shall not write to the Windows Registry or OS-protected system directories.
- **INV-3 — 完全离线运行：** The application shall operate offline without initiating outbound network requests.
- **INV-4 — 用户目录配置与启动路径校验：** IF the active storage folder is missing at startup, THEN the application shall prompt for a new folder and save it.
- **INV-6 — 标准 Markdown 自动落盘：** The application shall automatically save created documents as standard `.md` files in the active storage folder.

## Done when

- Windows 10/11 `--no-bundle` single `.exe` runs offline with zero registry writes (`OKR-1`, `INV-1`, `INV-2`, `INV-3`) and ≤ 20 MB size (`OKR-3`).
- Inserted images copy into sibling `assets/` with `./assets/<filename>` links and render in the preview pane.
- PDF and self-contained HTML exports generate valid output files without external network dependencies.

## Boundaries

- Non-goal: Bundling 150 MB+ WebView2 Fixed Runtime or uploading images to cloud storage.
- Touch point: `%USERPROFILE%\.markdown-cat\config.json` and `./assets/` — extends `epic-01` `StorageConfig`.

## References

- parent — _bmad-output/initiative-markdown-cat/initiative-markdown-cat.md, section Capabilities
- prd — _bmad-output/initiative-markdown-cat/prd-markdown-cat/prd-markdown-cat.md, section Epic map
- design — _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/EXPERIENCE.md#key-flows
- architecture — _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md, section Capability map
