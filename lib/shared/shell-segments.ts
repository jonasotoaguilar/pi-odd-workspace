'use strict';
// The ONE shell segmenter: a command string split into the simple commands it runs.
//
// Top-level `&&`, `||`, `;`, `|`, `&` and newlines separate segments; quoted text never does;
// and every `$(...)` substitution contributes its own commands, leaving a `$_` placeholder
// behind. It is not a full shell parser: whatever it cannot follow lands in a segment that
// matches no pattern, so a reader that names commands leaves the call unnamed.
//
// This is the module's whole surface. The bash card's activity classifier that once carried
// this splitter beside it (`lib/bash/`) is not part of this package: no card here paints an
// activity heading, so the readers are this segmenter and the skill-read guard
// (`lib/skills/skill-read-guard.ts`), which needs the quoting-aware split and nothing else.
//
// A second splitter that ignored quoting would read a separator inside a commit message as a
// segment boundary, so every reader of a `bash` command splits it HERE.
//
// Pure: no host, no theme, no clock and no filesystem. Plain CommonJS and no dependency.

// A heredoc hands its body to the program as data, so the body is no part of the text the
// shell acts on: a quoted delimiter (`<<'EOF'`, `<<"EOF"`, `<<\EOF`) keeps it inert, and an
// unquoted one lets the shell expand `$(...)` and backticks inside it.
const HEREDOC_HEADER = /^<<(-?)\s*(?:'([^']*)'|"([^"]*)"|(\\?)([A-Za-z_][\w.-]*))/;

/**
 * Splits a shell command into simple commands. Top-level `&&`, `||`, `;`, `|`, `&`, and
 * newlines separate them; quoted text never does; and every `$(...)` substitution
 * contributes its own commands, leaving a `$_` placeholder behind. Not a full shell
 * parser: whatever it cannot follow lands in a segment that matches no pattern, so the
 * call stays unnamed.
 */
function shellCommandSegments(command) {
  const commands = [];
  let current = '';
  let quote;
  // The heredoc opened on the line being read: its body begins at the next newline.
  let pending;
  for (let i = 0; i < command.length; i += 1) {
    const char = command[i];
    if (pending !== undefined && i === pending.newline && quote === undefined) {
      // The body belongs to the segment that OPENED the heredoc, which may already be in
      // the list when a pipe or `&&` followed the header on the same line.
      const body = command.slice(pending.newline, pending.end);
      if (pending.owner === undefined) current += body;
      else commands[pending.owner] += body;
      i = pending.end - 1;
      pending = undefined;
      continue;
    }
    if (quote === "'") {
      current += char;
      if (char === "'") quote = undefined;
    } else if (char === '\\') {
      current += char + (command[i + 1] === undefined ? '' : command[i + 1]);
      i += 1;
    } else if (char === '$' && command[i + 1] === '(') {
      const end = findSubstitutionEnd(command, i + 2);
      if (end < 0) return [...commands, current + command.slice(i)];
      commands.push(...shellCommandSegments(command.slice(i + 2, end)));
      current += '$_';
      i = end;
    } else if (quote === '"') {
      current += char;
      if (char === '"') quote = undefined;
    } else if (char === "'" || char === '"') {
      quote = char;
      current += char;
    } else if (char === '<' && command[i + 1] === '<' && command[i + 2] !== '<') {
      // A heredoc hands its body to the command as data, so the body belongs to the
      // segment that opens it: its own newlines and separators are never commands of
      // their own. A body this reader cannot delimit is left in place, and the split below
      // reads it as plain text.
      const end = heredocEnd(command, i);
      const header = HEREDOC_HEADER.exec(command.slice(i));
      const newline = header === null ? -1 : command.indexOf('\n', i + header[0].length);
      if (pending !== undefined && header !== null) {
        // A second heredoc on the same line stacks its body behind the first: this reader does
        // not follow that, so the rest is ONE segment it cannot name, never commands of its own.
        return [...commands, current + command.slice(i)];
      }
      if (end === undefined || header === null || newline < 0 || newline >= end) {
        current += char;
      } else {
        // What follows the header on its line (`| head x`, `&& rm y`) is still the shell's
        // own text and is read as commands; only the body after the newline is data.
        current += header[0];
        pending = { newline, end, owner: undefined };
        i += header[0].length - 1;
      }
    } else if (char === '#' && (current === '' || /[\s;&|(]$/.test(current))) {
      // A comment runs to the end of its line and is never a command.
      while (i + 1 < command.length && command[i + 1] !== '\n') i += 1;
    } else if (isSeparator(command, i)) {
      if (pending !== undefined && pending.owner === undefined) pending.owner = commands.length;
      commands.push(current);
      current = '';
      if ((char === '|' || char === '&') && command[i + 1] === char) i += 1;
    } else {
      current += char;
    }
  }
  commands.push(current);
  return commands;
}

/**
 * Where the heredoc that opens at `start` ends — the index just past its delimiter line —
 * or undefined when this reader cannot delimit it: a header it cannot read, or a delimiter
 * line that never comes.
 */
function heredocEnd(command, start) {
  const header = /^<<(-?)\s*(?:'([^']*)'|"([^"]*)"|\\?([A-Za-z_][\w.-]*))/.exec(command.slice(start));
  if (header === null) return undefined;
  const delimiter = header[2] ?? header[3] ?? header[4];
  if (delimiter === undefined || delimiter === '') return undefined;
  // `<<-` strips the leading tabs of every line of the body, the delimiter's own included.
  const stripTabs = header[1] === '-';
  let newline = command.indexOf('\n', start + header[0].length);
  while (newline >= 0) {
    const lineStart = newline + 1;
    const lineEnd = command.indexOf('\n', lineStart);
    const end = lineEnd < 0 ? command.length : lineEnd;
    const line = command.slice(lineStart, end);
    if ((stripTabs ? line.replace(/^\t+/, '') : line) === delimiter) return end;
    newline = lineEnd;
  }
  return undefined;
}

