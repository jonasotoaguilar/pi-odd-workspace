// The one place this package declares itself to the shell API.
//
// `pi-gentle-shell-api/contract` is the published v2 contract: `createShellApi` hands back ONE frozen
// handle per owner over a process-wide registry, the store is ONE file per owner, and every surface
// is a function the host calls (`rows.register`, `sections.register`, `toolDesigns.register`, …). The
// entries import THIS module and never the package itself, so the owner is declared once, no entry
// can drift to another copy of the contract, and the v1 entry (`.` — `contribute`, `<owner>.<name>`
// ids, first-wins) stays unreachable on purpose.
//
// The handle is also where the ONE migration this package carried into v2 lives. The old shell api
// kept a document per PLUGIN ID under `<config home>/gentle-shell-bridge/<plugin id>.json`; v2 keeps
// one document per OWNER under `<config home>/gentle-shell/<owner>.json`, and this package's records
// moved from `odd-worktree` to `pi-odd-workspace` with it. The stored KEYS are unchanged
// (`modules`, `identity`, `alerts`), so the store below reads the old file ONCE and answers from it
// only for a key the new document does not hold yet: an existing user keeps `Worktrees+`, `Comments+`
// and their name, and the first write of a key lands in the new document and wins from then on. The
// old file is never written, never deleted and never even created.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createShellApi } from "pi-gentle-shell-api/contract";
import type { ShellApi, StoreProblem, StoreSurface } from "pi-gentle-shell-api/contract";

/** The owner every registration and the store file are built from. */
export const SHELL_OWNER = "pi-odd-workspace";
/** The contract this package is written against. `createShellApi` throws on anything else. */
export const SHELL_CONTRACT = 2;

/** The directory the v1 shell api owned inside the config home: one file per plugin id. */
const LEGACY_STORE_DIRECTORY = "gentle-shell-bridge";
/** The plugin id every one of this package's v1 documents was stored under. */
const LEGACY_STORE_ID = "odd-worktree";
/** The env var `GENTLE_PI_CONFIG_HOME` the v1 shell api resolved its config home from. */
const CONFIG_HOME_ENV = "GENTLE_PI_CONFIG_HOME";

/** The one handle this load declared. A second evaluation creates a second handle over the same state. */
let handle: ShellApi | null = null;
/** The handle as the rest of the package reads it: the same object every call, store migration included. */
let published: ShellApi | null = null;

function baseHandle(): ShellApi {
  if (handle === null) handle = createShellApi({ owner: SHELL_OWNER, contract: SHELL_CONTRACT });
  return handle;
}

/**
 * The shell API handle this package registers on, or `null` when the contract refuses this build.
 *
 * The SAME object is returned on every call, so a caller may compare identity (`api === previous`) to
 * tell a second mount from a republished one, exactly as it compared the published v1 object.
 */
export function shellApi(): ShellApi | null {
  if (published !== null) return published;
  try {
    const base = baseHandle();
    published = { ...base, store: migratedStore(base.store) };
    return published;
  } catch {
    return null;
  }
}

/** Marks "the new document holds no such key", which a stored `undefined` is not. */
const ABSENT: unique symbol = Symbol("pi-odd-workspace.store.absent");

/**
 * The owner's store, with the v1 document read once as its fallback.
 *
 * A key the owner's own document holds is answered from it and never from the old file; a key only
 * the old file holds is answered from memory, and every write goes to the new document. So the first
 * switch a user flips supersedes the old value on its own, and nothing else has to be rewritten.
 */
function migratedStore(store: StoreSurface): StoreSurface {
  return {
    owner: store.owner,
    path: store.path,
    get<T>(key: string, fallback: T): T {
      const own = store.get<T | typeof ABSENT>(key, ABSENT);
      if (own !== ABSENT) return own as T;
      const legacy = legacyValues();
      return Object.hasOwn(legacy, key) ? (legacy[key] as T) : fallback;
    },
    set(key: string, value: unknown): void {
      store.set(key, value);
    },
    problems(): readonly StoreProblem[] {
      return store.problems();
    },
  };
}

/** The old document's `values`, read once per process, or `{}` for a file that is missing or unusable. */
let legacyValuesCache: Record<string, unknown> | null = null;

function legacyValues(): Record<string, unknown> {
  if (legacyValuesCache !== null) return legacyValuesCache;
  legacyValuesCache = {};
  try {
    const parsed: unknown = JSON.parse(readFileSync(legacyStorePath(), "utf8"));
    const document = parsed !== null && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
    // The same envelope the new store reads: only a `schemaVersion: 1` document with a `values` object
    // is a document this package wrote, and anything else carries nothing over.
    if (document === null || document.schemaVersion !== 1) return legacyValuesCache;
    const values = document.values;
    if (values === null || typeof values !== "object" || Array.isArray(values)) return legacyValuesCache;
    legacyValuesCache = values as Record<string, unknown>;
  } catch {
    // No old document is the ordinary case: a first run, or a user who never had one.
  }
  return legacyValuesCache;
}

/** The old file this package's records lived in, resolved the way the v1 shell api resolved its own. */
function legacyStorePath(): string {
  const configured = process.env[CONFIG_HOME_ENV];
  const home = homedir();
  // Only the empty string counts as unset (v1's own rule), `~` is the user's home, and a relative
  // value resolves against the working directory.
  const configHome = configured === undefined || configured === ""
    ? resolve(home, ".pi", "gentle-ai")
    : resolve(process.cwd(), expandTilde(configured, home));
  return join(configHome, LEGACY_STORE_DIRECTORY, `${LEGACY_STORE_ID}.json`);
}

function expandTilde(value: string, home: string): string {
  if (value === "~") return home;
  if (value.startsWith("~/")) return join(home, value.slice(2));
  return value;
}
