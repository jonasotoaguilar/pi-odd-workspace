'use strict';
// S1/S3 (modular-tools): the two module switches, `Worktrees+` and `Comments+`. The module reads and
// writes one persisted document through the shell API handle's store, builds the `Tools` page's rows
// and says one short thing after a change. It is pure over the injected shell API, so nothing here
// loads the extension. Every switch reads Off until its stored value is exactly `true`.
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

/** A store that cannot read, or cannot write: both must leave the switches Off and never throw. */
const brokenStore = () => ({ store: { get: (_key, fallback) => fallback, set: () => { throw new Error('disk'); } } });

describe('reading the switches', () => {
  const ALL_OFF = { worktrees: false, comments: false };

  test('both switches are off when nothing is stored, and for every malformed document', () => {
    assert.deepEqual(modules.readModules(fakeShellApi().api), ALL_OFF);
    const bad = [null, 42, 'on', [], { worktrees: 1 }, { comments: 'yes' }, { comments: 1 }, { comments: null }];
    for (const document of bad) {
      const { api } = fakeShellApi({ [OWNER]: { modules: document } });
      assert.deepEqual(modules.readModules(api), ALL_OFF, JSON.stringify(document));
    }
  });

  test('a stored true switches exactly that module on, and one key leaves the other alone', () => {
    const both = fakeShellApi({ [OWNER]: { modules: { worktrees: true, comments: true } } });
    assert.deepEqual(modules.readModules(both.api), { worktrees: true, comments: true });
    const worktrees = fakeShellApi({ [OWNER]: { modules: { worktrees: true } } });
    assert.deepEqual(modules.readModules(worktrees.api), { ...ALL_OFF, worktrees: true });
    const comments = fakeShellApi({ [OWNER]: { modules: { comments: true } } });
    assert.deepEqual(modules.readModules(comments.api), { ...ALL_OFF, comments: true });
  });

  test('no shell API, no store and a throwing store all read as off and never throw', () => {
    for (const api of [null, undefined, {}, 42, brokenStore(), { store: 'nope' }]) {
      assert.deepEqual(modules.readModules(api), ALL_OFF, String(api));
    }
    const throwing = { store: { get: () => { throw new Error('disk'); }, set: () => {} } };
    assert.deepEqual(modules.readModules(throwing), ALL_OFF);
  });
});

