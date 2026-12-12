'use strict';
// Text width, decided the way a terminal decides it: what a row shows and how many columns it takes.
//
// Moved here from `lib/bash/bash-frame.ts`, which this package does not ship. The behaviour is
// unchanged: SGR and OSC-8 are skipped, combining marks take no column, East Asian wide and emoji
// take two.

const ESCAPE = /\u001b\[[0-9;]*m|\u001b\]8;;[^\u0007\u001b]*(?:\u0007|\u001b\\)/uy;

/** The row's visible characters with their raw offsets (SGR and OSC-8 skipped). */
function visibleChars(line: string): Array<{ char: string; raw: number }> {
  const chars: Array<{ char: string; raw: number }> = [];
  let index = 0;
  while (index < line.length) {
    if (line[index] === '\u001b') {
      ESCAPE.lastIndex = index;
      const escape = ESCAPE.exec(line);
      if (escape !== null) {
        index += escape[0].length;
        continue;
      }
    }
    const char = String.fromCodePoint(line.codePointAt(index) as number);
    chars.push({ char, raw: index });
    index += char.length;
  }
  return chars;
}

/** Columns one character takes: combining marks none, East Asian wide and emoji two. */
function charColumns(char: string): number {
  const code = char.codePointAt(0) as number;
  if (/\p{M}/u.test(char) || code === 0x200d || (code >= 0xfe00 && code <= 0xfe0f)) return 0;
  if (
    (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe30 && code <= 0xfe6f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6) ||
    (code >= 0x1f300 && code <= 0x1faff)
  ) {
    return 2;
  }
  return 1;
}

const textColumns = (text: string): number => Array.from(text).reduce((sum, char) => sum + charColumns(char), 0);
const rowColumns = (line: string): number => visibleChars(line).reduce((sum, entry) => sum + charColumns(entry.char), 0);

module.exports = { visibleChars, charColumns, textColumns, rowColumns };
