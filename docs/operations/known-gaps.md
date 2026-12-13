---
title: Known gaps
owner: jonasotoaguilar
sources:
  - tests/**
  - lib/shared/alert-rows.ts
  - lib/extension-support/shell-contract.ts
verified: 9a85942
status: current
---

# Known gaps

Stated plainly, because a green badge that hides them would be worse.

## The suite is not green

`npm test` at this commit: 2143 tests, 2023 passing, 114 failing, 6 skipped. The failures are pre-existing and in two families:

| Family | What it does | Why it cannot pass here |
| --- | --- | --- |
| v1 fakes (`modules-wiring`, `odd-rail-wiring`, `opencode-usage-*`, `prompt-blocks-ordering`, `usage-ordering`, `skill-read-full`, `user-identity`) | Mount the removed local API object in the slot and call `createStore`, `registerSection`, `requestRepaint` | That API no longer exists in this package |
| Composition (`worktree-guard`, `worktree-write-guard`, `warp-busy-guard`, `worktree-tools`, `commands`) | Count the hooks the core entry wired | There is no core entry, by [ADR 0001](../adr/0001-one-package-seven-entries.md) |

Re-pointing them needs an assertion at least as strong as the original; lowering the number would hide a real regression.

## What the contract cannot express

| Lost | Consequence |
| --- | --- |
| `categoryPlacement: { after: 'Sections' }` | The `Tools` page falls to the end of the customize list. |
| The `diff` → `file` selection carry-over | In v2 the selection is host state; a plugin only reads it. |
| `store.delete` | Clearing writes the cleared shape instead of removing the key. |

## Not ported

`lib/shared/alert-rows.ts` still builds v1 rows and no entry imports it. Either port it or delete it.
