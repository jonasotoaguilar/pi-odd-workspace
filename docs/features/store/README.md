---
title: Store
owner: jonasotoaguilar
sources:
  - lib/extension-support/shell-contract.ts
  - lib/shared/modules.ts
  - lib/shared/user-identity.ts
verified: 9a85942
status: current
---

# Store

One document per owner, written by the contract handle:

```
<config home>/gentle-shell/pi-odd-workspace.json
{ "schemaVersion": 1, "values": { "modules": { "worktrees": true }, "identity": { "schema": 1, "name": "Jona" } } }
```

Keys: `modules`, `identity`. Writes are atomic through `api.store.set`.

## The previous bridge's document

The retired bridge kept its document at `gentle-shell-bridge/odd-worktree.json`, written by
`createStore('odd-worktree')` from the v1 shell api. **This package does not read it.** Nothing is created, rewritten or
deleted at that path either: the file is simply not part of this package any more.

The port into the v2 contract carried a one-time reader for the old document, used only for a key the new one did not
hold. That reader is gone (see [ADR 0003](../../adr/0003-store-migration-read-once.md)), so:

| What the old bridge held | What this package reads after the upgrade |
| --- | --- |
| `modules: { worktrees: false }` | the declared default: `Worktrees+` **On** |
| `modules: { comments: true }` | the declared default: `Comments+` **Off** |
| `identity: { name: "Jona" }` | no stored name: prompts head with `"You"` again |

The cost is exact and one-time: a user who upgrades from the bridge re-picks the switches on the `Tools` page and, if they had
stored one, re-enters their name with `/identity <name>`. Nothing else changes — the document's own keys, the store path and
the write path are the contract's, and this package writes there as it always did.

## Limits

- `api.store` has no `delete`: clearing writes the cleared shape (`{ schema: 1, name: null }`).
