'use strict';
// S1/S3 (modular-tools): the three module switches, `Worktrees+`, `Skills+` and `Comments+`. The
// module reads and writes one persisted document through the shell API handle's store and builds the
// `Tools` page's rows. It is pure over the injected shell API, so nothing here loads the extension.
//
// A change lands on the next load, and the ROW says so (`requiresReload: true`): the bridge's own
// reminder carries that sentence, so the plugin says nothing itself.
//
// Each module declares its own default and a stored value always wins: nothing stored leaves
// `Worktrees+` On (the half the package is named after) and `Skills+` / `Comments+` Off, and a stored
// `false` for `Worktrees+` is what turns it off.
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const modules = require('../../lib/shared/modules.ts');

// The owner whose document the handle's store is, as `pi-gentle-shell-api/contract` resolves it.
const OWNER = 'pi-odd-workspace';

// A shell API whose `store` keeps one in-memory document, exactly like the handle's own file: `get`
// answers the fallback only for a key the document does not hold, and there is no `delete`.
function fakeShellApi(initial = {}) {
  const files = new Map<string, any>(Object.entries(initial));
  const writes = [];
  const store: any = {
    get: (key, fallback) => (files.get(OWNER)?.[key] !== undefined ? files.get(OWNER)[key] : fallback),
    set: (key, value) => {
      files.set(OWNER, { ...(files.get(OWNER) ?? {}), [key]: value });
      writes.push([OWNER, key, value]);
    },
  };
  return { api: { store }, files, writes };
}

/** A store that cannot read, or cannot write: both must leave the switches on their defaults and never throw. */
const brokenStore = () => ({ store: { get: (_key, fallback) => fallback, set: () => { throw new Error('disk'); } } });

// The defaults: `Worktrees+` On, `Skills+` and `Comments+` Off.
const DEFAULTS = { worktrees: true, skills: false, comments: false };

describe('reading the switches', () => {
  test('with an empty store, Worktrees+ reads On and Skills+ and Comments+ read Off', () => {
    assert.deepEqual(modules.readModules(fakeShellApi().api), DEFAULTS);
    assert.deepEqual(modules.readModules(fakeShellApi({ [OWNER]: {} }).api), DEFAULTS, 'the document holds no `modules` key');
    assert.deepEqual(modules.readModules(fakeShellApi({ [OWNER]: { modules: {} } }).api), DEFAULTS, 'the document holds no switch');
  });

  test('a malformed document leaves every module on its default', () => {
    const bad = [null, 42, 'on', [], { worktrees: 1 }, { skills: 'yes' }, { comments: 1 }, { comments: null }, { skills: {} }];
    for (const document of bad) {
      const { api } = fakeShellApi({ [OWNER]: { modules: document } });
      assert.deepEqual(modules.readModules(api), DEFAULTS, JSON.stringify(document));
    }
  });

  test('a stored false for worktrees wins over its On default', () => {
    const worktreesOff = fakeShellApi({ [OWNER]: { modules: { worktrees: false } } });
    assert.deepEqual(modules.readModules(worktreesOff.api), { ...DEFAULTS, worktrees: false });
  });

  test('a stored true switches exactly that module on, and one key leaves the others alone', () => {
    const all = fakeShellApi({ [OWNER]: { modules: { worktrees: true, skills: true, comments: true } } });
    assert.deepEqual(modules.readModules(all.api), { worktrees: true, skills: true, comments: true });
    const skills = fakeShellApi({ [OWNER]: { modules: { skills: true } } });
    assert.deepEqual(modules.readModules(skills.api), { ...DEFAULTS, skills: true });
    const comments = fakeShellApi({ [OWNER]: { modules: { comments: true } } });
    assert.deepEqual(modules.readModules(comments.api), { ...DEFAULTS, comments: true });
    const off = fakeShellApi({ [OWNER]: { modules: { worktrees: false, skills: true } } });
    assert.deepEqual(modules.readModules(off.api), { worktrees: false, skills: true, comments: false });
  });

  test('no shell API, no store and a throwing store all read as the defaults and never throw', () => {
    for (const api of [null, undefined, {}, 42, brokenStore(), { store: 'nope' }]) {
      assert.deepEqual(modules.readModules(api), DEFAULTS, String(api));
    }
    const throwing = { store: { get: () => { throw new Error('disk'); }, set: () => {} } };
    assert.deepEqual(modules.readModules(throwing), DEFAULTS);
  });
});

