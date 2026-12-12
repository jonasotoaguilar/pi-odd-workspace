---
title: System context (C4 level 1)
owner: jonasotoaguilar
sources:
  - extensions/**
  - lib/extension-support/shell-contract.ts
verified: 9a85942
status: current
---

# System context

Pi loads the seven entries. They describe what they add through `pi-gentle-shell-api`, and Gentle Shell paints it.

```mermaid
flowchart LR
    dev(["Developer"])
    pkg["<b>pi-odd-workspace</b><br/>seven entries"]
    api["pi-gentle-shell-api<br/>(published)"]
    shell["Gentle Shell<br/>(external)"]
    git["git<br/>(external)"]
    dev -->|"installs, switches halves"| shell
    shell -->|"loads"| pkg
    pkg -->|"declares owner, rows, sections, store"| api
    api -->|"registry read by the host"| shell
    pkg -->|"/warp, /files, worktree tools"| git
```

| Actor or system | Role | Integration | Owner |
| --- | --- | --- | --- |
| Developer | Works a task in a checkout | `/warp`, `/files`, `/odd`, `/identity` | — |
| Pi | Loads each entry as an independent module | `pi.extensions` in `package.json` | Pi |
| Gentle Shell | Reads the registry and paints | `pi-gentle-shell-api` v2 | Gentle-Programming |
| git | Checkouts, branches, worktree list | child process | — |
