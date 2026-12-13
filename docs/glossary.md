---
title: Glossary
owner: jonasotoaguilar
sources:
  - lib/extension-support/shell-contract.ts
  - docs/features
verified: 9a85942
status: current
---

# Glossary

| Term | Meaning |
| --- | --- |
| **Contract** | `pi-gentle-shell-api`, entry `./contract`. The published library this package speaks to. |
| **Entry** | One file in `extensions/`. Pi loads each as an independent module instance. |
| **Handle** | What `createShellApi({ owner, contract })` returns: `rows`, `sections`, `store`, `repaint()` and the design surfaces. |
| **Half** | A feature gated by a switch: `Worktrees+` (On by default), `Skills+` or `Comments+` (Off by default). |
| **Bridge** | `pi-gentle-shell-api/bridge`, loaded by `extensions/shell-bridge.ts`. The host half that paints what the other entries register. |
| **Owner** | The package identity, `pi-odd-workspace`. It names the store file and the registry key. |
| **Page** | A customize page. `Tools` is this package's; it is declared with `page.own`. |
| **Provider** | The lazy `rows(ctx)` function the host calls on every build. |
| **Switch** | A pair of rows sharing one `choice.setting`, drawn as one `Off  On` line. |
