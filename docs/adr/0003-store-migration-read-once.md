---
title: 0003 — Read the previous store once
owner: jonasotoaguilar
sources:
  - lib/extension-support/shell-contract.ts
verified: 9a85942
status: current
---

# 0003. Read the previous store document once, never rewrite it

- **Status:** accepted
- **Date:** 2026-12-12
- **Deciders:** jonasotoaguilar
- **Affects:** the module switches, the identity name, the alert mode

## Context

The store path is decided by the contract: `<config home>/gentle-shell/<owner>.json`. The previous document lived at
`gentle-shell-bridge/odd-worktree.json`. A user who already turned `Worktrees+` on would lose that on upgrade.

## Decision

We will read the previous document **once per process**, and only for a key the new document does not have. Every write goes to
the new document; the old one is never created, rewritten or deleted.

## Alternatives considered

| Option | Why not |
| --- | --- |
| Copy the file at load | Two writers racing on the same data, and a downgrade finds a stale file. |
| Ignore the old document | A silent reset of every switch. |

## Consequences

- **Good:** upgrades are invisible to the user; a downgrade still works.
- **Bad:** a module-level cache holds a stale read for the life of the process; a process that edits the old file mid-session sees
  nothing until it restarts.
