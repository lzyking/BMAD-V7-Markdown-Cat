<p align="center">
  <img src="./src-tauri/icons/128x128@2x.png" width="96" height="96" alt="Markdown Cat Icon" />
</p>

<h1 align="center">Markdown Cat</h1>

<p align="center">
  <strong>Portable, zero-install, offline dual-pane Markdown editor for Windows &amp; macOS</strong><br/>
  <sub>纯绿色单文件 · 完全离线 · 双栏实时预览 · 支持本地图片与 PDF/HTML 导出</sub>
</p>

<p align="center">
  <a href="https://github.com/lzyking/BMAD-V7-Markdown-Cat/releases"><img src="https://img.shields.io/github/v/release/lzyking/BMAD-V7-Markdown-Cat?style=flat-square" alt="Latest Release" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg?style=flat-square" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/platform-Windows%2010%2F11%20%7C%20macOS-lightgrey?style=flat-square" alt="Platforms" />
</p>

---

## Preview / 界面预览

<p align="center">
  <img src="./docs/assets/markdown-cat-workspace.png" alt="Markdown Cat Dual-Pane Workspace" width="900" />
</p>

---

## Features / 核心功能

- **Zero-Install & Completely Offline / 纯绿色单文件 · 完全离线**
  - Single portable executable (`~3 MB` on Windows & macOS) — double-click to run with no installer, no administrator privileges, no Windows Registry writes, and zero outbound network requests.
  - 单文件绿色免安装运行，不写系统注册表、不依赖云端服务，拷贝到 U 盘或受控企业电脑即可直接使用。

- **Dual-Pane Live Editor / 双栏实时编辑与同步滚动**
  - Left-hand **CodeMirror 6** editor + right-hand sanitized **Markdown** preview with draggable split ratio (`25%`–`75%`), synchronized scrolling, and automatic atomic saving (`.md`).
  - 左侧 CodeMirror 6 编辑器 + 右侧安全渲染预览，支持分栏比例拖拽、双栏同步滚动以及停笔自动原子存盘。

- **Slash Command Palette / `/` 快捷语法面板**
  - Type `/` anywhere at the start of a line or after whitespace to quickly insert headings, lists, task checkboxes, code blocks, quotes, tables, or local images.
  - 输入 `/` 即可呼出快捷语法命令面板，键盘上下选择或点击插入常用 Markdown 结构与本地图片。

- **Portable Local Images / 便携本地图片（`./assets/`）**
  - Insert images via `/` command, clipboard paste, or drag-and-drop. Images are automatically validated, sanitized (including SVG sanitization), and stored in `./assets/` alongside your `.md` files.
  - 支持文件选择、剪贴板粘贴与拖拽插图，自动安全校验并保存到工作目录 `./assets/`，方便整文件夹打包迁移。

- **Multiple Themes & Status Bar / 多套主题与字数统计**
  - Switch seamlessly between built-in themes (e.g., Obsidian Studio, Midnight Graphite, Paper Light) and monitor real-time word/character counts in the bottom status bar.
  - 内置多套深浅色主题一键切换，底部状态栏实时显示字数、字符数、分栏比例与存储路径。

- **Self-Contained HTML & Paginated PDF Export / HTML 与分页 PDF 直接导出**
  - **Export HTML**: Generates a standalone `.html` file with local `./assets/` images embedded as base64 data URIs.
  - **Export PDF**: Silent, direct paginated PDF export using native `WKWebView` (macOS) and `WebView2 PrintToPdf` (Windows 10/11), plus standalone system **Print** support.
  - **导出 HTML** 自动内联本地图片为单文件；**导出 PDF** 支持 macOS 与 Windows 原生静默分页另存为，另提供顶部「打印」功能。

---

## Quick Start / 快速使用

1. Download the latest portable archive from [Releases](https://github.com/lzyking/BMAD-V7-Markdown-Cat/releases):
   - **Windows 10/11 (x64)**: `markdown-cat-v1.0.0-windows-portable.zip` (extract and run `markdown-cat.exe`)
   - **macOS**: `markdown-cat-v1.0.0-macos-portable.zip` (extract and run `markdown-cat`)
2. On first launch, choose or confirm your local workspace folder (default: `~/Documents/MarkdownCat` on macOS or `%USERPROFILE%\Documents\MarkdownCat` on Windows).
   - **macOS First-Launch Note (Gatekeeper)**: Since the portable `.app` is ad-hoc signed without an Apple Developer ID, Apple Silicon macOS may show *"Markdown Cat.app is damaged and can't be opened"* or *"Apple cannot check it for malicious software"* after downloading from a browser (`com.apple.quarantine`). Run the following command once in Terminal, then double-click to open:
     ```bash
     xattr -cr ~/Downloads/"Markdown Cat.app"
     ```
   - **macOS 首次运行提示**：由于便携版 `.app` 未经过 Apple Developer ID 签名公证，从浏览器下载后在 Apple Silicon Mac 上首次双击可能会提示「已损坏，无法打开」或「无法验证……」（这是系统网络隔离标记 `com.apple.quarantine` 导致，并非文件真的损坏）。在终端执行上方 `xattr -cr ~/Downloads/"Markdown Cat.app"` 即可直接双击打开。
3. Start writing immediately — new files are auto-named (`YYYYMMDD-HHMMSS.md`) and auto-saved.

---

## Development & Build / 开发与构建

### Prerequisites

- Node.js 22+
- Rust stable toolchain
- Tauri v2 system prerequisites (Xcode Command Line Tools on macOS; MSVC Build Tools + WebView2 on Windows)

### Commands

```bash
npm ci
npm test
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
npm run build:portable
```

---

## Privacy Policy

Markdown Cat runs completely offline on your local machine. It does **not** collect, track, store, or transmit any user documents, usage analytics, or personal data to external servers.

## Code Signing Policy

Free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/) (when enabled).

- **Maintainers & Approvers**: Repository owner (`@lzyking`) acts as the project maintainer and signing approver.
- **Build & Signing Integrity**: Release binaries are built exclusively via GitHub Actions on GitHub-hosted runners from public source commits in this repository (`lzyking/BMAD-V7-Markdown-Cat`), without manual local binary uploads.

## License

This project is licensed under the [MIT License](./LICENSE).
