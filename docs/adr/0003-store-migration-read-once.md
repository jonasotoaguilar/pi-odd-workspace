---
title: 0003 — The previous store document is never read
owner: jonasotoaguilar
sources:
  - lib/extension-support/shell-contract.ts
verified: 9a85942
status: current
---

# 0003. The previous store document is never read

- **Status:** accepted (supersedes the read-once fallback of the same decision, removed 2026-12-13)
- **Date:** 2026-12-12
- **Deciders:** jonasotoaguilar
- **Affects:** the module switches, the identity name

## Context

The store path is decided by the contract: `<config home>/gentle-shell/<owner>.json`. The retired bridge kept its document
per plugin id under `gentle-shell-bridge/<plugin id>.json` — for this package, `gentle-shell-bridge/odd-worktree.json` — and
wrote it through the v1 shell api's `createStore('odd-worktree')`.

## Decision

We read and write ONE document: the contract's own, `gentle-shell/pi-odd-workspace.json`. The bridge's file is **not read**.

The port into the v2 contract initially shipped a reader for the old document, used once per process and only for a key the
new document did not have. It has been removed: the package declares itself on the current library and reads nothing that
belongs to the retired bridge, so no branch of the store can answer from a file this package no longer owns.

## What that costs

A user who upgrades from the bridge starts from the declared defaults, because their stored values live in a file this build
never opens:

| Stored on the bridge | After the upgrade |
| --- | --- |
| `modules.worktrees: false` | `Worktrees+` is On (its default) until the user turns it off again |
| `modules.comments: true` | `Comments+` is Off (its default) until the user turns it on again |
| `identity.name` | no name: prompts head with `"You"` until `/identity <name>` |

It is one re-pick on the `Tools` page and one command, once, and nothing else in the package changes: the writes, the keys
and the store path are the contract's.

## Alternatives considered

| Option | Why not |
| --- | --- |
| Copy the file at load | Two writers racing on the same data, and a downgrade finds a stale file. |
| Read the old document once, as the port did | It keeps a retired bridge's file in the load path and its format in the code — the one thing this package's migration to the current library was meant to end. |
| Ignore the old document | Chosen. The cost is one re-pick, stated above. |

## Consequences

- **Good:** the package reads exactly one document, under one owner, in the format the contract defines; nothing in the store
  path can come from a bridge that is not installed.
- **Bad:** the switches and the stored name of a user coming from the bridge are not carried over, and a downgrade no longer
  finds a synchronised file — the two builds keep separate documents, as they always did for every key the user did not move.
