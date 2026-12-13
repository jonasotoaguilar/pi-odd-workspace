---
title: 0002 — Declare the owner once
owner: jonasotoaguilar
sources:
  - lib/extension-support/shell-contract.ts
  - extensions/**
verified: 650cd14
status: current
---

# 0002. Consume the shell API by declaring the owner once

- **Status:** accepted
- **Date:** 2026-12-12
- **Deciders:** jonasotoaguilar
- **Affects:** every entry, and the store

## Context

The package carried a local copy of the shell API: 40 files, 17,941 lines it does not own, with no way to keep it in step. The
published contract keys every registration by the pair `(owner, id)`, and the owner comes from a declaration instead of being
prefixed into each id by hand.

## Decision

We will declare the plugin once — `createShellApi({ owner: "pi-odd-workspace", contract: 2 })` — inside
`lib/extension-support/shell-contract.ts`, memoize the handle, and have every entry use it. Ids stay bare. The local copy is
deleted.

## Alternatives considered

| Option | Why not |
| --- | --- |
| Keep the local copy | It drifts from the contract and every plugin pays for the copy. |
| One `createShellApi` call per entry | Seven identities for one plugin, and the owner would be repeated in every file. |

## Consequences

- **Good:** one place names the package; the store path follows the owner automatically; the package no longer ships a foreign API.
- **Bad:** the contract decides what can be expressed, and it cannot express three things the old API could — see
  [known gaps](../operations/known-gaps.md).
