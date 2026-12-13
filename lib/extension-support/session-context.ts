// The session context the panel reads belong to, behind ONE process-wide slot.
//
// The `ctx` of the most recent `session_start` is the checkout a read runs in and the notifier a
// refusal speaks through: `/files` reads its checkout from it, the ODD rail reads its rows' one, and a
// surface that reports to the human reads its `ui` from it. The `session_start` handler writes it and
// the shutdown clears it.
//
// Pi loads every entry with its own module instances (jiti `moduleCache: false`), so a `let` in one
// entry is invisible to a reader another entry registers: it would render one checkout's rows under
// the cwd of a session nobody remembered. `processSlot` makes it one per process, and the entry that
// owns the session boundary (`extensions/odd.ts`) is the one that writes and clears it.
//
// Nothing here reaches `lib/`: this module is loaded OUTSIDE an entry's own import graph by the test
// fixture, so a `libRequire` in here would be a SECOND lib-seam instance whose first read purges the
// require cache the entry already bound.
import { processSlot } from "./process-slot.ts";

/** The one value two entries share: the latest session context, `null` before one starts. */
export interface SessionContextSeam {
  ctx: any;
}

export function sessionContextSeam(): SessionContextSeam {
  return processSlot<SessionContextSeam>("odd-worktree/session-context/v1", () => ({ ctx: null }));
}

/** The latest session's context, `null` before a session started or after one ended. */
export function sessionContext(): any {
  return sessionContextSeam().ctx;
}

/** What the `session_start` handler remembers, and what the shutdown clears with `null`. */
export function setSessionContext(ctx: any): void {
  sessionContextSeam().ctx = ctx;
}
