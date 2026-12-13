'use strict';
// S2 (skills-plus): `extensions/skills.ts` is its own extension and `Skills+` is its only gate. The
// switch is read ONCE, at registration, from the shell API handle's own store — the same
// `pi-odd-workspace` document the `Tools` page writes — so a suite that wants the group On stores
// `true` first and a suite that wants it Off stores nothing at all.
//
// The group registers PIECES on the package's process-wide channels
// (`lib/extension-support/process-slot.ts`) AND the observations that run them — one `pi.on` per
// event, because this package has no core entry to keep one (ADR 0001) — so what a load contributes is
// read off those channels and off the host here. The channels are process-wide by design, which is why
// the Off case comes FIRST in this file: it observes the slot before anything registered on it.
//
// Nothing here reads internals beyond that slot: the pieces the entry registered are then RUN, and
// the answers are the ones a session would get.
const { test, describe, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const { piecesOf } = require('../../lib/extension-support/process-slot.ts');

const ENTRY = path.resolve(__dirname, '..', '..', 'extensions', 'skills.ts');

// The handle resolves its store's path when the entry declares itself, at the first load below, so
// the config home is a scratch directory set HERE — the extension's document is written into it.
const CONFIG_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-entry-config-'));
const SKILL_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-entry-skill-'));
const savedConfigHome = process.env.GENTLE_PI_CONFIG_HOME;
const savedChild = process.env.GENTLE_PI_AGENTS_CHILD;
process.env.GENTLE_PI_CONFIG_HOME = CONFIG_HOME;
// The reminders and the read rules are the primary session's, so the suite is never the child.
delete process.env.GENTLE_PI_AGENTS_CHILD;

after(() => {
  for (const dir of [CONFIG_HOME, SKILL_HOME]) fs.rmSync(dir, { recursive: true, force: true });
  if (savedConfigHome === undefined) delete process.env.GENTLE_PI_CONFIG_HOME;
  else process.env.GENTLE_PI_CONFIG_HOME = savedConfigHome;
  if (savedChild === undefined) delete process.env.GENTLE_PI_AGENTS_CHILD;
  else process.env.GENTLE_PI_AGENTS_CHILD = savedChild;
});

/** The owner's store document, in the envelope the contract reads. */
function storeModules(modules) {
  const dir = path.join(CONFIG_HOME, 'gentle-shell');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'pi-odd-workspace.json'),
    `${JSON.stringify({ schemaVersion: 1, values: { modules } }, null, 2)}\n`,
  );
}

// The channels this group contributes to, and the pieces each one carries: the ids are stable and
// the priorities are the order the group's rules run in.
const CHANNELS = [
  'odd-worktree/skills/tool_call',
  'odd-worktree/skills/before_agent_start',
  'odd-worktree/skills/tool_result',
  'odd-worktree/skills/input',
];
const EXPECTED = [
  [['skill-read-guard', 10], ['skill-read-whole', 20], ['skill-trigger-call', 30]],
  [['skill-trigger-skills', 10]],
  [['skill-trigger-read', 10], ['skill-trigger-result', 20]],
  [['skill-trigger-input', 10]],
];

/** A fake `pi`: this entry registers no observation of its own, so the host is only ever sent messages. */
function fakePi() {
  const calls = [];
  const sent = [];
  return {
    calls,
    sent,
    host: {
      on: (...args) => calls.push(['on', ...args]),
      registerTool: (...args) => calls.push(['registerTool', ...args]),
      registerCommand: (...args) => calls.push(['registerCommand', ...args]),
      sendMessage: (message, options) => sent.push([message, options]),
    },
  };
}

// One import, then one call of the default export per case: the entry reads its switch INSIDE
// `default(pi)`, so a second call is a second registration without a second module instance — which
// is also why the module is imported without a cache-busting query.
let loadEntry;
async function load(pi) {
  if (loadEntry === undefined) loadEntry = (await import(pathToFileURL(ENTRY).href)).default;
  loadEntry(pi);
}

/** The pieces on one channel, as `[id, priority]`. */
const piecesOn = (channel) => piecesOf(channel).map((piece) => [piece.id, piece.priority]);

/** One piece by id, or undefined when the group did not register it. */
const pieceById = (channel, id) => piecesOf(channel).find((piece) => piece.id === id);

describe('Skills+ gates the whole group', () => {
  // The pieces one load contributed, kept by identity: a second load that registered its own would
  // replace them with new objects under the same ids.
  let registered;

  test('off (the default): it registers nothing, and the host is never touched', async () => {
    // Nothing stored: `Worktrees+` reads On and `Skills+` reads Off, which is the default.
    const pi = fakePi();
    await load(pi.host);
    for (const channel of CHANNELS) assert.deepEqual(piecesOn(channel), [], channel);
    assert.deepEqual(pi.calls, [], 'no observation, no tool and no command of its own');
    assert.deepEqual(pi.sent, [], 'and nothing sent');
  });

  test('on: every piece of the group registers, with the ids and the priorities it runs in', async () => {
    storeModules({ worktrees: true, skills: true, comments: false });
    const pi = fakePi();
    await load(pi.host);
    assert.deepEqual(CHANNELS.map(piecesOn), EXPECTED);
    // The observations that run the pieces, and nothing else: one handler per event, so a piece is
    // never registered without the handler that asks it.
    assert.deepEqual(
      pi.calls.map((call) => call.slice(0, 2)),
      [
        ['on', 'tool_call'],
        ['on', 'before_agent_start'],
        ['on', 'tool_result'],
        ['on', 'input'],
        ['on', 'session_shutdown'],
      ],
      'one observation per channel, and the session boundary the machine needs',
    );
    for (const call of pi.calls) assert.equal(typeof call[2], 'function', 'each observation carries its handler');
    registered = CHANNELS.map((channel) => piecesOf(channel));
  });

  test('a stored false reads the same as nothing stored', async () => {
    storeModules({ worktrees: true, skills: false, comments: false });
    const pi = fakePi();
    await load(pi.host);
    for (const [at, channel] of CHANNELS.entries()) {
      assert.deepEqual(piecesOf(channel), registered[at], `${channel}: the load registered nothing of its own`);
    }
    assert.deepEqual(pi.calls, [], 'and no observation of its own either');
  });
});

