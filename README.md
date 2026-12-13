# pi-odd-workspace

Worktree, files, comments, skills, ODD, identity and warp tools for [Pi](https://pi.dev), as nine independent extensions that talk
to Gentle Shell through one published contract.

A worktree per task, open it, browse its files, comment on it, and the workflow that governs it — plus one `Tools` page that
turns the optional halves on and off.

## Install

```sh
pi install npm:pi-odd-workspace
```

Requires Node `^22.19.0 || >=23.6.0` and `pi-gentle-shell-api@0.3.0`, which ships as the single runtime dependency.

## What it adds

| Surface | What you get |
| --- | --- |
| `/warp` | Create or close the checkout for a task, with the ODD name or without one. |
| `/files` | Browse and insert from the working tree. |
| `/odd` | The ODD listing, with its own sidebar section placed after `agents`. |
| `/identity` | Store the name the agent uses for itself; it rides the prompt. |
| Comments | The inline-comment rules for the primary session and for a worker child. |
| Skills | The skill read guard and the skill triggers, behind `Skills+`. |
| Tools page | `Worktrees+`, `Skills+` and `Comments+`, each `Off`/`On`, contributed through the contract. |
| Shell bridge | The entry that makes Gentle Shell paint the Tools page and the ODD section. Without it they are registered but never drawn. |

The `worktree_create` and `worktree_list` tools come with the `Worktrees+` half, and their cards follow the shell's own card style
(`neon` or `float`).

## What it does not do

- It draws no bash, chat, jobs or prompt cards: that design belongs to its own package.
- It ships no CodeGraph, no issues, no media and no settings panel.
- The agent's answer is never rendered as a card.

## Documentation

| You want | Read |
| --- | --- |
| Why the package exists | [`docs/prd.md`](docs/prd.md) |
| How it is built | [`docs/architecture/c4-containers.md`](docs/architecture/c4-containers.md) |
| The switches and their store | [`docs/features/tools-page/README.md`](docs/features/tools-page/README.md) |
| Cutting a release | [`docs/operations/release.md`](docs/operations/release.md) |
| Everything, indexed | [`docs/README.md`](docs/README.md) |

## Status

`0.2.0`. `npm test` is green: 2096 tests, 2095 passing and 1 skipped (the packed-package case that needs a host install). CI runs typecheck, build, test and the pack check on Node 22.x and 24.x.
[`docs/operations/known-gaps.md`](docs/operations/known-gaps.md) states what the package still cannot promise.
