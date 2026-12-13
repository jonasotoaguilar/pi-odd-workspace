---
title: Product requirements
owner: jonasotoaguilar
sources:
  - extensions/**
  - lib/**
  - package.json
verified: 650cd14
status: current
---

# Product requirements

## Problem

Working a task in its own checkout needed six things at once — create the worktree, open it, browse its files, comment on it,
the ODD workflow that names it, and the agent's identity — and they shipped inside one large package with everything else.

A plugin that wants rows or a section in Gentle Shell also had to carry its own copy of the shell API, which is 17,941 lines it
does not own and cannot keep in step.

## Users

| User | Needs |
| --- | --- |
| Developer working a task | One worktree per task, and the tools to work inside it. |
| Developer running several plugins | Switches that turn halves off without uninstalling anything. |
| Plugin author | A published contract instead of a copied API. |

## Goals

1. Seven features and a bridge, nine entries, each loadable on its own (`extensions/*.ts`).
2. No local copy of the shell API: the published `pi-gentle-shell-api` is the only path (`lib/extension-support/shell-contract.ts`).
3. The `Tools` page has three switches. `Worktrees+` is On by default; `Skills+` and `Comments+` are Off by default, and a stored value always wins.
4. The ODD sidebar keeps its place after `agents`.
5. One store document, the contract's own: the retired bridge's `gentle-shell-bridge/odd-worktree.json` is not read, and a user
   upgrading from it re-picks their switches (see [ADR 0003](adr/0003-store-migration-read-once.md)).

## Non-goals

- Rendering bash, chat, jobs or prompt cards: that is a different package.
- CodeGraph, issues, media and the settings panel: they are different packages.
- Owning a core entry that wires every feature into one session.

## Success measures

TBD (owner: jonasotoaguilar). No number is invented here.

## Risks

| Risk | Mitigation |
| --- | --- |
| The contract cannot express a `diff` → `file` selection carry-over, and it has no `store.delete` | Recorded in [known gaps](operations/known-gaps.md). |
| The store path moved | Nothing reads the old document: a user upgrading from the bridge re-picks the switches and re-enters their name once, [ADR 0003](adr/0003-store-migration-read-once.md). |
| The suite is not green | It is: CI runs typecheck, build, test and the pack check on Node 22.x and 24.x, and [known gaps](operations/known-gaps.md) records what the suite cannot promise. |
