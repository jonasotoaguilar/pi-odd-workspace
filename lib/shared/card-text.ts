'use strict';
// Text as a card draws it. Tool output can carry the escape sequences a colouring CLI printed; a card
// draws text, so they are removed rather than interpreted. Tabs and newlines stay: they are the
// card's own layout.
//
// Moved here from `lib/codegraph/codegraph-card-preview.ts`, which this package does not ship. The
// behaviour is unchanged: the same three regexes, in the same order.

const ANSI_ESCAPE = /\u001B(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007\u001B]*(?:\u0007|\u001B\\)?|[@-Z\\-_])/g;
const CONTROL_CHARACTER = /[\u0000-\u0008\u000B-\u001F\u007F]/g;

/** Text as the card draws it: what the tool printed, without the terminal sequences around it. */
function cardText(value: unknown): string {
  return typeof value === 'string' ? value.replace(ANSI_ESCAPE, '').replace(CONTROL_CHARACTER, '') : '';
}

module.exports = { cardText };
