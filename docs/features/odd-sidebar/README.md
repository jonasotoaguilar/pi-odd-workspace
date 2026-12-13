---
title: ODD sidebar
owner: jonasotoaguilar
sources:
  - extensions/odd.ts
  - lib/odd/odd-rail-section.ts
verified: 650cd14
status: current
---

# ODD sidebar

The ODD listing as one sidebar section, registered through the contract:

```ts
api.sections.register({
  id: "odd-rail",
  title: "ODD",
  rowLabel: "odd",
  defaultVisible: false,
  placement: { after: "agents" },
  lines: (ctx) => ...,
  meta: (ctx) => ...,
});
```

The id is bare: the registry keys by `(owner, id)`, so the section appears as `pi-odd-workspace/odd-rail`.

## Lifecycle

- A `session_start` invalidates the snapshot so a resumed, forked or reloaded session reloads on the next frame.
- A `write`/`edit` on an `odd/tasks` document asks for one immediate refresh.
- `session_shutdown` tears the section down and drops the binding; a second mount replaces it.
