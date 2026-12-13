'use strict';
// The module switches: which of this package's optional halves a user
// wants. `Worktrees+` is everything worktree (the prompt text, the two tools,
// `/warp` and the worktree guards, the active-session guard included); `Skills+` is the two
// skill-read rules (the bash reader refusal and the whole-read rewrite of a skill's or an ODD's
// Markdown) and the skill-trigger reminders behind them; `Comments+` is the `## Code comments`
// prompt text of the primary session and of a `gentle-ai-worker` child.
// Everything else — issues, cards, `/odd`, `/files` — is transversal and has no switch here.
//
// One persisted document, through the shell API handle's own store (`api.store`, the
// `pi-odd-workspace` document): `modules` → `{ worktrees?: boolean, skills?: boolean, comments?: boolean }`.
// Each module declares its own DEFAULT (`defaultOn`), and a stored value always wins over it: a
// stored `false` turns `Worktrees+` off, and `Skills+` and `Comments+` stay out until someone stores
// `true` for them. A document that is missing, malformed or unreadable therefore leaves every module
// on its default — `Worktrees+` On, the other two Off. The extension reads it ONCE, when it
// registers: a change made on the `Tools` page lands on the next load, which is why every row
// declares `requiresReload` and lets the bridge say it.
//
// The rows are a plain v2 row provider (`api.rows.register`): two consecutive rows sharing
// one `choice.setting` make one `Off  On` line. Pure over the injected shell API and
// notifier; nothing here touches the host.

const { whichCommand } = require('./which-command.ts');

const MODULES_KEY = 'modules';
const CATEGORY = 'Tools';
/** The provider's id, bare: the v2 registry keys it by `(owner, id)` and the owner comes from the handle. */
const PROVIDER_ID = 'tools';

// The switches, in the order the page lists them. `setting` is the row name the shell API
// validates (one to three plain words, no structural mark: `+` is allowed). `defaultOn` is the value
// a module reads while the document holds nothing for it, and a stored boolean always wins over it;
// `needsCli` names the binary that switch requires.
//
// `sample` is the read-only picture `/gentle:customize` draws under the line, one per value: what the
// session wires with the module On and what it leaves out with it Off. Every row carries one, so a
// highlighted value never reads "No read-only sample for this choice".
interface ModuleSwitch {
  key: string;
  setting: string;
  defaultOn: boolean;
  needsCli?: string;
  hint: string;
  sample: { on: string; off: string };
}

const MODULES: readonly ModuleSwitch[] = Object.freeze([
  Object.freeze({
    key: 'worktrees',
    setting: 'Worktrees+',
    // On by default: this is the half the package is named after, and a user who never opens the
    // `Tools` page gets it. A stored `false` is what turns it off.
    defaultOn: true,
    hint: 'Worktree tools, /warp and the guards that keep edits in a worktree',
    sample: Object.freeze({
      on: 'On: worktree_create, worktree_list, /warp and the guards that keep every write in a worktree\napplies after /reload in a new session',
      off: 'Off: no worktree tools, /warp or write guards; the ODD worktree prompt text is left out\napplies after /reload in a new session',
    }),
  }),
  Object.freeze({
    key: 'skills',
    setting: 'Skills+',
    defaultOn: false,
    hint: 'Reads the skills a task names in full and guards the skill files',
    sample: Object.freeze({
      on: 'On: a skill or ODD Markdown is read whole, and a bash cat/sed of a skill file is refused in favour of read\napplies after /reload in a new session',
      off: 'Off: skill and ODD files are read as the model asks, and bash readers are left alone\napplies after /reload in a new session',
    }),
  }),
  Object.freeze({
    key: 'comments',
    setting: 'Comments+',
    defaultOn: false,
    hint: 'Adds the two comment rules to the primary session and to gentle-ai-worker',
    sample: Object.freeze({
      on: 'On: the two `## Code comments` rules ride the system prompt of the primary session and of a gentle-ai-worker child\napplies after /reload in a new session',
      off: 'Off: no `## Code comments` rules, and a comment is written as each session sees fit\napplies after /reload in a new session',
    }),
  }),
]);
const VALUES = Object.freeze([
  Object.freeze({ value: 'Off', on: false }),
  Object.freeze({ value: 'On', on: true }),
]);

