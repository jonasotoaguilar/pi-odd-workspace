---
title: Containers (C4 level 2)
owner: jonasotoaguilar
sources:
  - extensions/**
  - lib/**
  - package.json
verified: 650cd14
status: current
---

# Containers

There is no deployable: the containers are the nine entries, the shared `lib/`, and the one contract handle they all use.

```mermaid
flowchart LR
    subgraph pkg["pi-odd-workspace (published: dist + assets)"]
        wt["worktree"]
        wp["warp"]
        fl["files"]
        cm["comments"]
        od["odd"]
        id["identity"]
        tl["tools"]
        sk["skills"]
        br["shell-bridge"]
        shared["lib/shared<br/>lib/extension-support<br/>lib/cards<br/>lib/files<br/>lib/odd<br/>lib/worktree"]
    end
    handle["shell-contract.ts<br/><i>one handle</i>"]
    contract["pi-gentle-shell-api/contract"]
    store[("&lt;config home&gt;/gentle-shell/<br/>pi-odd-workspace.json")]
    wt --> shared
    wp --> shared
    fl --> shared
    od --> shared
    tl --> shared
    shared --> handle --> contract
    handle --> store
```

| Container | Responsibility | Code |
| --- | --- | --- |
| `extensions/*.ts` | One feature each; gates on the handle, registers its pieces | `extensions/` |
| `lib/extension-support` | Seams between entries: lib loading, process slots, host terminal | `lib/extension-support/` |
| `shell-bridge.ts` | Loads the bridge so the host paints the registrations; no feature of its own | `extensions/shell-bridge.ts` |
| `lib/shared` | Module switches, identity, comments prompt, diff and text helpers | `lib/shared/` |
| `lib/cards` | Card frame, content and style for the plugin's own tool cards | `lib/cards/` |
| `lib/worktree`, `lib/files`, `lib/odd`, `lib/skills` | The features' own models and views | same |
| `shell-contract.ts` | The only module naming the package and the owner; memoizes the handle | `lib/extension-support/shell-contract.ts` |

## Invariants

- An entry never imports another entry; shared behaviour lives in `lib/`.
- An entry never imports a local shell API: there is none.
- The handle is memoized, so every entry sees the same object identity.
