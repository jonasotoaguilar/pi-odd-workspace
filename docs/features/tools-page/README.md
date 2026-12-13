---
title: Tools page
owner: jonasotoaguilar
sources:
  - extensions/tools.ts
  - lib/shared/modules.ts
verified: 94469e9
status: current
---

# Tools page

The `Tools` customize page this package owns. Three switches, `Worktrees+`, `Skills+` and `Comments+`, each drawn as one `Off  On` line from two
rows that share a `choice.setting`.

```ts
api.rows.register({
  id: "tools",
  page: { own: { id: "tools", title: "Tools" } },
  categoryPlacement: { after: { host: "Sections" } },
  rows: () => provider.rows(),   // lazy: rebuilt on every host build
});
```

`extensions/tools.ts` registers; `lib/shared/modules.ts` builds the rows and reads the switches. Each module declares its own default
(`defaultOn`): `Worktrees+` is On, `Skills+` and `Comments+` are Off. A stored boolean always wins; anything else falls back to the
default. A flip says so: every row declares `requiresReload`, and the shell API's own reminder carries the sentence.

## What each switch gates

| Switch | On | Off |
| --- | --- | --- |
| `Worktrees+` | `worktree_create`, `worktree_list`, `/warp`, the two worktree refusals and the `## ODD worktrees` rules | none of it |
| `Skills+` | The skill read guard, the whole-read rewrite and the skill triggers | none of it |
| `Comments+` | The `## Code comments` prompt block | no block |

Every switch is read ONCE, when its entry registers, from the handle's own document
(`gentle-shell/pi-odd-workspace.json`). See [Store](../store/README.md).

## Limits

- A change lands on the next load, never mid-session.
- The page is placed after the host's own `Sections` page through `categoryPlacement: { after: { host: "Sections" } }`, which the
  contract reads as a host anchor; the resolution is asserted in `tests/shared/modules-wiring.test.ts`.