describe('writing a switch', () => {
  test('writes one key and keeps the other modules and every other key of the document', () => {
    const shellApi = fakeShellApi({ [OWNER]: { modules: { worktrees: true }, other: 1 } });
    assert.equal(modules.writeModule(shellApi.api, 'worktrees', false), true);
    assert.deepEqual(shellApi.files.get(OWNER), { modules: { worktrees: false }, other: 1 });
    const fresh = fakeShellApi({ [OWNER]: { other: 1 } });
    assert.equal(modules.writeModule(fresh.api, 'comments', true), true);
    assert.deepEqual(fresh.files.get(OWNER), { other: 1, modules: { comments: true } });
  });

  test('every switch round-trips through the store, `Skills+` included', () => {
    for (const key of ['worktrees', 'skills', 'comments']) {
      for (const on of [true, false]) {
        const shellApi = fakeShellApi();
        assert.equal(modules.writeModule(shellApi.api, key, on), true, `${key} ${on}`);
        assert.equal(modules.readModules(shellApi.api)[key], on, `${key} ${on}`);
        assert.deepEqual(shellApi.files.get(OWNER), { modules: { [key]: on } }, `${key} ${on}: one key only`);
      }
    }
  });

  test('a failing store or an unknown module writes nothing and reports false', () => {
    assert.equal(modules.writeModule(brokenStore(), 'worktrees', true), false);
    const shellApi = fakeShellApi();
    assert.equal(modules.writeModule(shellApi.api, 'nope', true), false);
    assert.deepEqual(shellApi.writes, []);
  });
});

