// The one place this package declares itself to the shell API.
//
// `pi-gentle-shell-api/contract` is the published v2 contract: `createShellApi` hands back ONE frozen
// handle per owner over a process-wide registry, the store is ONE file per owner, and every surface
// is a function the host calls (`rows.register`, `sections.register`, `toolDesigns.register`, …). The
// entries import THIS module and never the package itself, so the owner is declared once, no entry
// can drift to another copy of the contract, and the v1 entry (`.` — `contribute`, `<owner>.<name>`
// ids, first-wins) stays unreachable on purpose.
//
// This package reads and writes ONE document: the contract's own,
// `<config home>/gentle-shell/pi-odd-workspace.json`. The retired bridge's document
// (`gentle-shell-bridge/odd-worktree.json`, one file per plugin id under the v1 shell api) is not
// read at all: [ADR 0003](../../docs/adr/0003-store-migration-read-once.md) records why the one-time
// fallback the port into v2 carried has been removed and what it costs a user upgrading from that
// bridge — a stored switch falls back to its declared default. The old file is never read, never
// written, never created and never deleted.
import { createShellApi } from "pi-gentle-shell-api/contract";
import type { ShellApi } from "pi-gentle-shell-api/contract";

/** The owner every registration and the store file are built from. */
export const SHELL_OWNER = "pi-odd-workspace";
/** The contract this package is written against. `createShellApi` throws on anything else. */
export const SHELL_CONTRACT = 2;

/** The one handle this load declared. A second evaluation creates a second handle over the same state. */
let handle: ShellApi | null = null;

/**
 * The shell API handle this package registers on, or `null` when the contract refuses this build.
 *
 * The SAME object is returned on every call, so a caller may compare identity (`api === previous`) to
 * tell a second mount from a republished one, exactly as it compared the published v1 object.
 */
export function shellApi(): ShellApi | null {
  try {
    if (handle === null) handle = createShellApi({ owner: SHELL_OWNER, contract: SHELL_CONTRACT });
    return handle;
  } catch {
    return null;
  }
}