describe('writing a switch', () => {
  test('writes one key and keeps the other module and every other key of the document', () => {
    const shellApi = fakeShellApi({ [OWNER]: { modules: { worktrees: true }, other: 1 } });
    assert.equal(modules.writeModule(shellApi.api, 'worktrees', false), true);
    assert.deepEqual(shellApi.files.get(OWNER), { modules: { worktrees: false }, other: 1 });
    const fresh = fakeShellApi({ [OWNER]: { other: 1 } });
    assert.equal(modules.writeModule(fresh.api, 'comments', true), true);
    assert.deepEqual(fresh.files.get(OWNER), { other: 1, modules: { comments: true } });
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
    assert.equal(rows.length, 4);
    for (const row of rows) {
      assert.equal(typeof row.preview, 'function', `${row.choice.setting} ${row.choice.value}`);
      const preview = row.preview();
      assert.equal(preview.title, `Tools · ${row.choice.setting}`);
      assert.match(preview.sample, new RegExp(`^${row.choice.value}: `, 'u'), 'the sample opens with its own value');
      assert.match(preview.sample, /\/reload/u, 'and says when it applies');
    }
    const samples = new Set(rows.map((row) => row.preview().sample));
    assert.equal(samples.size, 4, 'four values, four different samples');
  });

  test('one provider on the `Tools` page, two Off/On toggles named exactly like the switches', () => {
    const provider = modules.moduleRowsProvider({ api: fakeShellApi().api, notify: () => {} });
    assert.equal(provider.category, 'Tools');
    assert.equal(provider.id, 'tools', 'a BARE id: the v2 registry keys it by (owner, id)');
    const rows = provider.rows({});
    assert.deepEqual(rows.map((row) => [row.choice.setting, row.choice.value]), [
      ['Worktrees+', 'Off'], ['Worktrees+', 'On'], ['Comments+', 'Off'], ['Comments+', 'On'],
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

  test('current() follows the stored value, which is Off for both', () => {
    const shellApi = fakeShellApi({ [OWNER]: { modules: { worktrees: true } } });
    assert.deepEqual(rowsOf(shellApi).map((row) => row.choice.current()), [false, true, true, false]);
    const withComments = rowsOf(fakeShellApi({ [OWNER]: { modules: { comments: true } } }));
    assert.deepEqual(withComments.map((row) => row.choice.current()), [true, false, false, true]);
    const both = rowsOf(fakeShellApi({ [OWNER]: { modules: { worktrees: true, comments: true } } }));
    assert.deepEqual(both.map((row) => row.choice.current()), [false, true, false, true]);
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
      await rows[3].action();
      assert.deepEqual(asked, [], 'a switch that needs no CLI never asks for one');
      assert.deepEqual(shellApi.files.get(OWNER).modules, { comments: true });
      assert.deepEqual(notices, [modules.restartNotice('Comments+', 'On')]);
    }
  });

  test('Enter persists first, then says one short thing about the restart', async () => {
    const shellApi = fakeShellApi();
    const notices = [];
    const rows = rowsOf(shellApi, notices);
    await rows[1].action();
    assert.deepEqual(shellApi.files.get(OWNER).modules, { worktrees: true });
    assert.equal(notices.length, 1);
    assert.match(notices[0], /^Worktrees\+ On/);
    assert.match(notices[0], /\/reload/);
    assert.match(notices[0], /new session/);
    assert.ok(notices[0].length < 100, `short: ${notices[0]}`);
    assert.equal(rows[1].choice.current(), true, 'the same page reads the new value');
  });

  test('Off writes `false` and says the same one line', async () => {
    const shellApi = fakeShellApi({ [OWNER]: { modules: { worktrees: true } } });
    const notices = [];
    const rows = rowsOf(shellApi, notices);
    await rows[0].action();
    assert.deepEqual(shellApi.files.get(OWNER).modules, { worktrees: false });
    assert.deepEqual(notices, [modules.restartNotice('Worktrees+', 'Off')]);
  });

  test('choosing the value it already has changes nothing and says nothing', async () => {
    const shellApi = fakeShellApi();
    const notices = [];
    const rows = rowsOf(shellApi, notices);
    await rows[0].action();
    assert.deepEqual(shellApi.writes, []);
    assert.deepEqual(notices, []);
  });

  test('a store that cannot write says nothing and never throws', async () => {
    const notices = [];
    const rows = modules.moduleRowsProvider({ api: brokenStore(), notify: (text) => notices.push(text) }).rows({});
    await assert.doesNotReject(async () => rows[1].action());
    assert.deepEqual(notices, []);
  });

  test('a throwing notify never fails the action', async () => {
    const shellApi = fakeShellApi();
    const rows = modules.moduleRowsProvider({ api: shellApi.api, notify: () => { throw new Error('ui gone'); } }).rows({});
    await assert.doesNotReject(async () => rows[1].action());
    assert.deepEqual(shellApi.files.get(OWNER).modules, { worktrees: true });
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
    await rows[1].action();
    await rows[3].action();
    await rows[1].action();
    assert.deepEqual(heard, [['worktrees', true], ['comments', true]], 'a repeated choice changes nothing, so it is not heard');
    await modules.moduleRowsProvider({
      api: brokenStore(),
      notify: () => {},
      onChange: (key, on) => heard.push([key, on]),
    }).rows({})[1].action();
    assert.equal(heard.length, 2, 'a refused switch is not heard');
  });

  test('a throwing or rejecting onChange never fails the action, and the switch stays kept', async () => {
    for (const onChange of [() => { throw new Error('wiring'); }, async () => { throw new Error('wiring'); }]) {
      const bridge = fakeShellApi();
      const rows = modules.moduleRowsProvider({ api: bridge.api, notify: () => {}, onChange }).rows({});
      await assert.doesNotReject(async () => rows[1].action());
      assert.deepEqual(bridge.files.get(OWNER).modules, { worktrees: true });
    }
  });
});
