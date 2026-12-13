---
title: 0001 — One package, seven entries
owner: jonasotoaguilar
sources:
  - extensions/**
  - package.json
verified: 650cd14
status: current
---

# 0001. One package, seven entries

- **Status:** accepted
- **Date:** 2026-12-12
- **Deciders:** jonasotoaguilar
- **Affects:** the whole package

## Context

The features ship inside one large package with everything else, and a single core entry that wires every feature into one
session. Pi loads each entry as an independent module instance, so entries never share in-memory state.

## Decision

We will ship one package with seven entries — `worktree`, `warp`, `files`, `comments`, `odd`, `identity`, `tools` — and **no core
entry**. Shared behaviour lives in `lib/`, reached by a plain relative import; shared state, where needed, in a process slot.

> **Update (2026-12-12):** the package now has nine entries — `skills` and `shell-bridge` joined the seven. `shell-bridge` is the
> host half, not a feature: without an entry that loads `pi-gentle-shell-api/bridge`, nothing paints what the others register. It is
> still not a core: it composes nothing.

## Alternatives considered

| Option | Why not |
| --- | --- |
| One entry per feature, in separate packages | Seven release trains for one maintainer, and the features genuinely travel together. |
| Keep the core entry | It would re-introduce the composition everything else was split out of, and it needs every feature present to work. |

## Consequences

- **Good:** a feature can be dropped by removing one file; a failure in one entry does not stop the others.
- **Bad:** anything that composed across features has no owner. Each entry therefore owns the observations it needs — one host
  handler per event, running the pieces it registered in priority order (`lib/extension-support/process-slot.ts`) — and no fixed
  order across entries survives: the prompt blocks land in Pi's load order (see [known gaps](../operations/known-gaps.md)).
