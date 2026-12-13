'use strict';
// T4, second half (odd-rail-section S1, S5, S6, S7, S9, S12, S13): the ODD rail
// section as the HOST sees it, through the fake host and the v2 contract's own registry
// (`renderSections`, the read the host performs on every frame).
//
// What this asserts, in the order the extension really does it:
// - The section is registered on the shell API with id `odd-worktree.odd-rail`, title
//   `ODD` and `placement: { after: "agents" }` (S1), and with `Worktrees+` OFF —
//   the corrected S7: registration is what gates the rail, never the module — and
//   with NO shell API nothing is registered at all (the shell API object is the only
//   gate).
// - The rows come from the grouped model scoped to the SESSION's registered
//   worktrees: one row per ODD name (S12), `meta` naming the copy the click opens
//   (S5), main's whole list when nothing is registered, and nothing from a
//   registered worktree whose delta is empty (S13).
// - A `write`/`edit` recorded by T8 reorders the touched ODD first and forces an
//   IMMEDIATE refresh — observable without any second draw, because the section's
//   own TTL keeps `lines()` from reading again (S9).
// - A click dispatches exactly ONE `/odd <path>` message through the one-shot
//   guard, a second click inside the guard window dispatches nothing, and running
//   the command releases the guard (S6).
// - `session_shutdown` disposes the section: the shell API's unregister runs and the
//   disposed section neither reads nor dispatches again.
//
// The git reads are observed through the module instance THIS load uses
// (`libModule('worktree/worktree-git.ts').runArgvAsync`), so the evidence is the argv and
// the checkout each read ran in, never a count the source could satisfy some
// other way.

