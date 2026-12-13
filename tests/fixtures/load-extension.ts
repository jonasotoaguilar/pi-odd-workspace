'use strict';
// Shared loader for the extensions: a test copies an entry to a scratch `.mts` with the Pi package
// imports stubbed and imports it with a fake `pi` object, so an entry may carry TypeScript syntax and
// Node strips it. The lib override points the copied module at this package's own lib/ directory.
//
// `extensions/` may hold SEVERAL entry points, and Pi discovers every top-level `extensions/*.ts` and
// every `extensions/*/index.ts` as its own extension loaded on its own. So the loader loads each of
// them, one scratch copy per entry, all against the SAME fake `pi`, in alphabetical order of path, and
// merges what they register in that load order.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

// The CodeGraph wiring writes `<agent dir>/mcp.json` and `<config home>/tools.json` when a session
// starts, so no suite may reach the developer's real Pi directories: every process that loads this
// fixture gets scratch ones, removed when it exits. A suite that needs its own sets them itself.
const scratchPi = fs.mkdtempSync(path.join(os.tmpdir(), 'odd-fixture-pi-'));
// The automatic index stays off in suites: a scratch checkout is a git repo, and a real `codegraph init` there would spawn
// the CLI, delay the host's session start and speak into suites that assert silence. The suites that exercise the index
// pass their own seams (tools/codegraph-index.test.js, tools/codegraph-session.test.js).
process.env.ODD_WORKTREE_CODEGRAPH_INDEX = '0';
process.env.PI_CODING_AGENT_DIR = path.join(scratchPi, 'agent');
process.env.GENTLE_PI_CONFIG_HOME = path.join(scratchPi, 'gentle-ai');
fs.mkdirSync(process.env.PI_CODING_AGENT_DIR, { recursive: true });
fs.mkdirSync(process.env.GENTLE_PI_CONFIG_HOME, { recursive: true });
process.on('exit', () => {
  try {
    fs.rmSync(scratchPi, { recursive: true, force: true });
  } catch {
    // A scratch directory that cannot be removed is the OS temp directory's to clean.
  }
});

const LIB_DIR = path.resolve(__dirname, '../../lib');
const EXTENSIONS_DIR = path.resolve(__dirname, '../../extensions');
const SRC = path.resolve(EXTENSIONS_DIR, 'worktree.ts');
// The tool names a load registers, on top of what a suite names: this package ships its OWN tools only
// — no CodeGraph, no image or video tool, no settings panel — so the answer is the base list the suite
// hands in. The helper stays so a future native tool has one place to be added.
function expectedAgentTools(base) {
  return (Array.isArray(base) ? [...base] : []).sort();
}

const TYPE_STUB = [
  'const Type = {',
  '  Object: (props) => ({ type: "object", properties: props }),',
  '  String: (opts) => ({ type: "string", ...(opts || {}) }),',
  '  Number: (opts) => ({ type: "number", ...(opts || {}) }),',
  '  Array: (items, opts) => ({ type: "array", items, ...(opts || {}) }),',
  '  Boolean: (opts) => ({ type: "boolean", ...(opts || {}) }),',
  '  Optional: (schema) => ({ ...schema, optional: true }),',
  '};',
].join('\n');

// Every import this plain-JS copy cannot carry, as the exact text an entry writes and the stub it
// gets instead. An entry declares only what it uses — an entry that imports none of these is
// stubbed for none of them and must not fail for it.
const IMPORTS_TO_STUB = [
  ['import { Type } from "@earendil-works/pi-ai";', TYPE_STUB],
  ['import { defineTool } from "@earendil-works/pi-coding-agent";', 'const defineTool = (def) => def;'],
];

function stubOnce(source, needle, replacement) {
  if (source.includes(needle) === false) return null;
  return source.split(needle).join(replacement);
}

// The entry points Pi would load from `extensions/`, in the order it loads them. A
// top-level `*.ts` is an extension; so is a directory's `index.ts`. Anything else there — a
// helper module, a fixture — is not an entry, and a stray `.ts` would otherwise load as one.
function entryPoints() {
  const found = [];
  for (const entry of fs.readdirSync(EXTENSIONS_DIR, { withFileTypes: true })) {
    // `shell-bridge.ts` is the host half (it arms the bridge that paints what the other entries register),
    // not a feature: composing it would arm a bridge inside every test, and it has no function to rename.
    if (entry.isFile() && entry.name === 'shell-bridge.ts') continue;
    if (entry.isFile() && entry.name.endsWith('.ts')) found.push(path.join(EXTENSIONS_DIR, entry.name));
    else if (entry.isDirectory()) {
      const index = path.join(EXTENSIONS_DIR, entry.name, 'index.ts');
      if (fs.existsSync(index)) found.push(index);
    }
  }
  return found.sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
}