describe('the Tools page rows', () => {
  const rowsOf = (shellApi, notices = [], cli = true) => modules.moduleRowsProvider({
    api: shellApi.api,
    notify: (text) => notices.push(text),
    hasCodegraphCli: () => cli,
  }).rows({});

  test('every value carries a preview with its own sample, so the menu never says "No read-only sample"', () => {
    const rows = rowsOf(fakeShellApi());
    assert.equal(rows.length, 6);
    for (const row of rows) {
      assert.equal(typeof row.preview, 'function', `${row.choice.setting} ${row.choice.value}`);
      const preview = row.preview();
      assert.equal(preview.title, `Tools · ${row.choice.setting}`);
      assert.match(preview.sample, new RegExp(`^${row.choice.value}: `, 'u'), 'the sample opens with its own value');
      assert.match(preview.sample, /\/reload/u, 'and says when it applies');
    }
    const samples = new Set(rows.map((row) => row.preview().sample));
    assert.equal(samples.size, 6, 'six values, six different samples');
  });

  test('one provider on the `Tools` page, three Off/On toggles named exactly like the switches', () => {
    const provider = modules.moduleRowsProvider({ api: fakeShellApi().api, notify: () => {} });
    assert.equal(provider.category, 'Tools');
    assert.equal(provider.id, 'tools', 'a BARE id: the v2 registry keys it by (owner, id)');
    const rows = provider.rows({});
    assert.deepEqual(rows.map((row) => [row.choice.setting, row.choice.value]), [
      ['Worktrees+', 'Off'], ['Worktrees+', 'On'],
      ['Skills+', 'Off'], ['Skills+', 'On'],
      ['Comments+', 'Off'], ['Comments+', 'On'],
    ]);
    for (const row of rows) {
      // A v2 row has no `category` of its own: the page the provider registers on carries it.
      assert.equal('category' in row, false, 'the page carries the category, never the row');
      assert.match(row.choice.setting, /^[A-Za-z]+\+?$/, 'a row name the shell API accepts');
      assert.equal(typeof row.action, 'function');
      // The customize menu shows one line under the setting; without it the page reads
      // "Preview unavailable".
      assert.equal(typeof row.choice.hint, 'string', `${row.choice.setting} ${row.choice.value} has a description`);
      assert.ok(row.choice.hint.length > 0 && !/[\r\n]/.test(row.choice.hint), 'one line, not empty');
    }
  });

  test('current() follows the stored value, and the defaults with nothing stored', () => {
    // Each switch is one `Off` row and one `On` row, so the pair reads `[isOff, isOn]`.
    // Worktrees+ Off/On, Skills+ Off/On, Comments+ Off/On.
    assert.deepEqual(rowsOf(fakeShellApi()).map((row) => row.choice.current()), [false, true, true, false, true, false]);
    const worktreesOff = rowsOf(fakeShellApi({ [OWNER]: { modules: { worktrees: false } } }));
    assert.deepEqual(worktreesOff.map((row) => row.choice.current()), [true, false, true, false, true, false]);
    const withSkills = rowsOf(fakeShellApi({ [OWNER]: { modules: { skills: true } } }));
    assert.deepEqual(withSkills.map((row) => row.choice.current()), [false, true, false, true, true, false]);
    const withComments = rowsOf(fakeShellApi({ [OWNER]: { modules: { comments: true } } }));
    assert.deepEqual(withComments.map((row) => row.choice.current()), [false, true, true, false, false, true]);
  });

  test('Comments+ is the last row and needs no CLI, so it is On with or without one', async () => {
    for (const cli of [true, false]) {
      const shellApi = fakeShellApi();
      const notices = [];
      const asked = [];
      const rows = modules.moduleRowsProvider({
        api: shellApi.api,
        notify: (text) => notices.push(text),
        hasCodegraphCli: () => { asked.push(true); return cli; },
      }).rows({});
      assert.equal(rows.at(-1).choice.setting, 'Comments+');
      await rows[5].action();
      assert.deepEqual(asked, [], 'a switch that needs no CLI never asks for one');
      assert.deepEqual(shellApi.files.get(OWNER).modules, { comments: true });
      assert.deepEqual(notices, [], 'the plugin says nothing: the row asks the library for the reminder');
    }
  });

  test('Skills+ turns On and Off without asking for a CLI', async () => {
    const shellApi = fakeShellApi();
    const notices = [];
    const asked = [];
    const rows = modules.moduleRowsProvider({
      api: shellApi.api,
      notify: (text) => notices.push(text),
      hasCodegraphCli: () => { asked.push(true); return false; },
    }).rows({});
    await rows[3].action();
    assert.deepEqual(asked, [], 'Skills+ needs no CLI');
    assert.deepEqual(shellApi.files.get(OWNER).modules, { skills: true });
    assert.deepEqual(notices, []);
    await rows[2].action();
    assert.deepEqual(shellApi.files.get(OWNER).modules, { skills: false });
    assert.deepEqual(notices, []);
  });

  test('every row asks the library for the reload reminder, because a change lands on the next load', () => {
    for (const row of rowsOf(fakeShellApi())) {
      assert.equal(row.requiresReload, true, `${row.choice.setting} ${row.choice.value}`);
    }
  });

  test('Enter persists the new value and the plugin itself says nothing', async () => {
    // The store says Off, so choosing On is a change: with nothing stored the default is already On.
    const shellApi = fakeShellApi({ [OWNER]: { modules: { worktrees: false } } });
    const notices = [];
    const rows = rowsOf(shellApi, notices);
    await rows[1].action();
    assert.deepEqual(shellApi.files.get(OWNER).modules, { worktrees: true });
    // The bridge reads `requiresReload` off the row and reminds the user once; the row's action
    // writes and stops, so the user reads ONE sentence, from ONE place.
    assert.deepEqual(notices, [], 'no reload notice of its own');
    assert.equal(rows[1].choice.current(), true, 'the same page reads the new value');
  });

  test('Off writes `false` and says nothing either', async () => {
    const shellApi = fakeShellApi({ [OWNER]: { modules: { worktrees: true } } });
    const notices = [];
    const rows = rowsOf(shellApi, notices);
    await rows[0].action();
    assert.deepEqual(shellApi.files.get(OWNER).modules, { worktrees: false });
    assert.deepEqual(notices, []);
  });

  test('the plugin exports no restart sentence any more: the library owns it', () => {
    assert.equal('restartNotice' in modules, false);
  });

  test('choosing the value it already has changes nothing and says nothing', async () => {
    // Nothing stored: the default IS On, so choosing On writes nothing.
    const shellApi = fakeShellApi();
    const notices = [];
    const rows = rowsOf(shellApi, notices);
    await rows[1].action();
    assert.deepEqual(shellApi.writes, []);
    assert.deepEqual(notices, []);
  });

  test('a store that cannot write says nothing and never throws', async () => {
    const notices = [];
    const rows = modules.moduleRowsProvider({ api: brokenStore(), notify: (text) => notices.push(text) }).rows({});
    // `Skills+` default is Off, so choosing On attempts a write and the store refuses it.
    await assert.doesNotReject(async () => rows[3].action());
    assert.deepEqual(notices, []);
  });

  test('a throwing notify never fails the action', async () => {
    const shellApi = fakeShellApi();
    const rows = modules.moduleRowsProvider({ api: shellApi.api, notify: () => { throw new Error('ui gone'); } }).rows({});
    await assert.doesNotReject(async () => rows[3].action());
    assert.deepEqual(shellApi.files.get(OWNER).modules, { skills: true });
  });

  test('onChange hears the key and the value after the switch was kept, and only then', async () => {
    const heard = [];
    const make = (bridge) => modules.moduleRowsProvider({
      api: bridge.api,
      notify: () => {},
      onChange: (key, on) => { heard.push([key, on]); },
    }).rows({});
    const bridge = fakeShellApi();
    const rows = make(bridge);
    await rows[3].action();
    await rows[5].action();
    await rows[3].action();
    assert.deepEqual(heard, [['skills', true], ['comments', true]], 'a repeated choice changes nothing, so it is not heard');
    await modules.moduleRowsProvider({
      api: brokenStore(),
      notify: () => {},
      onChange: (key, on) => heard.push([key, on]),
    }).rows({})[3].action();
    assert.equal(heard.length, 2, 'a refused switch is not heard');
  });

  test('a throwing or rejecting onChange never fails the action, and the switch stays kept', async () => {
    for (const onChange of [() => { throw new Error('wiring'); }, async () => { throw new Error('wiring'); }]) {
      const bridge = fakeShellApi();
      const rows = modules.moduleRowsProvider({ api: bridge.api, notify: () => {}, onChange }).rows({});
      await assert.doesNotReject(async () => rows[3].action());
      assert.deepEqual(bridge.files.get(OWNER).modules, { skills: true });
    }
  });
});
