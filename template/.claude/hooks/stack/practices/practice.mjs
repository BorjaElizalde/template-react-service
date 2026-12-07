// From the react-service template: change the template, not this copy.

export function stop(text) {
  return { level: 'stop', text };
}

export function remind(text) {
  return { level: 'remind', text };
}

export function short(line) {
  const trimmed = line.trimStart();
  return trimmed.length <= 90 ? trimmed : `${trimmed.slice(0, 87)}...`;
}

export function andMore(items) {
  return items.length > 1 ? ` (and ${items.length - 1} more)` : '';
}

export const DURABILITY =
  "Will it still be true, and still make sense, in a year, to a reader who never saw today's" +
  ' change? Say what holds, not what changed: no versions it moved from, no past bugs, no' +
  ' "now", "no longer", "since" or "used to".';

// The tools that check the code, whose docs a stop sends the agent to first.
const CHECKERS = [
  'ESLint',
  'typescript-eslint',
  'TypeScript',
  'Prettier',
  'Vitest',
  'Playwright',
  'knip',
  'jscpd',
  'gitleaks',
];

// A Tried sentence starts the text or follows a full stop or a line break.
const TRIED = /(?:^|[.\n])\s*tried\s/i;

export function reasonForm(text) {
  const [why, ...tried] = text.split(TRIED);
  return (
    tried.length > 0 &&
    /[a-z]/i.test(why) &&
    tried.every((sentence) => /\bbut\s+\S/i.test(sentence))
  );
}

export function reasonSteps(doing, it) {
  return (
    `First stop and check whether ${doing} is really the only way. Read the current` +
    ` documentation: the rule's page in the tool's docs (${CHECKERS.join(', ')}) and the docs` +
    ' of any library involved; a newer version often adds a setting, an idiom or a typed API' +
    ' that makes the skip unnecessary. Then look for a cleaner approach: fix the code so the' +
    " check passes, narrow the construct, restructure, or use the idiom the rule's docs give as" +
    ` its fix. If one works, use it and drop ${it}.\n` +
    `Keep ${it} only if no approach leaves the project easier to maintain. Its reason then says` +
    ' why this is the most maintainable option and why each alternative was discarded, in this' +
    ' form: <why this is right here>. Tried <alternative>, but <why it was discarded>. Write' +
    ' one "Tried ..., but ..." sentence per alternative, the rule\'s documented fix among them.' +
    ' The hook checks only this form; review judges whether the reason holds.\n'
  );
}
