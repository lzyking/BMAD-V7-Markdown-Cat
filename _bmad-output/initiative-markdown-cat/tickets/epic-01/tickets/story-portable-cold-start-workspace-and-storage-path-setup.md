---
id: 1
type: story
title: "Portable cold-start workspace and storage path setup"
parent: epic-01
covers:
  - E01-REQ-01
  - E01-REQ-02
  - E01-REQ-03
  - E01-REQ-04
  - E01-REQ-05
okrs:
  - OKR-1
  - OKR-2
  - OKR-3
invariants:
  - INV-1
  - INV-2
  - INV-3
  - INV-4
  - INV-5
context:
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/DESIGN.md
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/EXPERIENCE.md
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/mockups/obsidian-workspace.html
  - _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md
after: []
refined: true
hitl: false
risk: high
---

# Portable cold-start workspace and storage path setup

## Description

Scaffolds the Tauri v2 + TypeScript + Obsidian Studio (`--mc-*`) shell so non-admin macOS users launch offline in ≤ 1 s (`≤ 20 MB` bundle) and configure a valid storage folder in `~/.markdown-cat/config.json`.

## Requirements

- **E01-REQ-01 (OKR-1, OKR-3) — Portable offline bundle:** The Tauri Release build shall bundle all assets offline with `default-src 'self'` CSP under 20 MB.
- **E01-REQ-02 (OKR-2) — Zero-splash cold start:** WHEN launched on macOS, Host Core shall open the main dual-pane window within 1 second without a splash screen.
- **E01-REQ-03 — Storage config persistence:** Host Core shall read and preserve `~/.markdown-cat/config.json` with `~/Documents/MarkdownCat` as the default macOS folder.
- **E01-REQ-04 — Missing-path blocking modal:** IF `~/.markdown-cat/config.json` is absent or its folder is missing, THEN Workspace UI shall block editing until a valid folder is saved.
- **E01-REQ-05 — Unwritable folder rejection:** IF a selected storage folder lacks write permission, THEN the path modal shall display an error and stay open.

## Invariants & Boundaries

- Binding invariants: `INV-1` (single portable executable), `INV-2` (zero registry or protected directory writes), `INV-3` (fully offline), `INV-4` (startup missing-path prompt), `INV-5` (single dual-pane window).
- Must not change: Unknown JSON fields in `~/.markdown-cat/config.json` must be preserved on write (`epic-02` / `epic-03` compatibility).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E01-REQ-01 | `tauri build` Release output | `.app` size ≤ 20 MB; zero outbound network calls | Bundle size check & CSP inspection |
| E01-REQ-02 | Double-click `.app` on macOS | Main dual-pane window ready in ≤ 1 s without splash | Rust `main` → ready telemetry hook |
| E01-REQ-03 | Fresh launch with no `config.json` | Modal pre-fills `~/Documents/MarkdownCat`; confirm writes `config.json` | Integration test & file inspection |
| E01-REQ-04 | Delete configured folder, relaunch | Blocking path modal opens before editing is enabled | Negative startup test |
| E01-REQ-05 | Select read-only directory | Modal shows permission error and stays open | Negative permission test |

Verify: Copy the built `.app` to a USB drive or non-admin macOS folder, launch without `config.json`, reject a read-only folder, save `~/Documents/MarkdownCat`, and confirm cold start ≤ 1 s and bundle ≤ 20 MB.

## References

- parent — _bmad-output/initiative-markdown-cat/tickets/epic-01/epic-01.md, section Requirements
- design — _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/DESIGN.md, section Colors
- design — _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/EXPERIENCE.md#state-patterns
- design — _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/EXPERIENCE.md#key-flows
- design — _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/mockups/obsidian-workspace.html
- architecture — _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md, section Invariants and decisions

## Notes

- High risk: Bundle size (`OKR-3 ≤ 20 MB`) and cold start (`OKR-2 ≤ 1 s`) gate all downstream work; verify Release build telemetry on first green run.
