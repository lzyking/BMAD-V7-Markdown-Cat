# Markdown Cat

Markdown Cat is a lightweight, portable, offline dual-pane Markdown editor built with [Tauri](https://tauri.app/), Rust, TypeScript, and CodeMirror 6.

## Features

- **Offline & Portable**: Single executable design with zero cloud dependency; all documents and assets are stored locally in your chosen workspace directory.
- **Dual-Pane Live Preview**: Side-by-side CodeMirror 6 editor and sanitized Markdown preview with synchronized scrolling and resizable split ratio.
- **Slash Commands & Rich Editing**: Quick `/` command menu for headings, lists, code blocks, quotes, tables, and local image insertion (`./assets/`).
- **Themes**: Multiple built-in editor and preview themes.
- **Export & Print**:
  - Self-contained HTML export with embedded local images.
  - Direct paginated PDF export (macOS `WKWebView` / Windows `WebView2`) and system print support.

## Development & Build

### Prerequisites

- Node.js 22+
- Rust stable toolchain
- Platform prerequisites for Tauri v2 (Xcode Command Line Tools on macOS; MSVC Build Tools + WebView2 on Windows)

### Commands

```bash
npm ci
npm test
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
npm run build:portable
```

## Privacy Policy

Markdown Cat runs completely offline on your local machine. It does **not** collect, track, store, or transmit any user documents, usage analytics, or personal data to external servers.

## Code Signing Policy

Free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

- **Maintainers & Approvers**: Repository owner (`@lzyking`) acts as the project maintainer and signing approver.
- **Build & Signing Integrity**: Release binaries are built exclusively via GitHub Actions on GitHub-hosted runners from public source commits in this repository (`lzyking/BMAD-V7-Markdown-Cat`), without manual local binary uploads.

## License

This project is licensed under the [MIT License](./LICENSE).
