---
title: Tools page
owner: jonasotoaguilar
sources:
  - extensions/tools.ts
  - lib/shared/modules.ts
verified: 9a85942
status: current
---

# Tools page

The `Tools` customize page this package owns. Three switches, `Worktrees+`, `Skills+` and `Comments+`, each drawn as one `Off  On` line from two
rows that share a `choice.setting`.

```ts
api.rows.register({
  id: "tools",
  name: "Tools",
  page: { own: { id: "tools", title: "Tools" } },
  rows: () => provider.rows(),   // lazy: rebuilt on every host build
});
```

`extensions/tools.ts` registers; `lib/shared/modules.ts` builds the rows and reads the switches. Each module declares its own default
(`defaultOn`): `Worktrees+` is On, `Skills+` and `Comments+` are Off. A stored boolean always wins; anything else falls back to the
default. A flip says so: `<switch> On · run /reload and start a new session to apply`.

## What each switch gates

| Switch | On | Off |
| --- | --- | --- |
| `Worktrees+` | `worktree_create`, `worktree_list`, `/warp`, and the guards that keep writes in a worktree | none of it |
| `Skills+` | The skill read guard and the skill triggers | none of it |
| `Comments+` | The `## Code comments` prompt block | no block |

## Limits

- The page asked for `{ after: 'Sections' }` before the move; the v2 contract only anchors on pages with an owner, so it falls to
  the end. See [known gaps](../../operations/known-gaps.md).
- A change lands on the next load, never mid-session.