/** The handle's own store surface, or `null` for an api that has none. */
function storeOf(api) {
  if (api === null || typeof api !== 'object') return null;
  const store = api.store;
  if (store === null || typeof store !== 'object') return null;
  if (typeof store.get !== 'function' || typeof store.set !== 'function') return null;
  return store;
}

function storedDocument(store) {
  const stored = store.get(MODULES_KEY, undefined);
  return stored !== null && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
}

/** `{ worktrees, skills, comments }`: the stored boolean when there is one, else the module's default. Never throws. */
function readModules(api) {
  const state = {};
  let stored = {};
  try {
    const store = storeOf(api);
    if (store !== null) stored = storedDocument(store);
  } catch {
    stored = {};
  }
  for (const { key, defaultOn } of MODULES) state[key] = typeof stored[key] === 'boolean' ? stored[key] : defaultOn;
  return state;
}

/** Persist one switch, keeping the other module and every other key. True when it wrote. Never throws. */
function writeModule(api, key, on) {
  try {
    if (!MODULES.some((module) => module.key === key)) return false;
    const store = storeOf(api);
    if (store === null) return false;
    store.set(MODULES_KEY, { ...storedDocument(store), [key]: on === true });
    return true;
  } catch {
    return false;
  }
}

/** Why a module could not be turned On: its CLI is not on PATH. One short line, like the reload one. */
function cliNotice(setting, cli) {
  return `${setting} needs the ${cli} CLI on PATH · install it first`;
}

/** A PATH walk that never runs the binary (`lib/shared/which-command.ts`), asked fresh each time it matters. */
function defaultHasCli(cli) {
  return whichCommand(cli, { env: process.env }) !== null;
}

/**
 * The row provider for the `Tools` page. `notify(text)` carries the one thing a switch itself has to
 * say (a refused On, when its CLI is missing) to the session's UI, `hasCli(cli)` is the PATH probe a
 * switch that declares `needsCli` asks (`lib/shared/which-command.ts` when it is not injected), and
 * `onChange(key, on)` is told after a switch was kept. A change to the value a module already has writes nothing and says
 * nothing, and a store that cannot write says nothing either.
 *
 * Every row declares `requiresReload: true` — a change lands on the next load, in a new session — so
 * the bridge, not this provider, shows the one reminder, once, after a value actually changed.
 *
 * `rows()` answers v2 rows: the page and its category come from the registration
 * (`api.rows.register`), so a row carries no `category` of its own.
 */
function moduleRowsProvider({ api, notify, hasCli, onChange }) {
  const cliPresent = (cli) => {
    try {
      return typeof hasCli === 'function' ? hasCli(cli) === true : defaultHasCli(cli);
    } catch {
      return false;
    }
  };
  const say = (text) => {
    try {
      if (typeof notify === 'function') notify(text);
    } catch {
      // A dead UI never fails the row.
    }
  };
  // What a switch wires beyond its own value. Runs only after the value was kept, and a failing
  // wiring never fails the row: a change lands on the next load anyway.
  const changed = async (key, on) => {
    try {
      if (typeof onChange === 'function') await onChange(key, on);
    } catch {
      // The switch is already saved.
    }
  };
  return {
    id: PROVIDER_ID,
    category: CATEGORY,
    rows() {
      const rows = [];
      for (const { key, setting, needsCli, hint, sample } of MODULES) {
        for (const { value, on } of VALUES) {
          rows.push({
            label: () => setting,
            choice: {
              setting,
              value,
              current: () => readModules(api)[key] === on,
              hint,
            },
            preview: () => ({ title: `Tools · ${setting}`, sample: on ? sample.on : sample.off }),
            // The value applies on the next load; the bridge's own reminder says so, once.
            requiresReload: true,
            action: async () => {
              if (readModules(api)[key] === on) return;
              if (on && needsCli !== undefined && !cliPresent(needsCli)) {
                say(cliNotice(setting, needsCli));
                return;
              }
              if (!writeModule(api, key, on)) return;
              await changed(key, on);
            },
          });
        }
      }
      return rows;
    },
  };
}

module.exports = {
  MODULES,
  CATEGORY,
  PROVIDER_ID,
  readModules,
  writeModule,
  cliNotice,
  moduleRowsProvider,
};