describe('what the registered pieces do', () => {
  // The group is On for this whole block: the store already says so, and the pieces are the ones the
  // load above registered.
  test('the skill-read guard refuses a bash reader of a skill file and names `read`', () => {
    const guard = pieceById('odd-worktree/skills/tool_call', 'skill-read-guard');
    assert.equal(typeof guard.run, 'function');
    assert.deepEqual(guard.run({ toolName: 'bash', input: { command: 'cat skills/x/SKILL.md' } }), {
      block: true,
      reason: 'This bash call was not run: it reads the skill file skills/x/SKILL.md — read skill files with the `read` tool instead.',
    });
    assert.equal(guard.run({ toolName: 'bash', input: { command: 'cat README.md' } }), undefined, 'a reader of an ordinary file passes');
    assert.equal(guard.run({ toolName: 'read', input: { path: 'skills/x/SKILL.md' } }), undefined, 'the read tool is what the rule asks for');
  });

  test('the whole-read rule drops `offset` and `limit` from a skill\'s Markdown, and only from it', () => {
    const whole = pieceById('odd-worktree/skills/tool_call', 'skill-read-whole');
    const skill = { toolName: 'read', input: { path: '/home/me/projects/skills/release/SKILL.md', offset: 10, limit: 20 } };
    assert.equal(whole.run(skill), undefined, 'it blocks nothing');
    assert.deepEqual(skill.input, { path: '/home/me/projects/skills/release/SKILL.md' }, 'the call is read whole');
    const doc = { toolName: 'read', input: { path: 'docs/reference.md', offset: 10, limit: 20 } };
    whole.run(doc);
    assert.deepEqual(doc.input, { path: 'docs/reference.md', offset: 10, limit: 20 }, 'an ordinary file keeps its paging');
  });

  test('the run-start piece reminds the model of a skill its prompt names, once', () => {
    fs.mkdirSync(path.join(SKILL_HOME, 'hooks'), { recursive: true });
    fs.writeFileSync(
      path.join(SKILL_HOME, 'hooks', 'triggers.json'),
      JSON.stringify({ prompt: ['abrí el pr'], bash: [{ match: ['gh pr create'], when: 'before' }] }),
    );
    const SKILL = Object.freeze({
      name: 'chained-pr',
      filePath: path.join(SKILL_HOME, 'SKILL.md'),
      baseDir: SKILL_HOME,
      disableModelInvocation: false,
    });
    const runStart = pieceById('odd-worktree/skills/before_agent_start', 'skill-trigger-skills');
    const answer = runStart.run({ messageType: 'user', prompt: 'dale, abrí el pr', systemPromptOptions: { skills: [SKILL] } });
    assert.equal(answer?.message?.customType, 'odd-worktree.skill-trigger');
    assert.equal(answer.message.display, true);
    assert.match(answer.message.content, /chained-pr/, 'the reminder names the skill');
    assert.equal(
      runStart.run({ messageType: 'user', prompt: 'dale, abrí el pr', systemPromptOptions: { skills: [SKILL] } }),
      undefined,
      'the same skill is not reminded twice',
    );
  });

  test('the trigger refusal refuses a `before` call, and a child session is never refused', () => {
    // A skill of its own: the reminder above settled `chained-pr` for this session, and a settled
    // skill is never matched again.
    const SECOND = path.join(SKILL_HOME, 'second');
    fs.mkdirSync(path.join(SECOND, 'hooks'), { recursive: true });
    fs.writeFileSync(
      path.join(SECOND, 'hooks', 'triggers.json'),
      JSON.stringify({ bash: [{ match: ['gh pr create'], when: 'before' }] }),
    );
    const SKILL = Object.freeze({ name: 'pr-before', filePath: path.join(SECOND, 'SKILL.md'), baseDir: SECOND });
    const runStart = pieceById('odd-worktree/skills/before_agent_start', 'skill-trigger-skills');
    assert.equal(runStart.run({ messageType: 'user', prompt: 'seguí', systemPromptOptions: { skills: [SKILL] } }), undefined, 'no prompt rule, no reminder');
    const call = pieceById('odd-worktree/skills/tool_call', 'skill-trigger-call');
    // A delegated child holds no pending skill to settle, so it is never refused.
    process.env.GENTLE_PI_AGENTS_CHILD = '1';
    try {
      assert.equal(call.run({ toolName: 'bash', input: { command: 'gh pr create --fill' } }, { cwd: SECOND }), undefined);
    } finally {
      delete process.env.GENTLE_PI_AGENTS_CHILD;
    }
    const answer = call.run({ toolName: 'bash', input: { command: 'gh pr create --fill' } }, { cwd: SECOND });
    assert.equal(answer?.block, true, 'the primary session is refused once');
    assert.match(answer.reason, /pr-before/);
    assert.equal(call.run({ toolName: 'bash', input: { command: 'gh pr create --fill' } }, { cwd: SECOND }), undefined, 'and only once');
  });
});
