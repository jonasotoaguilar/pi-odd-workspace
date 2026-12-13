---
title: Release
owner: jonasotoaguilar
sources:
  - .github/workflows/release.yml
  - .github/workflows/pr-checks.yml
  - scripts/release-preflight
  - scripts/release-publish
  - scripts/release-verify
verified: 94469e9
status: current
---

# Release

A release is a `vX.Y.Z` tag pushed by the owner; `release.yml` publishes through npm Trusted Publishing (OIDC)
with provenance and no stored credential. `.github/workflows/pr-checks.yml` guards the pull request that carries
the version bump: its branch must match `type/description` and its title must be a Conventional Commit.

```mermaid
flowchart LR
    tag["tag vX.Y.Z"] --> pre["preflight"]
    pre --> rel["release: npm publish --provenance, then GitHub Release"]
    rel --> ver["verify: npm view, tag commit"]
```

## What the three jobs do

`preflight` checks out the exact tag with its tags, then runs `scripts/release-preflight`: it proves the tag
agrees with the package and that the artifact is clean, and it runs the package's own gate on that commit
(`npm ci`, `npm run typecheck`, `npm run build`, `npm test`) before it looks at CI.

`release` holds the `release` environment (the protected one the npm trusted publisher binds to) and the
job's `id-token: write`. It installs Node 22 and a current npm (trusted publishing needs npm >= 11.5.1), then:

- `npm view <name>@<version>` already answers: publishing is skipped and the release continues, because npm
  cannot republish;
- otherwise `npm publish --access public --provenance`, which fails loudly when no trusted publisher is bound
  to this workflow filename and environment;
- `scripts/release-publish` creates the GitHub Release for the tag with generated notes
  (`--verify-tag`), and leaves an existing release alone.

`verify` reads the registry from outside the publish job and fails unless `npm view <name>@<version>` answers
with that version, `dist-tags.latest` points at it, the GitHub Release exists and the tag's commit is the
commit that was released.

## Preflight refuses

A tag that is not `vX.Y.Z`, a version that disagrees with `package.json`, a `repository` that does not name the
public repo case-sensitively, a missing license, a runtime dependency set other than exactly
`{"pi-gentle-shell-api":"0.3.0"}` (one entry, pinned), a tarball that lists no `dist/` file, a tarball carrying
`reference/`, `odd/`, `docs/`, `tests/` or `scripts/`, or CI that is not green on that exact commit (no run at
all counts as not green).

## The first publish was manual

npm cannot bootstrap a package through OIDC (`npm/cli#8544`), so a package's first version goes out by hand with
2FA (`npm publish --access public`, no token stored), and the trusted publisher is bound to `release.yml` and the
`release` environment right after. `0.1.0` is that bootstrap version and carries no provenance. npm expires a
trusted-publisher configuration that has not completed its first successful publish, so the next tag has to be
cut within 2 days of binding it; from then on every version publishes from the tag with provenance.

## Rollback

A published version is immutable: fix forward. Re-running the same tag is safe because the publish step is idempotent.