const { test, describe, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');
const {
  LIB_DIR,
  expectedAgentTools,
  setModuleSwitches,
  shellRegistrations,
  stubbedSource,
  withGhPath,
} = require('../fixtures/load-extension.ts');
// The one host seam a repaint crosses: the contract's own handler, which is where `api.repaint`
// lands whatever entry asked for it.
const { setRepaintHandler } = require('pi-gentle-shell-api/contract');
// The host half's own state: a section with `defaultVisible: false` is drawn only while the user's
// toggle shows it, and `shell-bridge.ts` is what installs that reader in a session. A suite that means
// "the person switched the ODD card on" says so here.
const { installSectionVisibilityOverride, setSectionVisible } = require('pi-gentle-shell-api/bridge');

// The section's v2 id, bare: the registry keys it by `(owner, id)` and the owner is the handle's.
const RAIL_ID = 'odd-rail';
const SESSION_WORKTREE_CUSTOM_TYPE = 'gentle-pi.session-worktree/v1';

const scratch = [];
function track(dir) {
  scratch.push(dir);
  return dir;
}
after(() => {
  for (const dir of scratch) {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
});

function git(cwd, args) {
  const out = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (out.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${out.stderr}`);
  return out.stdout.trim();
}

// A repository whose `odd/tasks` holds two documents with deliberately distinct
// mtimes, so a frame can tell which order the rail drew them in.
function makeRepo() {
  const dir = fs.realpathSync(track(fs.mkdtempSync(path.join(os.tmpdir(), 'odd-rail-wiring-'))));
  git(dir, ['init', '-b', 'main']);
  git(dir, ['config', 'user.email', 'test@example.test']);
  git(dir, ['config', 'user.name', 'Test']);
  const tasks = path.join(dir, 'odd', 'tasks');
  fs.mkdirSync(tasks, { recursive: true });
  fs.writeFileSync(path.join(tasks, 'first.md'), '# body of first\n');
  fs.writeFileSync(path.join(tasks, 'second.md'), '# body of second\n');
  const now = Date.now() / 1000;
  fs.utimesSync(path.join(tasks, 'first.md'), now - 100, now - 100);
  fs.utimesSync(path.join(tasks, 'second.md'), now - 200, now - 200);
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-m', 'init']);
  return dir;
}

// The worktree directory the package owns (`<repo-parent>/<repo-name>-worktrees`),
// which is the one the grouped model treats as owned.
function addWorktree(repo, name) {
  const owned = path.join(path.dirname(repo), `${path.basename(repo)}-worktrees`);
  fs.mkdirSync(owned, { recursive: true });
  const root = path.join(owned, name);
  git(repo, ['worktree', 'add', '-b', `feat/${name}`, root, 'main']);
  return root;
}

function writeTask(root, name, body, secondsAgo = 0) {
  const tasks = path.join(root, 'odd', 'tasks');
  fs.mkdirSync(tasks, { recursive: true });
  const file = path.join(tasks, `${name}.md`);
  fs.writeFileSync(file, body);
  if (secondsAgo > 0) {
    const stamp = Date.now() / 1000 - secondsAgo;
    fs.utimesSync(file, stamp, stamp);
  }
  return file;
}

// One extension load per test, over the contract handle the entries declare themselves on. `modules`
// is the `modules` document the store holds before the load, so `{ worktrees: false }` is exactly the
// Worktrees+ switch a host would have.
let loads = 0;
async function load(options: any = {}) {
  const opts = options !== null && typeof options === 'object' ? options : {};
  setModuleSwitches(opts.modules);
  const repaints = [];
  setRepaintHandler(() => { repaints.push(1); });
  installSectionVisibilityOverride();
  setSectionVisible('pi-odd-workspace', RAIL_ID, true);
  return withGhPath('present', async () => {
    process.env.GENTLE_WORKTREE_LIB_DIR = LIB_DIR;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odd-rail-ext-'));
    try {
      const copy = path.join(dir, 'worktree.mts');
      fs.writeFileSync(copy, stubbedSource());
      loads += 1;
      const mod = await import(`${pathToFileURL(copy).href}?load=${loads}`);
      const commands = new Map();
      const tools = new Map();
      const hooks = [];
      const ready = [];
      const messages = [];
      const host: any = {
        registerCommand: (name, handler) => commands.set(name, handler),
        registerTool: (tool) => tools.set(tool.name, tool),
        registerMessageRenderer: () => {},
        registerEntryRenderer: () => {},
        appendEntry: () => {},
        sendUserMessage: (text, options) => { messages.push({ text, options }); },
        on: (event, handler) => { hooks.push([event, handler]); },
      };
      // A host without the event seam: the rail still registers, and the TTL stays
      // its only refresh.
      if (opts.noEvents !== true) {
        host.events = {
          on: (event, handler) => {
            if (opts.eventsOnThrows === true) throw new Error('no listeners on this host');
            ready.push({ event, handler });
          },
        };
      }
      mod.default(host);
      return { mod, host, repaints, commands, tools, hooks, ready, messages };
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
}

// The repaint seam belongs to the process, not to one load: a case's own handler is dropped when it
// ends, so the next case starts from "nobody is listening".
afterEach(() => setRepaintHandler(undefined));

/** The rail as the host reads it: the section that load registered, rendered for this frame. */
function sectionOf(ctx) {
  const sections = shellRegistrations().sections(ctx);
  return sections.find((section) => section.id === RAIL_ID) ?? null;
}

/** The rows the current frame draws, or none when the section is not registered any more. */
function rowsOf(ctx) {
  const section = sectionOf(ctx);
  return section === null ? [] : section.lines;
}

// The session the section reads. T4 (odd-rail-session-scope S2-S5): the rail draws
// only the ODDs the session is ASSOCIATED with, so the context carries an
// association; `associated` names are handed over as the persisted touch entries a
// real session has, which is the same evidence `associatedFromHistory` reads.
//
// `getEntries()` is the append-only list and `getBranch()` is the path the session is
// on, so a case can put a registration or a write on an abandoned branch. Both
// answer the same rows unless a case says otherwise.
function ctxFor(repo, registeredRoots = [], options: any = {}) {
  const opts = options !== null && typeof options === 'object' ? options : {};
  const registrations = opts.registeredInBranch === false
    ? []
    : registeredRoots.map((root) => ({
      type: 'custom',
      customType: SESSION_WORKTREE_CUSTOM_TYPE,
      data: { sessionId: 'thread-1', root, evidence: 'session:tool' },
    }));
  // The association as a real session HAS it: an `edit` the session made on the
  // document, with the successful result that vouches for it. It is history, not a
  // touch, so it decides WHICH rows exist and never their order (S9's ordering is
  // the live record's alone).
  const association = (Array.isArray(opts.associated) ? opts.associated : []).flatMap((name) => {
    const id = `call-${name}`;
    const target = path.join(repo, 'odd', 'tasks', `${name}.md`);
    return [
      {
        type: 'message',
        id: `assistant-${name}`,
        parentId: null,
        message: { role: 'assistant', content: [{ type: 'toolCall', id, name: 'edit', arguments: { path: target } }] },
      },
      {
        type: 'message',
        id: `result-${name}`,
        parentId: `assistant-${name}`,
        message: { role: 'toolResult', toolCallId: id, toolName: 'edit', isError: false, content: [] },
      },
    ];
  });
  const branch = [
    ...registrations,
    ...association,
    ...(Array.isArray(opts.branchEntries) ? opts.branchEntries : []),
  ];
  const entries = opts.registeredInBranch === false
    ? [
      ...registeredRoots.map((root) => ({
        type: 'custom',
        customType: SESSION_WORKTREE_CUSTOM_TYPE,
        data: { sessionId: 'thread-1', root, evidence: 'session:tool' },
      })),
      ...association,
      ...(Array.isArray(opts.entries) ? opts.entries : []),
    ]
    : [...branch, ...(Array.isArray(opts.entries) ? opts.entries : [])];
  return {
    cwd: repo,
    hasUI: true,
    mode: 'tui',
    sessionManager: {
      getSessionId: () => 'thread-1',
      getEntries: () => entries,
      getBranch: () => branch,
    },
    ui: { notify: () => {}, custom: undefined, select: undefined },
  };
}

// The session_start hook is what captures the ctx the section's `load` reads.
function startSession(loaded, ctx) {
  for (const [event, handler] of loaded.hooks) {
    if (event === 'session_start') handler({}, ctx);
  }
}

function shutdown(loaded, ctx) {
  for (const [event, handler] of loaded.hooks) {
    if (event === 'session_shutdown') handler({}, ctx);
  }
}

function noteWrite(loaded, ctx, file) {
  for (const [event, handler] of loaded.hooks) {
    if (event !== 'tool_result') continue;
    handler({ toolName: 'write', isError: false, input: { path: file } }, ctx);
  }
}

// The rows the rail drew, as the host reads them: label, right-hand meta. Every round is one FRAME —
// `renderSections` is the host's own read, so a fresh section object per frame is what it hands over.
async function waitForRows(ctx, count, budgetMs = 20_000) {
  const deadline = Date.now() + budgetMs;
  let rows = [];
  while (Date.now() < deadline) {
    rows = rowsOf(ctx);
    if (rows.length === count && rows.every((row) => row.label !== 'loading…')) return rows;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`timed out waiting for ${count} rows; last frame was ${JSON.stringify(rows.map((row) => row.label))}`);
}

// The same frame, twice: only a FORCED read can change it, because the section's
// own TTL (a minute) makes `lines()` schedule nothing.
async function offset(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

function observeGit(mod) {
  const gitLib = mod.libModule('worktree/worktree-git.ts');
  const real = gitLib.runArgvAsync;
  const calls = [];
  gitLib.runArgvAsync = (bin, argv, options) => {
    calls.push({ argv: [...argv], cwd: options && options.cwd });
    return real.call(gitLib, bin, argv, options);
  };
  return {
    calls,
    clear: () => { calls.length = 0; },
    listing: () => calls.filter((call) => call.argv.includes('worktree') && call.argv.includes('list')),
    restore: () => { gitLib.runArgvAsync = real; },
  };
}

describe('registration (S1, corrected S7)', () => {
  test('the rail is registered with Worktrees+ OFF, titled ODD, right after AGENTS', async () => {
    const loaded = await load({ modules: { worktrees: false } });
    const repo = makeRepo();
    const ctx = ctxFor(repo, []);
    const section = sectionOf(ctx);
    assert.ok(section, 'the ODD rail is a section of its own');
    assert.equal(section.title, 'ODD');
    assert.deepEqual(section.placement, { after: 'agents' });
    assert.equal(section.owner, shellRegistrations().owner, 'and it is this package\'s own contribution');
    // Corrected S7: the rail is not one of the Worktrees+ surfaces. With that
    // module off the worktree TOOLS are gone — and the rail is still there, so
    // nothing it registered read `oddModules.worktrees`.
    assert.deepEqual([...loaded.tools.keys()].sort(), expectedAgentTools([]),
      'Worktrees+ off registers no worktree tool');
    assert.ok(loaded.commands.has('odd'), 'and `/odd` is still the command a click dispatches');
  });
});

describe('the rows the rail draws (S5, S12, S13)', () => {
  test('main only when no worktree is registered, and one row per name with `main` as meta', async () => {
    const loaded = await load();
    const repo = makeRepo();
    const ctx = ctxFor(repo, [], { associated: ['first', 'second'] });
    startSession(loaded, ctx);
    const section = sectionOf(ctx);
    const rows = await waitForRows(ctx, 2);
    assert.deepEqual(rows.map((row) => [row.label, row.meta]), [['first', 'main'], ['second', 'main']],
      'newest first, each row naming the checkout the click opens');
    assert.equal(typeof rows[0].onClick, 'function', 'a row is clickable');
  });

  test('a registered worktree contributes its own delta, and the newest copy of a name is elected', async () => {
    const loaded = await load();
    const observed = observeGit(loaded.mod);
    try {
      const repo = makeRepo();
      const worktree = addWorktree(repo, 'wt-a');
      // Byte-identical copies: nothing of its own, so it contributes no row (S13).
      for (const name of ['first', 'second']) {
        writeTask(worktree, name, fs.readFileSync(path.join(repo, 'odd', 'tasks', `${name}.md`), 'utf8'), 300);
      }
      const ctx = ctxFor(repo, [worktree], { associated: ['first', 'second'] });
      startSession(loaded, ctx);
      const section = sectionOf(ctx);
      const mainOnly = await waitForRows(ctx, 2);
      assert.deepEqual(mainOnly.map((row) => row.meta), ['main', 'main'],
        'a registered worktree with no delta adds no row and no chrome');
      assert.ok(observed.listing().length > 0, 'the grouping ran, so the empty delta is a real answer');

      // Now the worktree works on one of main's ODDs and on one of its own.
      writeTask(worktree, 'second', '# body of second, changed here\n');
      writeTask(worktree, 'wt-only', '# body of wt-only\n');
      shutdown(loaded, ctx);
      // A fresh load for a fresh projection: the section is a new binding.
      const again = await load();
      const ctxAgain = ctxFor(repo, [worktree], { associated: ['first', 'second', 'wt-only'] });
      startSession(again, ctxAgain);
      const rows = await waitForRows(ctxAgain, 3);
      const byName = new Map(rows.map((row) => [row.label, row]));
      assert.equal(byName.get('second').meta, 'wt-a', 'the newest copy is the worktree’s');
      assert.equal(byName.get('wt-only').meta, 'wt-a', 'a worktree-only ODD is one row of its own');
      assert.equal(byName.get('first').meta, 'main');
      assert.equal(rows.length, 3, 'two main ODDs plus the worktree’s own, one row each');
      assert.ok(rows.some((row) => row.label === 'second' && row.meta === 'wt-a'));
    } finally {
      observed.restore();
    }
  });

  test('the body holds four rows and one inert `N more` line (S2)', async () => {
    const loaded = await load();
    const repo = makeRepo();
    for (const name of ['third', 'fourth', 'fifth', 'sixth']) {
      writeTask(repo, name, `# body of ${name}\n`, 400);
    }
    git(repo, ['add', '-A']);
    git(repo, ['commit', '-m', 'more']);
    const ctx = ctxFor(repo, [], { associated: ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'] });
    startSession(loaded, ctx);
    const section = sectionOf(ctx);
    const deadline = Date.now() + 20_000;
    let rows = [];
    while (Date.now() < deadline) {
      rows = rowsOf(ctx);
      if (rows.length === 5 && rows[0].label !== 'loading…') break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.equal(rows.length, 5, 'four ODDs and the elision line');
    assert.equal(rows[4].label, '2 more');
    assert.equal(rows[4].tone, 'dim');
    assert.equal('onClick' in rows[4], false, 'the elision row is inert: no click key at all, which is what the shell API accepts');
  });
});

describe('attribution and the click (S6, S9)', () => {
  test('a write recorded by T8 sends its ODD first and forces the refresh', async () => {
    const loaded = await load();
    const repo = makeRepo();
    const ctx = ctxFor(repo, [], { associated: ['first', 'second'] });
    startSession(loaded, ctx);
    const section = sectionOf(ctx);
    const before = await waitForRows(ctx, 2);
    assert.deepEqual(before.map((row) => row.label), ['first', 'second'], 'recency, untouched');

    // A `write` landing on `second.md`: the record moves it to the front and asks
    // for ONE refresh. Nothing here draws for it — the change must arrive through
    // the forced read, because `lines()` inside the TTL starts no read of its own.
    noteWrite(loaded, ctx, path.join(repo, 'odd', 'tasks', 'second.md'));
    const deadline = Date.now() + 20_000;
    let rows = rowsOf(ctx);
    while (Date.now() < deadline) {
      rows = rowsOf(ctx);
      if (rows[0] && rows[0].label === 'second') break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.deepEqual(rows.map((row) => row.label), ['second', 'first'],
      'the touched ODD is first; the order came from the forced refresh, not a draw');
    assert.ok(loaded.repaints.length > 0, 'the applied read repainted the rail');
  });

  test('a click dispatches ONE /odd message, a second click inside the guard dispatches nothing', async () => {
    const loaded = await load();
    const repo = makeRepo();
    const ctx = ctxFor(repo, [], { associated: ['first', 'second'] });
    startSession(loaded, ctx);
    const rows = await waitForRows(ctx, 2);
    const target = path.join(repo, 'odd', 'tasks', 'first.md');

    rows[0].onClick();
    rows[0].onClick();
    await offset(30);
    assert.deepEqual(loaded.messages.map((message) => message.text), [`/odd ${target}`],
      'exactly one dispatch, from the row the human clicked');
    assert.deepEqual(loaded.messages[0].options, { expandPromptTemplates: true },
      'dispatched as a prompt-template message, exactly like the issues rail');

    // Running the command releases the guard, so the next click is a new open.
    const pending = loaded.commands.get('odd').handler(target, ctx);
    pending.catch(() => {});
    try { await pending; } catch {}
    rows[0].onClick();
    await offset(30);
    assert.equal(loaded.messages.length, 2, 'the guard was released when the command ran');
    assert.equal(loaded.messages[1].text, `/odd ${target}`);
  });

  test('a path with a space round-trips through the click into the /odd target', async () => {
    const loaded = await load();
    const repo = makeRepo();
    const spaced = writeTask(repo, 'with space', '# body of with space\n');
    const ctx = ctxFor(repo, [], { associated: ['first', 'second', 'with space'] });
    startSession(loaded, ctx);
    const section = sectionOf(ctx);
    const deadline = Date.now() + 20_000;
    let rows = [];
    while (Date.now() < deadline) {
      rows = rowsOf(ctx);
      if (rows.length === 3 && rows[0].label !== 'loading…') break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    const row = rows.find((entry) => entry.label === 'with space');
    assert.ok(row, `the ODD whose name holds a space is a row: ${JSON.stringify(rows.map((r) => r.label))}`);
    row.onClick();
    await offset(30);
    assert.equal(loaded.messages.length, 1);
    const message = loaded.messages[0].text;
    // THE round-trip: the command the host runs receives the argument the same way
    // Pi hands a `/command <args>` message over — the rest of the line, verbatim.
    const args = message.startsWith('/odd ') ? message.slice('/odd '.length) : '';
    assert.equal(args, spaced, 'the absolute document path travels unchanged');
    const notify = [];
    const oddCtx = { ...ctxFor(repo, []), ui: { notify: (text) => { notify.push(text); } } };
    await loaded.commands.get('odd').handler(args, oddCtx);
    // The accepted answer is the viewer's own line (this host has no overlay); a
    // refused target answers the sentence every unknown argument has always got.
    assert.equal(notify.some((line) => /^Unknown option "/.test(line)), false,
      `the command accepted the spaced path instead of refusing it: ${JSON.stringify(notify)}`);
  });
});

// A host event the extension subscribed to, fired the way the host fires it.
function fireEvent(loaded, event) {
  const listeners = loaded.ready.filter((entry) => entry.event === event);
  for (const entry of listeners) entry.handler();
  return listeners.length;
}

// S13: a session boundary must not leave the previous session's rows on the rail
// until the one-minute TTL happens to expire.
describe('the rail follows its session (S13)', () => {
  test('a session_start drops the previous rows, so the next frame reloads', async () => {
    const loaded = await load();
    const repo = makeRepo();
    const ctx = ctxFor(repo, [], { associated: ['first', 'second', 'third'] });
    startSession(loaded, ctx);
    const section = sectionOf(ctx);
    const first = await waitForRows(ctx, 2);
    assert.deepEqual(first.map((row) => row.label), ['first', 'second']);

    // A document that exists only NOW: nothing but a reload can list it, because
    // the section's TTL makes `lines()` schedule nothing for another minute.
    writeTask(repo, 'third', '# body of third\n');
    startSession(loaded, ctx);
    const refreshed = await waitForRows(ctx, 3, 3000);
    assert.deepEqual(refreshed.map((row) => row.label), ['third', 'first', 'second'],
      'the new session reads the rail again instead of keeping the old rows');
  });

  test('a fired worktree-registration event forces a refresh', async () => {
    const loaded = await load();
    const repo = makeRepo();
    const ctx = ctxFor(repo, [], { associated: ['first', 'second', 'third'] });
    startSession(loaded, ctx);
    const section = sectionOf(ctx);
    await waitForRows(ctx, 2);

    writeTask(repo, 'third', '# body of third\n');
    assert.equal(fireEvent(loaded, 'gentle-pi:session-worktree-changed'), 1,
      'the extension listens for the host\u2019s worktree-registration event');
    const rows = await waitForRows(ctx, 3, 3000);
    assert.deepEqual(rows.map((row) => row.label), ['third', 'first', 'second'],
      'the event asks the section for one read');
  });

  test('a host without pi.events still registers the rail and draws its rows', async () => {
    const loaded = await load({ noEvents: true });
    const repo = makeRepo();
    const ctx = ctxFor(repo, [], { associated: ['first', 'second'] });
    startSession(loaded, ctx);
    const section = sectionOf(ctx);
    assert.ok(section, 'the rail registers on a host with no event seam');
    const rows = await waitForRows(ctx, 2);
    assert.deepEqual(rows.map((row) => [row.label, row.meta]), [['first', 'main'], ['second', 'main']],
      'and the TTL keeps it fresh on its own');
  });

  test('a host whose event seam throws still registers the rail', async () => {
    const loaded = await load({ eventsOnThrows: true });
    const repo = makeRepo();
    const ctx = ctxFor(repo, [], { associated: ['first', 'second'] });
    startSession(loaded, ctx);
    const section = sectionOf(ctx);
    assert.ok(section, 'a throwing listener registration costs only the listener');
    const rows = await waitForRows(ctx, 2);
    assert.deepEqual(rows.map((row) => row.label), ['first', 'second']);
  });
});

describe('teardown (S6, S9)', () => {
  test('session_shutdown disposes the section and stops it reading and dispatching', async () => {
    const loaded = await load();
    const observed = observeGit(loaded.mod);
    try {
      const repo = makeRepo();
      const ctx = ctxFor(repo, [], { associated: ['first', 'second'] });
      startSession(loaded, ctx);
      const section = sectionOf(ctx);
      const rows = await waitForRows(ctx, 2);
      shutdown(loaded, ctx);
      // The contract's own read: a disposed section is no longer in the registry, which is what the
      // disposer `sections.register` answered does.
      assert.equal(sectionOf(ctx), null, 'the shell API’s own unregister ran for the rail');

      observed.clear();
      rowsOf(ctx);
      rows[0].onClick();
      noteWrite(loaded, ctx, path.join(repo, 'odd', 'tasks', 'second.md'));
      await offset(40);
      assert.deepEqual(observed.calls, [], 'a disposed section starts no git read');
      assert.deepEqual(loaded.messages, [], 'and dispatches nothing');
    } finally {
      observed.restore();
    }
  });
});

test('T6 round 4: a failed worktree-list refresh never labels an unregistered checkout as main (S13)', async () => {
  const e = await load();
  const repo = makeRepo();
  const linked = addWorktree(repo, 'linked');
  writeTask(linked, 'linked-private', '# Never in session scope\n');
  const ctx = ctxFor(linked, [], { associated: ['first', 'second'] });
  startSession(e, ctx);
  const section = sectionOf(ctx);
  const gitLib = e.mod.libModule('worktree/worktree-git.ts');
  const real = gitLib.runArgvAsync;
  let failedRead;
  try {
    assert.deepEqual((await waitForRows(ctx, 2)).map(r => r.label), ['first', 'second']);
    gitLib.runArgvAsync = (bin, args, opts) => args.includes('worktree') && args.includes('list')
      ? (failedRead = real(bin, ['worktree', 'list', '--t6-invalid-option'], opts))
      : real(bin, args, opts);
    assert.equal(fireEvent(e, 'gentle-pi:session-worktree-changed'), 1);
    for (let i = 0; !failedRead && i < 200; i += 1) await offset(10);
    assert.ok(failedRead, 'the forced refresh reached its Git read');
    assert.notEqual((await failedRead).status, 0);
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(!(rowsOf(ctx)).some(r => r.label === 'linked-private'));
  } finally {
    gitLib.runArgvAsync = real;
    shutdown(e, ctx);
  }
});

// T4 (odd-rail-session-scope S1-S5): the rail is the SESSION's, drawn from the
// association rebuilt off the active branch. Everything below speaks only the host's
// language — the entries a session file holds and the rows the section paints.
describe('the rail is scoped to the session’s association (S1-S5)', () => {
  // One assistant `edit` toolCall and the toolResult that says whether it landed.
  // This is what an OLD session has instead of the persisted touch entry.
  function editHistory(repo, name, isError = false): any {
    const id = `call-${name}`;
    return [
      {
        type: 'message',
        id: `assistant-${name}`,
        parentId: null,
        message: {
          role: 'assistant',
          content: [{ type: 'toolCall', id, name: 'edit', arguments: { path: path.join(repo, 'odd', 'tasks', `${name}.md`) } }],
        },
      },
      {
        type: 'message',
        id: `result-${name}`,
        parentId: `assistant-${name}`,
        message: { role: 'toolResult', toolCallId: id, toolName: 'edit', isError, content: [] },
      },
    ];
  }
  const report = (text) => ({ type: 'custom_message', id: 'report', parentId: null, customType: 'gentle-agents.result', content: text, display: true });

  test('a NEW session draws the one dim line, not the four ODDs on disk (S1, S2)', async () => {
    const loaded = await load();
    const repo = makeRepo();
    // The disk holds two documents; the session is associated with none of them.
    const ctx = ctxFor(repo, []);
    startSession(loaded, ctx);
    const rows = await waitForRows(ctx, 1);
    assert.deepEqual(rows, [{ label: 'no ODD associated', tone: 'dim' }],
      'the same dim line the GITHUB section draws when it has nothing');
    assert.equal('onClick' in rows[0], false, 'and it is inert');
  });

  test('an OLD session’s successful edit draws its ODD, with no touch entry anywhere (S3)', async () => {
    const loaded = await load();
    const repo = makeRepo();
    const branch = editHistory(repo, 'second');
    assert.equal(branch.some((entry) => entry.customType === 'odd-worktree.odd-touch'), false,
      'the fixture really carries no persisted touch: the history is the only evidence');
    const ctx = ctxFor(repo, [], { branchEntries: branch });
    startSession(loaded, ctx);
    const rows = await waitForRows(ctx, 1);
    assert.deepEqual(rows.map((row) => [row.label, row.meta]), [['second', 'main']],
      'only the ODD that session worked on, not the one it never touched');
  });

  test('a FAILED write is not associated, so only the successful one draws (S3)', async () => {
    const loaded = await load();
    const repo = makeRepo();
    const ctx = ctxFor(repo, [], {
      branchEntries: [...editHistory(repo, 'first'), ...editHistory(repo, 'second', true)],
    });
    startSession(loaded, ctx);
    const rows = await waitForRows(ctx, 1);
    assert.deepEqual(rows.map((row) => row.label), ['first'], 'a write that never landed is no association');
  });

  test('an abandoned branch’s write is not associated: only the active branch counts (S3)', async () => {
    const loaded = await load();
    const repo = makeRepo();
    // The abandoned path still sits in the append-only list; the ACTIVE branch does
    // not contain it — that is the whole difference `getBranch()` makes.
    const ctx = ctxFor(repo, [], { branchEntries: [], entries: editHistory(repo, 'second') });
    startSession(loaded, ctx);
    const rows = await waitForRows(ctx, 1);
    assert.deepEqual(rows, [{ label: 'no ODD associated', tone: 'dim' }],
      'the branch the session is not on never claims an ODD');
  });

  test('a subagent’s report and its `Spec:` line associate their ODDs (S4)', async () => {
    const loaded = await load();
    const repo = makeRepo();
    writeTask(repo, 'third', '# body of third\n', 300);
    writeTask(repo, 'fourth', '# body of fourth\n', 400);
    const task = `Do the work.\n\nSpec: odd/tasks/fourth.md, T1, T2\n\n## Allowed edit surfaces\n- lib/x.js`;
    const branch = [
      report('status: completed\nfiles_changed:\n  - odd/tasks/third.md: the change\n'),
      {
        type: 'message',
        id: 'assistant-subagent',
        parentId: null,
        message: {
          role: 'assistant',
          content: [{ type: 'toolCall', id: 'call-subagent', name: 'subagent_run', arguments: { task } }],
        },
      },
      {
        type: 'message',
        id: 'result-subagent',
        parentId: 'assistant-subagent',
        message: { role: 'toolResult', toolCallId: 'call-subagent', toolName: 'subagent_run', isError: false, content: [] },
      },
    ];
    const ctx = ctxFor(repo, [], { branchEntries: branch });
    startSession(loaded, ctx);
    const rows = await waitForRows(ctx, 2);
    assert.deepEqual(rows.map((row) => row.label).sort(), ['fourth', 'third'],
      'the parent reads its own history: both the report and the task’s Spec line');
  });

  test('a RESUMED session restores its association from the branch (S3)', async () => {
    const loaded = await load();
    const repo = makeRepo();
    const touch = {
      type: 'custom',
      id: 'touch',
      parentId: null,
      customType: 'odd-worktree.odd-touch',
      data: { path: path.join(repo, 'odd', 'tasks', 'second.md'), at: 1000 },
    };
    const ctx = ctxFor(repo, [], { branchEntries: [touch] });
    startSession(loaded, { ...ctx, sessionManager: { ...ctx.sessionManager, getEntries: () => [] } });
    const rows = await waitForRows(ctx, 1);
    assert.deepEqual(rows.map((row) => row.label), ['second'],
      'resuming reads the branch, not the append-only list');
  });

  test('a persisted subagent result refreshes the rail without any draw or TTL wait (S4)', async () => {
    const loaded = await load();
    const repo = makeRepo();
    const branch = editHistory(repo, 'first');
    const ctx = ctxFor(repo, [], { branchEntries: branch });
    startSession(loaded, ctx);
    const section = sectionOf(ctx);
    const before = await waitForRows(ctx, 1);
    assert.deepEqual(before.map((row) => row.label), ['first']);

    // The subagent's ODD did not exist when the rail read: only a forced refresh
    // can show it, so the rows below prove the message_end hook asked for one.
    writeTask(repo, 'third', '# body of third\n');
    const later = [
      ...branch,
      report('files_changed:\n  - odd/tasks/third.md: done\n'),
    ];
    const laterCtx = ctxFor(repo, [], { branchEntries: later });
    for (const [event, handler] of loaded.hooks) {
      if (event !== 'message_end') continue;
      await handler({ message: { role: 'custom', customType: 'gentle-agents.result', content: 'x' } }, laterCtx);
    }
    const rows = await waitForRows(ctx, 2, 3000);
    assert.deepEqual(rows.map((row) => row.label), ['third', 'first'],
      'the report’s ODD appeared, which only a forced read can do');
  });

  test('a worktree registered only on an abandoned branch is out of scope (S5)', async () => {
    const loaded = await load();
    const repo = makeRepo();
    const worktree = addWorktree(repo, 'wt-abandoned');
    writeTask(worktree, 'abandoned-only', '# Never in this session’s scope\n');
    const ctx = ctxFor(repo, [worktree], {
      registeredInBranch: false,
      branchEntries: editHistory(repo, 'first'),
    });
    startSession(loaded, ctx);
    const rows = await waitForRows(ctx, 1);
    assert.deepEqual(rows.map((row) => row.label), ['first']);
    assert.equal(rows.some((row) => row.label === 'abandoned-only'), false,
      'a registration the session abandoned never keeps its documents in scope');
  });
});
