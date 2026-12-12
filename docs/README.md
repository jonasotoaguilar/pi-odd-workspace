# pi-odd-workspace — documentation

`pi-odd-workspace` packages six work-in-a-checkout features for Pi as independent extensions, and talks to Gentle Shell only
through `pi-gentle-shell-api`.

## Start here

- [Product requirements](prd.md)
- [Glossary](glossary.md)
- [System context](architecture/c4-context.md) → [Containers](architecture/c4-containers.md)

## Features

| Feature | What it does |
| --- | --- |
| [tools-page](features/tools-page/README.md) | The `Tools` page: `Worktrees+` and `Comments+`, and the store behind them. |
| [odd-sidebar](features/odd-sidebar/README.md) | The ODD rail as a contract section, placed after `agents`. |
| [store](features/store/README.md) | One document per owner, and the read-once compatibility with the previous file. |

## Decisions

| ADR | Status | Decision |
| --- | --- | --- |
| [0001](adr/0001-one-package-seven-entries.md) | accepted | One package, seven entries, no core entry. |
| [0002](adr/0002-consume-shell-api-by-declaration.md) | accepted | Consume the shell API by declaring the owner once. |
| [0003](adr/0003-store-migration-read-once.md) | accepted | Read the previous store document once, never rewrite it. |

## Operations

[Release](operations/release.md) · [Known gaps](operations/known-gaps.md)

## Keeping this current

Every document lists the code it describes (`sources`) and the commit it was last checked at (`verified`).
