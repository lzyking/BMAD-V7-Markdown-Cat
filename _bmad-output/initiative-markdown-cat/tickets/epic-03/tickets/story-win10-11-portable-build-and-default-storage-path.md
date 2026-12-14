---
id: 1
type: story
title: "Win10/11 绿色单文件适配与默认路径初始化"
parent: epic-03
covers:
  - E03-REQ-01
  - E03-REQ-02
  - E03-REQ-03
  - E03-REQ-13
  - E03-REQ-14
okrs:
  - OKR-1
  - OKR-3
invariants:
  - INV-1
  - INV-2
  - INV-3
  - INV-4
context:
  - _bmad-output/initiative-markdown-cat/tickets/epic-03/prd-epic-03/prd-epic-03.md
  - _bmad-output/initiative-markdown-cat/tickets/epic-03/arch-epic-03/arch-epic-03.md
  - _bmad-output/initiative-markdown-cat/tickets/epic-03/arch-epic-03/contract.md
  - _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md
after:
  - epic-01
refined: true
hitl: false
risk: medium
---

# Win10/11 绿色单文件适配与默认路径初始化

## Description

Authors on restricted Windows 10/11 launch the single `--no-bundle` `.exe` without admin rights or Registry writes, receive `%USERPROFILE%\Documents\MarkdownCat` as the default storage recommendation, and see an offline friendly notice if WebView2 Runtime is missing.

## Requirements

- **E03-REQ-01 — Windows portable execution:** On Windows 10 and Windows 11, the Host shall execute as a single portable executable without admin privileges or Registry writes; WebView2 `UserDataFolder` and `StorageConfig` shall follow a deterministic fallback chain within user-private local application data directories (never falling back to shared public Temp, read-only `.exe` directories, system-protected directories, or Windows Registry, and exiting cleanly with a native error notice if all fail), with `StorageConfig` persisted via atomic write (temp file + rename).
- **E03-REQ-02 — Windows default storage recommendation:** WHEN StorageConfig is missing, corrupted (invalid JSON), or points to an unwritable path on Windows, the Host shall resolve `%USERPROFILE%\Documents\MarkdownCat` (rejecting any UNC network paths or symlinks to prevent outbound SMB/NTLM requests), perform a non-destructive writability probe without leaving orphaned empty directories, and recommend it in the path dialog (falling back to a user-private app-data subdirectory or prompting if unwritable).
- **E03-REQ-03 — Missing WebView2 offline notice:** IF Windows 10 or Windows 11 lacks a usable (missing or corrupted) WebView2 Runtime at startup, THEN before creating any WebView window (and as a fallback on WebView environment initialization failure) the Host shall display an always-on-top native OS blocking offline error dialog (instructing the user to contact IT or install WebView2 Runtime offline) without relying on WebView, leave no partial windows or empty directories, and exit with a non-zero exit code without initiating outbound requests or triggering an online bootstrapper.
- **E03-REQ-13 (OKR-1) — Cross-platform portable verification:** At every release, the maintainer shall verify 100% installer-free offline launch on restricted MacBook Pro (including Gatekeeper quarantine handling) and non-admin Windows 10/11 machines per the release checklist.
- **E03-REQ-14 (OKR-3) — Portable binary size bound:** At every build, the release pipeline shall verify that the single portable executable size is at most `20 MiB` (`20,971,520 bytes`) for both the Windows `--no-bundle` `.exe` and the target-architecture macOS main binary.

## Invariants & Boundaries

- Binding invariants: `INV-1`, `INV-2`, `INV-3`, `INV-4`
- Must not bundle 150 MB+ WebView2 Fixed Runtime or write to Windows Registry (`AD-11`), must disable Tauri's online WebView2 downloader/bootstrapper in build configuration, and must disable WebView2 background networking/telemetry features.
- Single `.exe` build must statically link CRT and `WebView2Loader` and restrict DLL search order at startup to prevent same-directory DLL hijacking.
- WebView2 `UserDataFolder` must be explicitly configured to a stable user-private writable directory so launching from a read-only USB/shared folder never fails.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E03-REQ-01 | Double-click `--no-bundle` `.exe` from a read-only folder on restricted non-admin Win10/11 | Launches workspace with zero admin prompt, zero Registry writes, static CRT/loader (no adjacent DLL hijack), and `UserDataFolder` / atomic `StorageConfig` in user-private dir | Manual / Windows test |
| E03-REQ-02 | First run, corrupted `config.json`, unwritable `storage_dir`, or UNC `%USERPROFILE%` on Windows | Rust resolver rejects UNC/symlinks, probes non-destructively, and falls back to user-private dir if unwritable; path modal pre-fills valid recommendation | Rust unit test (path resolution & UNC rejection) + UI test (modal pre-fill) |
| E03-REQ-03 | Simulate missing or partially corrupted WebView2 Runtime on Win10/11 | Always-on-top native OS blocking offline dialog appears and exits with non-zero code, zero network calls, and no leftover windows/dirs; build config confirms online bootstrapper disabled | Rust unit test (mock init error) + build config check + clean/corrupted Win10 VM smoke test |
| E03-REQ-13, E03-REQ-14 | Release build artifact check | Windows `--no-bundle` `.exe` `<= 20,971,520 bytes` (`20 MiB`), macOS target-architecture main binary `<= 20,971,520 bytes` (`20 MiB`), and offline launch checklist passes | CI byte-size assertion script + release checklist |

Verify: Build with `tauri build --no-bundle`, confirm Windows `.exe` and macOS main binary sizes are `<= 20 MiB` (`20,971,520 bytes`) with online WebView2 downloader and background telemetry disabled and CRT/loader statically linked, verify UNC-safe `%USERPROFILE%\Documents\MarkdownCat` non-destructive probe and `UserDataFolder` fallback, and verify pre-WebView native offline error guard with non-zero exit.

## References

- parent — _bmad-output/initiative-markdown-cat/tickets/epic-03/epic-03.md, section Requirements
- prd — _bmad-output/initiative-markdown-cat/tickets/epic-03/prd-epic-03/prd-epic-03.md, section Journeys and flows
- architecture — _bmad-output/initiative-markdown-cat/tickets/epic-03/arch-epic-03/arch-epic-03.md, section Invariants and decisions