// Every RELATIVE import specifier in a scratch copy — `from "../lib/x.ts"`, `import("../lib/y.ts")`,
// `import "../lib/z.ts"` — names a file relative to where the ORIGINAL entry sits, and a copy in a
// temp directory would resolve it against the temp directory instead. Each one is rewritten to the
// absolute `file://` URL of the real file, resolved from the original entry's own location, so the
// entry's imports — the shared `lib/extension-support/` seam among them — resolve wherever the copy
// is written.
//
// The URL carries a per-load id. The host loads each extension with jiti
// `moduleCache: false`, so no load ever shares in-memory module state with another — not with a
// sibling entry, not with the next `/reload`. A real file URL is cached by Node per process, which
// would hand every later load the FIRST load's module and hide exactly the reload behaviour the
// package is built on (its own require-cache purge included), so each load asks for its own copy by
// a distinct URL.
const RELATIVE_SPECIFIER = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])(\.{1,2}\/[^"'\n]+)\2/g;

let loadCount = 0;

function rewriteRelativeSpecifiers(source, entryPath, loadId) {
  return source.replace(RELATIVE_SPECIFIER, (match, prefix, quote, specifier) => {
    const target = path.resolve(path.dirname(entryPath), specifier);
    if (fs.existsSync(target) === false) {
      throw new Error(`cannot resolve ${specifier} from ${entryPath}: no file at ${target}`);
    }
    return `${prefix}${quote}${pathToFileURL(target).href}?odd-load=${loadId}${quote}`;
  });
}

// The stubbed source is read once per entry per process; a test that asserts on the
// source itself reads the file (`SRC` is the core entry's). With an argument it answers that ONE
// entry — the module a single entry's own load would compile (`loadExtension` loads the whole
// directory that way, one scratch module per entry). With no argument it answers every entry as ONE
// module that registers them all in load order (see `composedSource`), which is the shape a suite that
// says "the extension" means.
// Each CALL is one load, so each call rewrites the relative imports against a fresh module graph.
const stubbed = new Map();

function stubbedSource(entryPath) {
  if (entryPath === undefined) return composedSource();
  let source = stubbed.get(entryPath);
  if (source === undefined) {
    source = fs.readFileSync(entryPath, 'utf8');
    for (const [needle, replacement] of IMPORTS_TO_STUB) {
      source = stubOnce(source, needle, replacement) ?? source;
    }
    // A Pi package import this loader does not know would reach a plain-JS suite as a package it
    // cannot resolve, so it stays a hard failure — but only where it is actually imported.
    const unstubbed = source.match(/from\s*"@earendil-works\/[^"]*"/g) ?? [];
    if (unstubbed.length > 0) {
      throw new Error(`expected the Pi package imports stubbed, found ${unstubbed.join(', ')} in ${entryPath}`);
    }
    stubbed.set(entryPath, source);
  }
  loadCount += 1;
  return rewriteRelativeSpecifiers(source, entryPath, loadCount);
}

// `extensions/` holds several entries, and a suite that says "the extension" means the package. Those
// suites were written against ONE module with one default export, so the no-argument form builds one:
// every entry's `import` declarations are merged into a single header (two entries import the same seam,
// and a module binds a name once), each entry's default export becomes a named function, and one default
// export calls them in the order Pi loads them. Every entry's text is still in the result, so a suite
// that asserts on a string reads the whole package; a suite that loads it still gets one factory, and
// the named exports of the entry that has them.
//
// Two consequences of composing rather than loading each entry as its own module (which is what
// `loadExtension` and the host do): the entries share one module instance of what they both import,
// and a top-level binding two entries declare independently would collide. The first is harmless for
// a suite that asserts on what is registered; the second throws with the file named, never silently.
const DEFAULT_EXPORT = /^export default function\s*([A-Za-z0-9_$]*)\s*\(/m;

function composedSource() {
  const header = new Map();
  const bound = new Map();
  const bodies = [];
  const calls = [];
  for (const [index, entryPath] of entryPoints().entries()) {
    const entry = splitEntry(stubbedSource(entryPath), index, entryPath);
    for (const statement of entry.imports) mergeImport(header, bound, statement, entryPath);
    bodies.push(entry.body);
    calls.push(`${entry.name}(pi);`);
  }
  const composed = [
    renderImports(header),
    ...bodies,
    `export default function (pi) {\n  ${calls.join('\n  ')}\n}`,
    '',
  ].join('\n');
  // A stub is a `const` declaration, so two entries that need the same one would declare it twice.
  // The first one serves both; it is the same text either entry would have had.
  return IMPORTS_TO_STUB
    .map(([, replacement]) => replacement)
    .filter((replacement) => replacement.startsWith('const '))
    .reduce((text, declaration) => keepFirstDeclaration(text, declaration), composed);
}

// One entry's stubbed source, split into its top-level `import` declarations (the line as written,
// plus what it binds) and the rest of the module. The default export is renamed so several of them
// can live in one module; everything else, named exports included, is left exactly as it is.
function splitEntry(source, index, entryPath) {
  const match = DEFAULT_EXPORT.exec(source);
  if (match === null) {
    throw new Error(`expected one \`export default function\` in ${entryPath}: composing the entries needs it`);
  }
  const local = match[1];
  const name = `__oddEntry${index}${local.length > 0 ? `_${local}` : ''}`;
  const imports = [];
  const body = [];
  for (const line of source.replace(match[0], `function ${name}(`).split('\n')) {
    if (line.startsWith('import ') === false) body.push(line);
    // A type-only import binds nothing at run time and the composer would read it as a default import
    // named `type`, so it is dropped and the `.mts` copy needs no module behind it.
    else if (/^import\s+type\b/.test(line)) continue;
    else imports.push(parseImport(line, entryPath));
  }
  return { imports, body: body.join('\n'), name };
}

// The four shapes an entry may write: `import "url";`, `import d from "url";`,
// `import * as ns from "url";` and `import d, { a as b } from "url";` (in any combination).
function parseImport(statement, entryPath) {
  const bare = /^import\s+(["'])([^"']+)\1\s*;$/.exec(statement);
  if (bare !== null) return { url: bare[2], bindings: [], sideEffect: true };
  const withFrom = /^import\s+(.+?)\s+from\s+(["'])([^"']+)\2\s*;$/.exec(statement);
  if (withFrom === null) {
    throw new Error(`expected a single-line import in ${entryPath}, found: ${statement}`);
  }
  const bindings = [];
  let rest = withFrom[1].trim();
  const named = /\{([^}]*)\}/.exec(rest);
  if (named !== null) {
    rest = rest.replace(named[0], '');
    for (const specifier of named[1].split(',')) {
      const text = specifier.trim();
      if (text.length === 0) continue;
      const parts = text.split(/\s+as\s+/);
      const imported = parts[0].trim();
      const local = (parts.length > 1 ? parts[1] : parts[0]).trim();
      bindings.push({ kind: 'named', imported, local });
    }
  }
  for (const part of rest.split(',')) {
    const text = part.trim();
    if (text.length === 0) continue;
    const namespace = /^\*\s+as\s+([A-Za-z0-9_$]+)$/.exec(text);
    if (namespace !== null) {
      bindings.push({ kind: 'namespace', imported: '*', local: namespace[1] });
      continue;
    }
    if (/^[A-Za-z0-9_$]+$/.test(text)) {
      bindings.push({ kind: 'default', imported: 'default', local: text });
      continue;
    }
    throw new Error(`expected a default or namespace import in ${entryPath}, found: ${text}`);
  }
  return { url: withFrom[3], bindings, sideEffect: false };
}

// The specifier minus this load's cache-busting query: two entries naming the same file are the same
// module, and one binding serves both.
function mergeImport(header, bound, statement, entryPath) {
  const key = statement.url.replace(/\?odd-load=\d+$/, '');
  let group = header.get(key);
  if (group === undefined) {
    group = { url: statement.url, sideEffect: false, named: new Map(), defaults: new Map(), namespaces: new Map() };
    header.set(key, group);
  }
  if (statement.sideEffect) {
    group.sideEffect = true;
    return;
  }
  for (const binding of statement.bindings) {
    const claim = `${key} ${binding.imported}`;
    const owner = bound.get(binding.local);
    if (owner !== undefined && owner !== claim) {
      throw new Error(`${entryPath} binds \`${binding.local}\` to ${binding.imported} of ${key}, and another entry bound that name already: a composed copy needs one binding per name`);
    }
    bound.set(binding.local, claim);
    if (binding.kind === 'named') group.named.set(binding.local, binding.imported);
    else if (binding.kind === 'namespace') group.namespaces.set(binding.local, binding.local);
    else group.defaults.set(binding.local, binding.local);
  }
}

function renderImports(header) {
  const lines = [];
  for (const group of header.values()) {
    const specifier = JSON.stringify(group.url);
    const before = lines.length;
    for (const local of group.namespaces.keys()) lines.push(`import * as ${local} from ${specifier};`);
    for (const local of group.defaults.keys()) lines.push(`import ${local} from ${specifier};`);
    if (group.named.size > 0) {
      const specifiers = [...group.named.entries()].map(([local, imported]) => (local === imported ? imported : `${imported} as ${local}`));
      lines.push(`import { ${specifiers.join(', ')} } from ${specifier};`);
    }
    if (lines.length === before && group.sideEffect) lines.push(`import ${specifier};`);
  }
  return lines.join('\n');
}

function keepFirstDeclaration(text, declaration) {
  const first = text.indexOf(declaration);
  if (first < 0) return text;
  const rest = text.slice(first + declaration.length).split(declaration).join('');
  return text.slice(0, first + declaration.length) + rest;
}

/**
 * The `modules` document a suite wants, or `undefined` for the fixture's own default:
 *   * `undefined` — the two switches this bridge has always stored On, which is what a suite that does
 *     not ask about them expects (with them Off the package registers almost nothing);
 *   * an object — exactly that document, replacing whatever the previous load left (a suite saying
 *     `{ comments: false }` means Comments+ Off, never "the default plus this");
 *   * `null` — no `modules` key at all, which is the first run of a user who never opened the page.
 *
 * The store is a FILE (`gentle-shell/pi-odd-workspace.json` under the scratch config home this fixture
 * sets) and a v2 `StoreSurface` has no `delete`, so "replacing" means removing the document first.
 */
let wantedModuleSwitches;

/**
 * What the store holds as its `modules` document from NOW on: `undefined` restores the fixture's own
 * seed, and anything else is written immediately, so a suite that drives the composed module itself
 * (never through `loadExtension`) reads the same document a real load would.
 */
function setModuleSwitches(modules) {
  wantedModuleSwitches = modules;
  if (modules !== undefined) seedModuleSwitches();
}

// The v2 handle the package declares itself on: where the store every entry reads its switches from
// lives, and the owner every registration is keyed by.
const shellContract = () => require('../../lib/extension-support/shell-contract.ts');

/** The `values` of the owner's document as the contract stores it, or `{}` for a file it cannot read. */
function storedValues(file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    const values = parsed !== null && typeof parsed === 'object' ? parsed.values : undefined;
    return values !== null && typeof values === 'object' && !Array.isArray(values) ? values : {};
  } catch {
    return {};
  }
}

function seedModuleSwitches() {
  try {
    const store = shellContract().shellApi().store;
    const current = storedValues(store.path);
    if (wantedModuleSwitches === undefined) {
      const modules = current.modules !== null && typeof current.modules === 'object' && !Array.isArray(current.modules) ? current.modules : {};
      store.set('modules', { ...modules, worktrees: true, comments: true });
      return;
    }
    // The suite's document REPLACES the `modules` key and keeps every other key the store already
    // holds: a v2 `StoreSurface` has no `delete`, so the file is rewritten with the rest of `values`.
    const kept = { ...current };
    delete kept.modules;
    fs.rmSync(store.path, { force: true });
    for (const [key, value] of Object.entries(kept)) store.set(key, value);
    if (wantedModuleSwitches !== null) store.set('modules', wantedModuleSwitches);
  } catch {
    // A store that cannot be written leaves the switches Off, and a case that needs them sets them.
  }
}

/**
 * What the package REGISTERED on the v2 handle, read the way the host reads it: `buildRows` for one
 * page, `renderSections` for the rail, `resolvePages` for the page list and `reportOf` for what the
 * contract refused. The registry is process-wide, so a case reads it after its load, and every call is
 * a pure read that writes nothing back.
 */
function shellRegistrations() {
  const contract = require('pi-gentle-shell-api/contract');
  const owner = shellContract().SHELL_OWNER;
  return {
    owner,
    rows: (pageId, ctx = {}) => contract.buildRows({ owner, id: pageId }, ctx),
    sections: (ctx = {}) => contract.renderSections(ctx),
    pages: () => contract.resolvePages(),
    report: () => contract.reportOf(owner),
  };
}

/**
 * What every load starts from: the store document the suite asked for (or the fixture's own seed).
 *
 * This package declares itself on the v2 contract, whose handle comes from a real dependency, so there
 * is no slot for a fixture to fill and no published object for an entry to gate on. What a load needs is
 * its switches, and they live in the handle's own store.
 */
function installDefaultShellApi() {
  seedModuleSwitches();
}

// The two issues surfaces are registered ONLY when the local presence probe finds `gh`, so a suite that
// asserts on a surface which exists must not depend on the machine it runs on. That probe is the real
// one — a directory walk over `process.env.PATH`, no child — and the extension compiles its own
// `lib/issues/gh-issues.ts` instance per load (it purges the lib require cache), so a `setGhWhich`
// seam set here could never reach it: PATH is the lever, exactly as it is in production.
//
// `ghPath(mode)` builds the directory that answers the probe — `present` writes an
// executable `gh` stub, `absent` writes nothing — and `withGhPath` puts it on PATH
// for the length of one call and restores the environment afterwards.
function ghPath(mode) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `odd-gh-${mode}-`));
  if (mode === 'present') {
    const file = path.join(dir, process.platform === 'win32' ? 'gh.EXE' : 'gh');
    fs.writeFileSync(file, '#!/bin/sh\nexit 0\n');
    fs.chmodSync(file, 0o755);
  }
  return dir;
}

async function withGhPath(mode, run) {
  const saved = process.env.PATH;
  const dir = ghPath(mode === 'absent' ? 'absent' : 'present');
  // `absent` means NOTHING on PATH: prepending an empty directory would still let
  // the probe find the real `gh` further down, and this suite proves what a host
  // without the CLI registers — which is nothing, so no lookup may succeed.
  process.env.PATH = mode === 'absent' ? dir : `${dir}${path.delimiter}${saved === undefined ? '' : saved}`;
  try {
    settleInstall();
    return await run();
  } finally {
    if (saved === undefined) delete process.env.PATH;
    else process.env.PATH = saved;
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// Load the extension with the injected `pi` double. Returns the registered
// commands and tools keyed by name, exactly as the host received them.
//
// `gh` is present on PATH unless the suite passes `{ gh: false }`, for the same reason — the issues
// surfaces do not exist without it.
async function loadExtension(pi, options: { gh?: boolean } = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  installDefaultShellApi();
  return withGhPath(opts.gh === false ? 'absent' : 'present', () => loadWithPath(pi));
}

// The scratch directories hold what a settled install leaves, for the PATH this load runs under, so a
// session start in a suite that asserts silence has nothing to report: no MCP entry and no agents'
// tools, which is what this package writes now that CodeGraph is not part of it.
function settleInstall() {
  const mcp = path.join(process.env.PI_CODING_AGENT_DIR, 'mcp.json');
  const tools = path.join(process.env.GENTLE_PI_CONFIG_HOME, 'tools.json');
  fs.rmSync(mcp, { force: true });
  fs.writeFileSync(tools, '{}');
}
async function loadWithPath(pi) {
  process.env.GENTLE_WORKTREE_LIB_DIR = LIB_DIR;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odd-worktree-ext-'));
  try {
    const commands = new Map();
    const tools = new Map();
    const messageRenderers = new Map();
    const entryRenderers = new Map();
    const entries = [];
    const hooks = [];
    const host = {
      registerCommand: (name, handler) => { commands.set(name, handler); },
      registerTool: (tool) => { tools.set(tool.name, tool); },
      registerMessageRenderer: (type, renderer) => { messageRenderers.set(type, renderer); },
      registerEntryRenderer: (type, renderer) => { entryRenderers.set(type, renderer); },
      appendEntry: (customType, data) => { entries.push({ customType, data }); },
      on: (event, handler) => { hooks.push([event, handler]); },
      ...pi,
    };
    // One scratch module per entry, in the order Pi loads them, each against the SAME host: a
    // registration the first entry makes is visible to the second, and the merged maps are what
    // the host would hold after loading the directory.
    for (const [index, entryPath] of entryPoints().entries()) {
      const copy = path.join(dir, `${String(index).padStart(2, '0')}-${path.basename(entryPath, '.ts')}.mts`);
      fs.writeFileSync(copy, stubbedSource(entryPath));
      const factory = (await import(pathToFileURL(copy).href)).default;
      factory(host);
    }
    return { commands, tools, messageRenderers, entryRenderers, entries, hooks, host };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

module.exports = {
  LIB_DIR,
  SRC,
  expectedAgentTools,
  entryPoints,
  loadExtension,
  stubbedSource,
  installDefaultShellApi,
  setModuleSwitches,
  shellRegistrations,
  ghPath,
  withGhPath,
};
