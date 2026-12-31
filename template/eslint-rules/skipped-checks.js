// From the react-service template: change the template, not this copy.

// What ESLint, TypeScript, Prettier, the coverage parser of Vitest and jscpd read as a skipped
// check, beside the directives that ESLint lists itself.
const SKIPS = [
  /^\/\*\s*eslint\s/,
  // TypeScript reads the last line of a block comment.
  /(?:^|\n)[\s*/]*@ts-(?:expect-error|nocheck)\b(?=.*$)/,
  /^\/[/*]\s*prettier-ignore\s*(?:\*\/)?$/,
  /^\/[/*][\s*]*(?:istanbul|[cv]8|node:coverage)\s+ignore\s+(?:if|else|next|file)\b/,
  // The parser reads `start` anywhere in a comment.
  /\b(?:istanbul|[cv]8|node:coverage)\s+ignore\s+start\b/,
  /^\/[/*][\s*]*jscpd:ignore-start\b/,
];
const TRIED = /(?:^|[.\n])[\s*]*tried\s/i;

export default {
  meta: {
    type: 'problem',
    docs: {
      description:
        'A comment that skips a check names the rules it switches off and gives a reason',
    },
    schema: [],
    messages: {
      unnamed:
        'This directive switches off every rule, which no reason can cover. Name the rules, or change the code so that it passes them.',
      unreasoned:
        'This comment skips a check without a reason in the required form. First look for a change that passes the check. If none leaves the code easier to maintain, write the reason after the directive (in one of ESLint, after ` -- `) or on the comment lines directly above it: <why this is right here>. Tried <alternative>, but <why it was discarded>. See the skipped-checks rules in .claude/rules/.',
    },
  },
  create(context) {
    return {
      Program() {
        const skips = skipsIn(context.sourceCode);
        const wordsAbove = wordsAboveIn(context.sourceCode, skips);
        for (const { comment, words, unnamed } of skips) {
          const loc = beforeItsLine(comment);
          if (unnamed) {
            context.report({ loc, messageId: 'unnamed' });
          } else if (!isReason(words) && !isReason(wordsAbove(comment))) {
            context.report({ loc, messageId: 'unreasoned' });
          }
        }
      },
    };
  },
};

// Each comment that skips a check, with the words it holds beside its directive.
function skipsIn(sourceCode) {
  const disables = sourceCode
    .getDisableDirectives()
    .directives.filter(({ type }) => type !== 'enable')
    .map(({ node, value, justification }) => ({
      comment: node,
      words: justification,
      unnamed: value === '',
    }));
  const others = sourceCode.getAllComments().flatMap((comment) => {
    const text = sourceCode.getText(comment);
    const skip = SKIPS.find((pattern) => pattern.test(text));
    return skip ? [{ comment, words: text.replace(skip, '') }] : [];
  });
  return [...disables, ...others];
}

// Gives the words of the comment lines directly above a comment. It passes over another skip, whose
// words are its own reason.
function wordsAboveIn(sourceCode, skips) {
  const skipping = new Set(skips.map(({ comment }) => comment));
  const byLastLine = new Map(
    sourceCode
      .getAllComments()
      .filter((comment) => standsAlone(sourceCode, comment))
      .map((comment) => [comment.loc.end.line, comment]),
  );
  return function wordsAbove({ loc }) {
    const above = byLastLine.get(loc.start.line - 1);
    if (above === undefined) return '';
    return `${wordsAbove(above)}\n${skipping.has(above) ? '' : above.value}`;
  };
}

// In JSX, a brace opens a comment line.
function standsAlone({ lines }, { loc }) {
  return /^\s*\{?$/.test(lines[loc.start.line - 1].slice(0, loc.start.column));
}

function isReason(words) {
  const [why, ...tried] = words.split(TRIED);
  return (
    /\p{L}/u.test(why) &&
    tried.length > 0 &&
    tried.every((sentence) => /\bbut\s+[^\s*]/i.test(sentence))
  );
}

// ESLint drops each report that a directive's range holds, and this rule judges the directive. No
// range starts before the first column of a line, so the report does.
function beforeItsLine({ loc }) {
  return { start: { line: loc.start.line, column: -1 }, end: loc.end };
}