// `&` inside a redirection (`2>&1`, `&>/dev/null`) is not a separator.
function isSeparator(command, i) {
  const char = command[i];
  if (char === '&') return command[i - 1] !== '>' && command[i + 1] !== '>';
  return char === ';' || char === '|' || char === '\n';
}

// Index of the `)` closing a `$(` whose body starts at `start`, or -1.
function findSubstitutionEnd(command, start) {
  let depth = 1;
  let quote;
  // The heredoc whose header line is still being read: its body begins at the newline that
  // ends that line. Only the body is data — the header line is still the shell's own text, so
  // a `)` on it counts and its quotes are read normally.
  let body;
  for (let i = start; i < command.length; i += 1) {
    if (body !== undefined && i >= body.newline) {
      i = body.end - 1;
      body = undefined;
      continue;
    }
    const char = command[i];
    if (quote) {
      if (char === quote) quote = undefined;
      else if (char === '\\' && quote === '"') i += 1;
    } else if (char === '\\') i += 1;
    else if (char === '<' && command[i + 1] === '<' && command[i + 2] !== '<' && command[i - 1] !== '<') {
      // A heredoc body is data the shell hands over, never text it acts on: a quote or a
      // parenthesis inside one cannot close the substitution that wraps it, so the scan
      // resumes past the body. Without this, one apostrophe in a PR body hid the `)` of the
      // `$( … )` around it, and the body — backticks and all — stayed in the segment as text
      // the shell acts on. `<<<` is a herestring, not a header, so both `<` are refused. A
      // header this reader cannot delimit stays the plain text it is.
      const end = heredocEnd(command, i);
      const header = HEREDOC_HEADER.exec(command.slice(i));
      const newline = header === null ? -1 : command.indexOf('\n', i + header[0].length);
      if (body === undefined && end !== undefined && header !== null && newline >= 0 && newline < end) body = { newline, end };
    } else if (char === "'" || char === '"') quote = char;
    else if (char === '(') depth += 1;
    else if (char === ')' && (depth -= 1) === 0) return i;
  }
  return -1;
}

module.exports = {
  shellCommandSegments,
};
