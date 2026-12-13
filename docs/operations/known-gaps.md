---
title: Known gaps
owner: jonasotoaguilar
sources:
  - tests/**
  - extensions/**
  - lib/extension-support/shell-contract.ts
verified: 650cd14
status: current
---

# Known gaps

Stated plainly, because a green badge that hides them would be worse.

## What the suite is

`npm test` is green: **2096 tests, 2095 passing, 0 failing, 1 skipped**. CI runs `npm run typecheck`,
`npm run build`, `npm test` and `npm run pack:check` on Node **22.x** and **24.x**, and both lines are green.
Nothing below is a failing family; it is what a green run does not cover.

The one skipped case is the second half of `tests/release/packed-package.test.ts`: it asks Pi's own
`discoverAndLoadExtensions` to load the extracted tarball, and `@earendil-works/pi-coding-agent` is a peer
dependency the host supplies, so neither this checkout nor a CI runner has one to resolve. The skip states
that instead of pretending the discovery path ran; the first half of the same file still packs the tarball,
extracts it and loads its entries with the fixture host.

## What the package no longer carries

Removing the retired bridge left the package with ONE store document and no compatibility reader. The consequences are real and
stated where they belong rather than in code:

| Gone | Where it is recorded |
| --- | --- |
| The one-time read of `gentle-shell-bridge/odd-worktree.json` | [ADR 0003](../adr/0003-store-migration-read-once.md), [Store](../features/store/README.md) |
| `lib/shared/alert-rows.ts`, `lib/bash/` (the CodeGraph/activity classifier) | The package ships only what an entry uses; the segmenter the skill guard needs lives in `lib/shared/shell-segments.ts` |

## Ordering the package cannot promise

The prompt blocks — the ODD worktrees rules, the `## Code comments` rules and the user's name — used to be appended by one core
entry in a fixed order. This package has no core ([ADR 0001](../adr/0001-one-package-seven-entries.md)), so each block's owner
registers its own `before_agent_start` observation: every block still lands exactly once, but the ORDER they land in is Pi's load
order. `tests/shared/prompt-blocks-ordering.test.ts` pins what survives and says what does not.

## Surfaces with no entry

These modules are exercised by their own suites and nothing in `extensions/` reads them:

| Module | What it would take |
| --- | --- |
| `lib/files/file-card.ts` and `lib/files/file-card-resolver.ts`, `lib/shared/diff-design.ts` | An entry that calls `registerFileCard`; today no entry does, so no live session draws the file card. |
| `lib/shared/alert-mode.ts`, `peak-schedule.ts`, `peak-labels.ts`, `peak-providers.ts` and `lib/extension-support/usage-alert.ts` | The `Alert` page and the peak rows above the editor have no entry; their rules keep their unit suites, the wiring is gone. |

Neither is a legacy name, and neither is deleted with the feature it belongs to, so they are reported here
instead.

## What the contract cannot express

| Lost | Consequence |
| --- | --- |
| The `diff` → `file` selection carry-over | In v2 the selection is host state; a plugin only reads it. |
| `store.delete` | Clearing writes the cleared shape instead of removing the key. |
