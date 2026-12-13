// The skill-trigger state machine of the CURRENT session, behind ONE process-wide slot.
//
// `extensions/skills.ts` owns the machine — it builds it, reads it and writes it, and its own
// `session_shutdown` observation ends it — but the readers of the machine are OTHER entries' rules as
// well as its own, and Pi loads every entry with its own module instances, so a `let` in the skills
// entry would be invisible to them. The slot carries the one value they share — the machine of this
// session, or `null` — and nothing else; the machine itself is built, read and judged by the entry.
//
// Nothing here reaches `lib/`: the machine comes from `lib/skills/skill-triggers.ts`, which the
// entry loads through its own `libRequire` and hands in only as an opaque value.
import { processSlot } from "./process-slot.ts";

/** The one value two entries share: this session's machine, `null` until first use. */
export interface SkillTriggerSessionSlot {
  session: unknown;
}

export function skillTriggerSessionSlot(): SkillTriggerSessionSlot {
  return processSlot<SkillTriggerSessionSlot>("odd-worktree/skill-trigger-session/v1", () => ({ session: null }));
}
