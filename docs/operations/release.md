---
title: Release
owner: jonasotoaguilar
sources:
  - .github/workflows/release.yml
  - scripts/release-preflight
  - scripts/release-publish
  - scripts/release-verify
verified: 9a85942
status: current
---

# Release

Nothing publishes on its own. A release is a `vX.Y.Z` tag pushed by the owner; `release.yml` publishes through npm Trusted
Publishing (OIDC) with provenance and no stored credential.

```mermaid
flowchart LR
    tag["tag vX.Y.Z"] --> pre["preflight"]
    pre --> rel["release: npm publish --provenance, then GitHub Release"]
    rel --> ver["verify: npm view, tag commit"]
```

## Preflight refuses

A tag that is not `vX.Y.Z`, a version that disagrees with `package.json`, a `repository` that does not name the public repo, a
missing license, a runtime dependency set other than exactly `pi-gentle-shell-api` pinned, a tarball without `dist/extensions`, a
tarball carrying `tests/`, `scripts/`, `.github/` or `node_modules`, and CI not green on that commit.

## First publish is manual

npm cannot bootstrap a package through OIDC (`npm/cli#8544`). Publish the first version by hand with 2FA
(`npm publish --access public`, store no token), bind the trusted publisher to `release.yml` and the `release` environment right
after, and cut the next version within 2 days or the configuration expires.

## Rollback

A published version is immutable: fix forward. Re-running the same tag is safe because the publish step is idempotent.
