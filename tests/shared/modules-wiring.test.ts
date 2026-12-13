'use strict';
// S1/S2 (modular-tools): what the extension registers for each setting of the module switches. The
// switches are read ONCE, when the entries register, from the contract handle's own store, and a
// missing document leaves every module on its declared default. The shared test bridge
// (`fixtures/load-extension.ts`) stores `Worktrees+` and `Comments+` On, so every other suite in this
// package loads the whole thing; the cases here store their own document first.
//
// The rows of the `Tools` page are read the way the host reads them — `buildRows` over the page the
// package declares — and the page itself off `resolvePages`, never off a fake object.
const { test, describe, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { loadExtension, setModuleSwitches, shellRegistrations } = require('../fixtures/load-extension.ts');
// The channel the two worktree refusals are pieces of (`lib/extension-support/process-slot.ts`): what a
// load contributes is read here, because the pieces live on a process-wide slot rather than on the host.
const { piecesOf } = require('../../lib/extension-support/process-slot.ts');

// The prompt assertions below read the entries' own `before_agent_start`, which honour these two
// environment switches: a suite that ran inside a subagent child (or under `ODD_WORKTREE_PROMPT=0`)
// would otherwise assert against a prompt the package was told to keep empty. They are cleared once
// here, so the cases are the same in every environment.
const savedPromptEnv = {
  child: process.env.GENTLE_PI_AGENTS_CHILD,
  prompt: process.env.ODD_WORKTREE_PROMPT,
};
delete process.env.GENTLE_PI_AGENTS_CHILD;
delete process.env.ODD_WORKTREE_PROMPT;
after(() => {
  for (const [key, value] of [['GENTLE_PI_AGENTS_CHILD', savedPromptEnv.child], ['ODD_WORKTREE_PROMPT', savedPromptEnv.prompt]]) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

afterEach(() => setModuleSwitches(undefined));

// The `modules` document the store holds for this load: `undefined` keeps the fixture's own seed (the
// two switches it stores On), `null` stores nothing at all, and an object is exactly what is stored.
async function load(modules) {
  setModuleSwitches(modules);
  return loadExtension({});
}

const BOTH = { worktrees: true, skills: true };

const toolCallHandlers = (loaded) => loaded.hooks.filter(([name]) => name === 'tool_call').length;
const handlersOf = (loaded, event) => loaded.hooks.filter(([name]) => name === event).map(([, handler]) => handler);

// The ODD worktrees block is only added inside a git checkout, so the prompt runs in one.
const REPO = fs.mkdtempSync(path.join(os.tmpdir(), 'modules-wiring-repo-'));
fs.mkdirSync(path.join(REPO, '.git'));
after(() => fs.rmSync(REPO, { recursive: true, force: true }));

async function promptOf(loaded) {
  const options: any = {};
  for (const [name, handler] of loaded.hooks) {
    if (name === 'before_agent_start') await handler({ systemPromptOptions: options }, { cwd: REPO });
  }
  return options.appendSystemPrompt ?? '';
}

// The `Tools` page's rows as the contract builds them: one entry per setting, carrying its values.
const toolsPageRows = () => shellRegistrations().rows('tools', {});

describe('the Tools page', () => {
  test('the extension registers one provider on the `Tools` page, whatever the switches say', async () => {
    for (const modules of [null, {}, { worktrees: false }, { worktrees: false, skills: false, comments: false }]) {
      await load(modules);
      const built = toolsPageRows();
      assert.deepEqual(built.failures, [], JSON.stringify(modules));
      assert.deepEqual(built.refused, [], JSON.stringify(modules));
      assert.deepEqual(
        built.rows.map((entry) => [entry.setting, entry.values.map((value) => value.value)]),
        [
          ['Worktrees+', ['Off', 'On']],
          ['Skills+', ['Off', 'On']],
          ['Comments+', ['Off', 'On']],
        ],
        JSON.stringify(modules),
      );
      for (const entry of built.rows) {
        for (const value of entry.values) {
          assert.equal(value.preview().title, `Tools · ${entry.setting}`, 'every value carries its own preview');
          assert.equal(typeof value.preview().sample, 'string', 'so the menu never says "No read-only sample"');
        }
      }
    }
  });

  test('the page is placed right after the host Sections page, and says a change needs a reload', async () => {
    await load(null);
    const pages = shellRegistrations().pages();
    const tools = pages.find((page) => page.id === 'tools');
    assert.ok(tools, 'the package declares the page it draws into');
    assert.equal(tools.title, 'Tools');
    // The resolved page carries the host anchor it asked for: the bridge places the category strip, and
    // the contract keeps a host-anchored page in its own resolved list.
    assert.equal(tools.hostAnchor, 'Sections', 'the page is placed by the shell API, right after the host Sections page');
    for (const entry of toolsPageRows().rows) {
      for (const value of entry.values) assert.equal(value.requiresReload, true, 'a switch lands on the next load');
    }
  });
});

describe('Worktrees+', () => {
  test('on: the two tools, /warp, its card, the two refusals and the worktree text', async () => {
    const loaded = await load(BOTH);
    assert.deepEqual([...loaded.tools.keys()].filter((name) => name.startsWith('worktree_')).sort(), ['worktree_create', 'worktree_list']);
    assert.ok(loaded.commands.has('warp'));
    assert.ok(loaded.messageRenderers.has('worktree-warp'));
    assert.match(await promptOf(loaded), /## ODD worktrees/);
    assert.deepEqual(
      piecesOf('odd-worktree/worktree/tool_call').map((piece) => [piece.id, piece.priority]),
      [['worktree-bash-guard', 10], ['worktree-write-guard', 20]],
      'both refusals ride the one observation, the command refusal first',
    );
  });

  test('off: no tools, no /warp, no warp card, no worktree text and one fewer observation, while everything else stays', async () => {
    const on = await load(BOTH);
    const off = await load({ ...BOTH, worktrees: false });
    assert.equal([...off.tools.keys()].some((name) => name.startsWith('worktree_')), false);
    assert.equal(off.commands.has('warp'), false);
    assert.equal(off.messageRenderers.has('worktree-warp'), false);
    assert.doesNotMatch(await promptOf(off), /## ODD worktrees/);
    // Worktrees+ gates the two worktree refusals, and nothing else now that the read rules are the
    // `Skills+` half. They are ONE `tool_call` observation (`extensions/worktree.ts`), which runs the
    // two refusals as pieces in the order the monolith registered them.
    assert.equal(toolCallHandlers(on) - toolCallHandlers(off), 1, 'one observation, which runs the bash refusal and the write refusal in that order');
    assert.deepEqual(
      piecesOf('odd-worktree/worktree/tool_call').map((piece) => piece.id),
      ['worktree-bash-guard', 'worktree-write-guard'],
      'the off load registered no piece of its own (the slot is process-wide, so the On load\'s pieces stay)',
    );
    // The other half is its own module, so neither answer is this one's.
    assert.equal(toolCallHandlers(off), 1, 'the `Skills+` observation is still there');
    for (const name of ['odd', 'files', 'identity']) assert.ok(off.commands.has(name), `${name} stays`);
    assert.equal(off.hooks.some(([hook]) => hook === 'agent_settled'), false, 'the warp settle tick goes');
  });

  test('off keeps every transversal surface the package has', async () => {
    const off = await load({ worktrees: false });
    assert.deepEqual([...off.commands.keys()].sort(), ['files', 'identity', 'odd'], 'the three transversal commands');
    assert.deepEqual([...off.messageRenderers.keys()], [], 'and no message card of the worktree half');
    assert.match(await promptOf(off), /## Code comments|/, 'the prompt is still assembled');
  });
});

describe('Skills+', () => {
  test('off (the default): none of the four observations is registered, and no worktree surface moves', async () => {
    const on = await load({ skills: true, worktrees: true });
    // The channels are process-wide, so the OFF load is measured by what it did NOT change.
    const registered = ['tool_call', 'before_agent_start', 'tool_result', 'input'].map((channel) => piecesOf(`odd-worktree/skills/${channel}`));
    const off = await load({ skills: false, worktrees: true });
    // S4 (T10b): the group's rules ride ONE `tool_call` observation (`extensions/skills.ts`), and its
    // reminders one observation each on the events they read — so what `Skills+` adds at registration is
    // those four handlers and the seven pieces, and with the module off it adds nothing.
    for (const event of ['tool_call', 'before_agent_start', 'tool_result', 'input']) {
      assert.equal(handlersOf(on, event).length - handlersOf(off, event).length, 1, `${event}: one observation`);
    }
    assert.deepEqual(
      ['tool_call', 'before_agent_start', 'tool_result', 'input'].map((channel) => piecesOf(`odd-worktree/skills/${channel}`)),
      registered,
      'and the Off load registered no piece of its own',
    );
    assert.equal(toolCallHandlers(off), toolCallHandlers(await load({ worktrees: true })), 'an unset switch and a stored false are the same half');
    for (const loaded of [off, await load({ skills: false, worktrees: true })]) {
      assert.ok(loaded.tools.has('worktree_create'), 'the worktree tools stay');
      assert.ok(loaded.commands.has('warp'), '/warp stays');
      assert.match(await promptOf(loaded), /## ODD worktrees/, 'the worktree text stays');
    }
  });

  test('on: the four observations and their pieces register without the worktree half', async () => {
    await load({ skills: true, worktrees: false });
    assert.deepEqual(
      [
        'tool_call',
        'before_agent_start',
        'tool_result',
        'input',
      ].map((channel) => piecesOf(`odd-worktree/skills/${channel}`).map((piece) => piece.id)),
      [
        ['skill-read-guard', 'skill-read-whole', 'skill-trigger-call'],
        ['skill-trigger-skills'],
        ['skill-trigger-read', 'skill-trigger-result'],
        ['skill-trigger-input'],
      ],
    );
    const loaded = await load({ skills: true, worktrees: false });
    assert.equal(loaded.commands.has('warp'), false, 'the worktree half is still off');
  });
});

// A delegated child is handed what to read by the orchestrator that launched it (the feature
// document, the task and the specs), so the skill-trigger reminders are the PRIMARY session's
// alone — the same split the two worktree guards already make. This block is the witness: one
// skill whose manifest fires both ways, run through the extension twice, once as a primary
// session and once with `GENTLE_PI_AGENTS_CHILD=1`.
describe('the skill triggers belong to the primary session', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'modules-wiring-skill-'));
  fs.mkdirSync(path.join(base, 'hooks'));
  fs.writeFileSync(path.join(base, 'hooks', 'triggers.json'), JSON.stringify({
    prompt: ['abrí el pr'],
    bash: [{ match: ['gh pr create'], when: 'before' }, 'gh pr merge'],
  }));
  after(() => fs.rmSync(base, { recursive: true, force: true }));
  const SKILL = Object.freeze({
    name: 'chained-pr',
    filePath: path.join(base, 'SKILL.md'),
    baseDir: base,
    disableModelInvocation: false,
  });

  /** One fresh session: the reminder the run start carries, or the `before` refusal of a command. */
  async function observe(child, moment) {
    const savedChild = process.env.GENTLE_PI_AGENTS_CHILD;
    if (child) process.env.GENTLE_PI_AGENTS_CHILD = '1';
    else delete process.env.GENTLE_PI_AGENTS_CHILD;
    try {
      const loaded = await load({ skills: true, worktrees: true });
      let reminder;
      let refusal;
      for (const [name, handler] of loaded.hooks) {
        if (name !== 'before_agent_start') continue;
        const answer = await handler({
          messageType: 'user',
          // A `moment` case hands the run a prompt its own rule does not match, so the skill is
          // still `pending` when the command reaches the other half.
          prompt: moment === 'prompt' ? 'dale, abrí el pr' : 'dale, seguí',
          systemPromptOptions: { skills: [SKILL] },
        }, { cwd: REPO });
        if (answer && answer.message) reminder = answer.message.content;
      }
      for (const [name, handler] of loaded.hooks) {
        if (name !== 'tool_call') continue;
        const answer = await handler({ toolName: 'bash', input: { command: 'gh pr create --fill' } }, { cwd: REPO });
        if (answer && answer.block === true) refusal = answer.reason;
      }
      // Settling is per skill, so the first moment that matches is the one that reminds: a case
      // reads the moment it asserts and never both.
      return moment === 'prompt' ? { reminder } : { refusal };
    } finally {
      if (savedChild === undefined) delete process.env.GENTLE_PI_AGENTS_CHILD;
      else process.env.GENTLE_PI_AGENTS_CHILD = savedChild;
    }
  }

  test('a primary session gets both reminders', async () => {
    assert.match((await observe(false, 'prompt')).reminder ?? '', /chained-pr/, 'the prompt rule speaks at the run start');
    assert.match((await observe(false, 'bash')).refusal ?? '', /chained-pr/, 'the `before` rule refuses the command once');
  });

  test('a subagent child gets neither', async () => {
    assert.equal((await observe(true, 'prompt')).reminder, undefined, 'no reminder rides the run the orchestrator started');
    assert.equal((await observe(true, 'bash')).refusal, undefined, 'no call of a delegated child is refused for a skill');
  });
});

// S2/S4 (comments-plus): the switch is the only control of the `## Code comments` block, and the
// block rides the prompt of the primary session and of a `gentle-ai-worker` child only.
describe('Comments+', () => {
  test('on: the two comment rules join the prompt, once', async () => {
    const prompt = await promptOf(await load({ ...BOTH, comments: true }));
    assert.match(prompt, /## Code comments/);
    assert.equal(prompt.split('## Code comments').length - 1, 1, 'one occurrence');
  });

  test('off, or unset, leaves no occurrence while the other halves stay', async () => {
    for (const modules of [BOTH, { ...BOTH, comments: false }]) {
      const loaded = await load(modules);
      const prompt = await promptOf(loaded);
      assert.doesNotMatch(prompt, /## Code comments/, JSON.stringify(modules));
      assert.match(prompt, /## ODD worktrees/);
      assert.ok(loaded.tools.has('worktree_create'));
    }
  });

  test('a child named after the worker is not the worker', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'comments-child-'));
    const promptFor = (agent) => {
      const folder = path.join(dir, `gentle-pi-subagent-${agent}-${Math.random().toString(36).slice(2, 8)}`);
      fs.mkdirSync(folder);
      return path.join(folder, 'instructions.md');
    };
    const savedChild = process.env.GENTLE_PI_AGENTS_CHILD;
    const savedArgv = process.argv;
    try {
      process.env.GENTLE_PI_AGENTS_CHILD = '1';
      const cases = [
        [promptFor('gentle-ai-worker-review'), false],
        [promptFor('gentle-ai-worker-fix'), false],
        [promptFor('gentle-ai-worker'), true],
      ];
      for (const [file, expected] of cases) {
        process.argv = [...savedArgv.slice(0, 2), '--append-system-prompt', file];
        const prompt = await promptOf(await load({ ...BOTH, comments: true }));
        assert.equal(/## Code comments/.test(prompt), expected, file);
      }
      // The child's own prompt plus a READABLE worker-shaped task argument: still not the worker,
      // and neither are the forms that carry no host prompt file at all.
      const explore = promptFor('gentle-ai-explore');
      const task = promptFor('gentle-ai-worker');
      fs.writeFileSync(task, 'Readable worker instructions\n');
      for (const argv of [
        ['--append-system-prompt', explore, task],
        [task],
        ['--append-system-prompt', 'You are a worker.'],
        ['--append-system-prompt'],
      ]) {
        process.argv = [...savedArgv.slice(0, 2), ...argv];
        const prompt = await promptOf(await load({ ...BOTH, comments: true }));
        assert.equal(prompt.split('## Code comments').length - 1, 0, JSON.stringify(argv));
      }
      // The same for a worker-shaped path the host never made.
      process.argv = [
        ...savedArgv.slice(0, 2),
        '--append-system-prompt',
        path.join(dir, 'gentle-pi-subagent-gentle-ai-worker-Z9yX8w', 'instructions.md'),
      ];
      assert.doesNotMatch(await promptOf(await load({ ...BOTH, comments: true })), /## Code comments/);
    } finally {
      process.argv = savedArgv;
      if (savedChild === undefined) delete process.env.GENTLE_PI_AGENTS_CHILD;
      else process.env.GENTLE_PI_AGENTS_CHILD = savedChild;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('a marker the host already carries in its own system prompt is not appended again', async () => {
    const { hooks } = await load({ ...BOTH, comments: true });
    const original = 'Host text\n\n## Code comments\n\nAlready present.';
    const event = { systemPrompt: original, systemPromptOptions: { appendSystemPrompt: 'prior' } };
    for (const [name, handler] of hooks) {
      if (name === 'before_agent_start') await handler(event, { cwd: REPO });
    }
    assert.equal(event.systemPrompt, original, 'the replacement prompt is never written');
    assert.doesNotMatch(event.systemPromptOptions.appendSystemPrompt, /## Code comments/, 'nothing is appended');
    assert.match(event.systemPromptOptions.appendSystemPrompt, /## ODD worktrees/, 'the other blocks keep their own append');
    assert.equal((event.systemPrompt + event.systemPromptOptions.appendSystemPrompt).split('## Code comments').length - 1, 1);
  });
});

describe('both off', () => {
  test('a stored false for both halves leaves their surfaces out and the defaults alone', async () => {
    for (const modules of [{ worktrees: false, skills: false }, { worktrees: false, skills: false, comments: false }]) {
      const loaded = await load(modules);
      assert.equal(await promptOf(loaded), '', JSON.stringify(modules));
      assert.equal([...loaded.tools.keys()].some((name) => name.startsWith('worktree_')), false, JSON.stringify(modules));
      assert.equal(loaded.commands.has('warp'), false, JSON.stringify(modules));
    }
  });

  test('the package keeps its transversal surface and adds neither half', async () => {
    const off = await load({ worktrees: false, skills: false, comments: false });
    assert.equal(await promptOf(off), '');
    assert.deepEqual([...off.tools.keys()], [], 'neither half is wired: no worktree tool and no skills rule');
    for (const name of ['odd', 'files', 'identity']) assert.ok(off.commands.has(name), `${name} stays`);
    assert.deepEqual(handlersOf(off, 'tool_call'), [], 'no `tool_call` observation of either half');
    assert.deepEqual(handlersOf(off, 'input'), [], 'and no input rule');
    // The identity block is transversal and registers its own observation, which is neither half.
    assert.equal(handlersOf(off, 'before_agent_start').length, 1, 'only the identity block rides `before_agent_start`');
  });
});
