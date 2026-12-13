import { shellApi } from "../lib/extension-support/shell-contract.ts";
// The `Tools` page this package owns: the `Worktrees+`, `Skills+` and `Comments+` switches.
//
// The rows are contributed to the shell API's v2 registry (`api.rows.register`), on a page this entry
// declares with them, so the page is not this package's private panel: a host reads the registry and
// forwards it to its own customize surface. The switches themselves persist through the same handle's
// store, because a switch outlives a reload and a contribution does not.
//
// `pi-gentle-shell-api` is a real dependency, required at load: it is ESM published with declarations,
// and this package's Node floor (>= 22.19) can require it. The owner, the contract and the handle
// itself live in `lib/extension-support/shell-contract.ts`, which every entry imports, so no entry
// names the package or the owner twice.
import { libRequire } from "../lib/extension-support/lib-seam.ts";

/** The provider's page: the category a host paints the three switches under. */
const PAGE_ID = "tools";
const PAGE_TITLE = "Tools";
interface NotifyingPi {
  ui?: { notify?: (text: string, level?: string) => void };
}

/** One sentence to the user, and a UI that throws is never a failed switch. */
function notifierFor(pi: unknown): (text: string) => void {
  const ui = (pi as NotifyingPi | undefined)?.ui;
  return (text: string) => {
    try {
      if (typeof ui?.notify === "function") ui.notify(text);
    } catch {
      // A dead UI never fails the row.
    }
  };
}

export default function (pi: unknown) {
  // The v2 handle is declared once, at load: without it there is nothing to contribute to.
  const api = shellApi();
  if (api === null) return;
  try {
    const modules = libRequire("modules.js");
    const provider = modules.moduleRowsProvider({
      api,
      notify: notifierFor(pi),
      // A switch's extra wiring belongs to the group that owns it, and the two groups here read
      // their own value at load: there is nothing to run on a flip.
      onChange: () => {},
    });
    api.rows.register({
      id: provider.id,
      page: { own: { id: PAGE_ID, title: PAGE_TITLE } },
      // Between the host's `Sections` and `Keymaps` pages. Needs a library that accepts a host-page
      // anchor (`after: { host }`); the 0.1.0 contract refuses it as `invalid-placement`.
      categoryPlacement: { after: { host: "Sections" } },
      // A v2 provider is a FUNCTION the host calls once per build, never a list built once: every
      // field the host re-reads per paint (`label`, `preview`, `choice.current`) is a function on the
      // row, and the provider itself re-reads the switches from the store on each build.
      rows: () => provider.rows(),
    });
  } catch {
    // The page is optional: a store that cannot be read or a contract that refuses the payload
    // leaves the three switches where they were.
  }
}
