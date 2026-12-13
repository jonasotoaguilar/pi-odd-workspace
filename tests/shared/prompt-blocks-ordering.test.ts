'use strict';
// The prompt blocks a session's system prompt carries, and the ONE fact this package can still promise
// about them: each block is appended ONCE, by the entry that owns it, and no block hides another.
//
// WHY THIS SUITE LOOKS DIFFERENT FROM THE MONOLITH'S. Three blocks used to be appended by a core entry
// in one fixed order (the ODD worktrees rules, the CodeGraph section, the comment rules, the user's
// name). This package has no core (ADR 0001): every block's owner registers its own
// `before_agent_start` observation, so the ORDER the blocks land in is Pi's load order, not a constant
// of this package. What survives — and what this suite pins — is that every block lands exactly once
// and that appending one never costs another.
//
// Nothing here reads internals: it loads the package the way the host does (each entry in its own
// scratch module, its stubs and relative-import rewriting included), fires the `before_agent_start`
// observations the host received, and asserts the prompt a person would read.
const { test, describe, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { loadExtension, setModuleSwitches, withGhPath } = require('../fixtures/load-extension.ts');

// The three blocks this package still ships, by the heading each one is found by (which is also what
// makes every block idempotent). The CodeGraph section left with the CodeGraph half.
const MARKERS = ['## ODD worktrees', '## Code comments', '## User identity'];

const savedEnv = {
  child: process.env.GENTLE_PI_AGENTS_CHILD,
  prompt: process.env.ODD_WORKTREE_PROMPT,
  identity: process.env.GENTLE_PI_CONFIG_HOME,
};
// The blocks themselves honour these two: a suite that ran inside a delegated child (or under
// `ODD_WORKTREE_PROMPT=0`) would otherwise assert against a prompt the package was told to keep
// empty.
delete process.env.GENTLE_PI_AGENTS_CHILD;
delete process.env.ODD_WORKTREE_PROMPT;

// A repository, because the worktree rules are only appended inside a git checkout, plus a stored name,
// because `## User identity` is only there for a person who stored one. Both live in scratch paths the
// suite removes.
const REPO = fs.mkdtempSync(path.join(os.tmpdir(), 'odd-prompt-order-repo-'));
fs.mkdirSync(path.join(REPO, '.git'));

after(() => {
  fs.rmSync(REPO, { recursive: true, force: true });
  for (const [key, value] of [['GENTLE_PI_AGENTS_CHILD', savedEnv.child], ['ODD_WORKTREE_PROMPT', savedEnv.prompt], ['GENTLE_PI_CONFIG_HOME', savedEnv.identity]]) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

// One load of the whole package with the switches handed in, and the stored name this suite's prompts
// carry.
const { shellApi } = require('../../lib/extension-support/shell-contract.ts');

async function loadWith(modules) {
  setModuleSwitches(modules);
  try {
    shellApi().store.set('identity', { schema: 1, name: 'Jona' });
    return await withGhPath('present', () => loadExtension({}));
  } finally {
    setModuleSwitches(undefined);
  }
}

/** The host's own `before_agent_start` round trip: every observation, and the prompt it leaves. */
async function promptOf(hooks) {
  const options: any = {};
  for (const [name, handler] of hooks) {
    if (name === 'before_agent_start') await handler({ systemPromptOptions: options }, { cwd: REPO });
  }
  return options.appendSystemPrompt ?? '';
}

const ALL = Object.freeze({ worktrees: true, skills: false, comments: true });

describe('every prompt block lands once, and none hides another', () => {
  test('all three blocks are in the prompt, each exactly once', async () => {
    const { hooks } = await loadWith(ALL);
    const prompt = await promptOf(hooks);
    for (const marker of MARKERS) {
      assert.ok(prompt.includes(marker), `${marker} is in the prompt: ${prompt}`);
      assert.equal(prompt.split(marker).length - 1, 1, `${marker} appears once`);
    }
  });

  test('each block belongs to its own entry, so one switch takes one block and leaves the rest', async () => {
    const { hooks } = await loadWith({ ...ALL, comments: false });
    const prompt = await promptOf(hooks);
    assert.doesNotMatch(prompt, /## Code comments/, 'Comments+ off takes its block and nothing else');
    for (const marker of ['## ODD worktrees', '## User identity']) assert.ok(prompt.includes(marker), `${marker} stays`);
  });

  test('Worktrees+ off takes the worktree rules and leaves the other two', async () => {
    const { hooks } = await loadWith({ ...ALL, worktrees: false });
    const prompt = await promptOf(hooks);
    assert.doesNotMatch(prompt, /## ODD worktrees/);
    for (const marker of ['## Code comments', '## User identity']) assert.ok(prompt.includes(marker), `${marker} stays`);
  });

  test('a second firing of the same observations appends nothing new', async () => {
    const { hooks } = await loadWith(ALL);
    const options: any = {};
    for (let round = 0; round < 2; round += 1) {
      for (const [name, handler] of hooks) {
        if (name === 'before_agent_start') await handler({ systemPromptOptions: options }, { cwd: REPO });
      }
    }
    for (const marker of MARKERS) assert.equal(options.appendSystemPrompt.split(marker).length - 1, 1, `${marker} once, after two rounds`);
  });
});
