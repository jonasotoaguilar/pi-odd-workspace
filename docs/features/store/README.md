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

Keys: `modules`, `identity`, `alerts`. Writes are atomic through `api.store.set`.

## Compatibility with the previous file

The package used to keep its document at `gentle-shell-bridge/odd-worktree.json`, written by `createStore('odd-worktree')`. The
adapter reads that file **once per process**, and only for a key the new document does not have. It is never created, never
rewritten and never deleted, so an upgrade keeps `Worktrees+`, `Comments+` and the stored name, and a downgrade still finds its
file. See [ADR 0003](../../adr/0003-store-migration-read-once.md).

## Limits

- `api.store` has no `delete`: clearing writes the cleared shape (`{ schema: 1, name: null }`).
