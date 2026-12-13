// The `## Code comments` block of the orchestrator prompt, as its own extension.
//
// Pi loads each entry as an INDEPENDENT module instance, in `readdirSync` order, so no two entries
// share in-memory module state and none may rely on having loaded first.
//
// It owns the observation its block rides: ONE `before_agent_start` handler that runs the pieces of
// the channel `odd-worktree/prompt/comments` (`lib/extension-support/process-slot.ts`). There is no
// core entry to keep that handler (ADR 0001), so each block's owner appends its own — which is also
// why the concatenation order of the blocks follows Pi's load order and no longer a fixed one.
// `Comments+` gates the block, and it is read ONCE, at registration, from the shell API's store — a
// change made on the `Tools` page lands on the next load, and a store that cannot be read keeps the
// group out.
import { libRequire } from "../lib/extension-support/lib-seam.ts";
import { registerPiece, runPieces } from "../lib/extension-support/process-slot.ts";
// The v2 shell API handle: the owner, the contract and the store are declared ONCE in
// `lib/extension-support/shell-contract.ts`, and every entry reads the same handle from it.
import { shellApi } from "../lib/extension-support/shell-contract.ts";

// The inline-comment rules ride the prompt's append-only channel, for the
// primary session and for a `gentle-ai-worker` child only (`assets/prompts/comments/code-comments.md`).
// `Comments+` is their only switch, so nothing here reads `ODD_WORKTREE_PROMPT`.
// The event is the host's `before_agent_start` and this entry reads nothing in it: the block behind
// `libRequire` owns the fields it looks at and appends its section to them.
function appendCommentsBlock(event: unknown) {
  try {
    libRequire("comments-prompt.js").appendCommentsSection(event);
  } catch {
    // The prompt block is best effort.
  }
}

// The group's registration: the piece, and the observation that runs it. The id is stable, so a
// `/reload` replaces its own piece instead of doubling it; the priority is the one this channel runs
// at.
function registerCommentsPieces(pi: CommentsHost) {
  registerPiece("odd-worktree/prompt/comments", {
    id: "comments-section",
    priority: 10,
    run: (event: unknown) => appendCommentsBlock(event),
  });
}

// The one thing this entry asks of the host: the observation that appends the block. A host without
// `on` keeps the piece registered and appends nothing, which is the same silence as a failed block.
interface CommentsHost {
  on?: (event: string, handler: (event: unknown) => unknown) => unknown;
}

export default function (pi: CommentsHost) {
  // The v2 handle is declared once, at load, over a process-wide registry: there is no publication to
  // wait for and no slot another plugin could have filled first.
  const api = shellApi();
  if (api === null) return;
  // `Comments+`: OFF until a stored `true`. A store that cannot be read keeps the group out.
  let modules;
  try {
    modules = libRequire("modules.js").readModules(api);
  } catch {
    modules = { comments: false };
  }
  if (!modules.comments) return;
  registerCommentsPieces(pi);
  if (typeof pi?.on !== "function") return;
  pi.on("before_agent_start", (event) => runPieces("odd-worktree/prompt/comments", [event]));
}
