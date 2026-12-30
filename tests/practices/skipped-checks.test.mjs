import assert from 'node:assert/strict';

import {
  APP,
  MODULE,
  REMIND,
  SILENT,
  STOP,
  TEST_FILE,
  TRIED,
  answer,
  answers,
  cases,
  editCall,
  says,
  writeCall,
} from './guard.mjs';

const WHY = 'the boot banner prints before the logger exists.';
const REASON = `${WHY} ${TRIED}`;
const LOG = "console.log('ready');";
const WRONG = "export const count: number = 'three';";
const component = (body) => `export function Orders() {\n  return (\n    ${body}\n  );\n}\n`;
// A test whose template strings hold the text of comments, as a test of generated code does.
const GENERATED_TEST =
  "import { expect, it } from 'vitest';\nit('writes the header', () => {\n" +
  '  const header = `// Generated file.\n`;\n' +
  '  const expected = `/* eslint-disable */\nexport const a = 1;\n`;\n' +
  '  expect(generate()).toBe(header + expected);\n});\n';

cases(
  'an ESLint directive above a line',
  [
    ['a rule, no reason', STOP, '// eslint-disable-next-line no-console'],
    ['no rule, with a reason', STOP, `// eslint-disable-next-line -- ${REASON}`],
    ['a rule and a reason', SILENT, `// eslint-disable-next-line no-console -- ${REASON}`],
    [
      'Tried with no but',
      STOP,
      `// eslint-disable-next-line no-console -- ${WHY} Tried the logger.`,
    ],
    [
      'Tried with no why before it',
      STOP,
      '// eslint-disable-next-line no-console -- Tried the logger, but it is built later.',
    ],
  ],
  (want, directive) => answers(editCall(MODULE, LOG, `${directive}\n${LOG}`), want),
);

cases(
  'an ESLint directive in other places',
  [
    ['at the end of the line, no reason', STOP, `${LOG} // eslint-disable-line no-console`],
    ['a rule set in a comment, no reason', STOP, `/* eslint no-console: "off" */\n${LOG}`],
    ['a rule raised to error alone', SILENT, `/* eslint no-console: "error" */\n${LOG}`],
    [
      "a rule set to error with options, which replace the config's",
      STOP,
      `/* eslint no-restricted-syntax: ["error", "WithStatement"] */\n${LOG}`,
    ],
    [
      'a setting ESLint cannot read, which may switch any rule off',
      STOP,
      `/* eslint no-console: error no-alert: off */\n${LOG}`,
    ],
    ['eslint-enable, which skips nothing', SILENT, `${LOG}\n/* eslint-enable no-console */`],
    [
      'a line comment that starts with eslint, which ESLint reads as no directive',
      REMIND,
      `// eslint needs the parser option for this file\n${LOG}`,
    ],
    [
      'eslint-disable in a doc comment, which ESLint does not read',
      REMIND,
      `/** eslint-disable no-console */\n${LOG}`,
    ],
  ],
  (want, content) => answers(editCall(MODULE, LOG, content), want),
);

cases(
  'a TypeScript directive',
  [
    ['@ts-ignore, even with a reason', STOP, `// @ts-ignore ${REASON}`],
    ['@ts-expect-error with a reason', SILENT, `// @ts-expect-error ${REASON}`],
    ['@ts-nocheck, no reason', STOP, '// @ts-nocheck'],
    ['@ts-check, which skips nothing', SILENT, '// @ts-check'],
    ['@ts-ignore on the last line of a block comment', STOP, '/* typed later\n   @ts-ignore */'],
    [
      '@ts-expect-error on the last line of a block comment, after its reason',
      REMIND,
      `/* ${REASON}\n   @ts-expect-error */`,
    ],
  ],
  (want, directive) => answers(editCall(MODULE, WRONG, `${directive}\n${WRONG}`), want),
);

cases(
  'a TypeScript directive that TypeScript does not read',
  [['@ts-nocheck below code', `${WRONG}\n// @ts-nocheck`]],
  (content) => answers(editCall(MODULE, WRONG, content), SILENT),
);

cases(
  'a Prettier directive',
  [
    ['prettier-ignore, no reason', STOP, '// prettier-ignore'],
    [
      'the reason on the lines above',
      REMIND,
      `// The matrix reads as rows.\n// ${TRIED}\n// prettier-ignore`,
    ],
    [
      'another directive between the reason and it',
      REMIND,
      `// The matrix reads as rows.\n// ${TRIED}\n// @ts-expect-error ${REASON}\n// prettier-ignore`,
    ],
  ],
  (want, directive) =>
    answers(editCall(MODULE, 'const m = [1, 0];', `${directive}\nconst m = [1, 0];`), want),
);

cases(
  'a coverage hint',
  [
    ['v8 ignore next, no reason', STOP, '/* v8 ignore next */'],
    ['v8 ignore next with a reason', SILENT, `/* v8 ignore next -- ${REASON} */`],
    ['v8 ignore stop, which ends a skip', SILENT, '/* v8 ignore stop */'],
    [
      'v8 ignore start in a string, which Vitest still reads',
      STOP,
      "const hint = 'v8 ignore start';",
    ],
  ],
  (want, hint) =>
    answers(editCall(MODULE, 'if (ready) start();', `${hint}\nif (ready) start();`), want),
);

// A pattern that backtracks takes seconds on this setting, and one that does not about a
// millisecond, so the bound holds on a machine a hundred times slower.
cases(
  'a setting the hook reads within two seconds',
  [['a long run of spaces after its colon', `/* eslint no-console:${' '.repeat(100_000)}x */`]],
  (setting) => {
    const edit = writeCall(MODULE, `${setting}\n${LOG}\n`, `${LOG}\n`);
    answers(edit, STOP);
    const started = performance.now();
    answer(edit);
    const took = performance.now() - started;
    assert.ok(took < 2000, `${Math.round(took)} ms`);
  },
);

cases(
  'a duplication marker',
  [
    ['jscpd:ignore-start, no reason', STOP, '// jscpd:ignore-start'],
    ['jscpd:ignore-start with a reason', SILENT, `// jscpd:ignore-start ${REASON}`],
  ],
  (want, marker) => answers(editCall(MODULE, LOG, `${marker}\n${LOG}`), want),
);

cases(
  'a skip judged against the file before the edit',
  [
    [
      'code changed below an old bare directive',
      SILENT,
      '// eslint-disable-next-line no-console\nconsole.log(1);\n',
      '// eslint-disable-next-line no-console\nconsole.log(2);\n',
    ],
    [
      'a second bare prettier-ignore, the first with its reason above',
      STOP,
      `// ${REASON}\n// prettier-ignore\nconst m = [1, 0];\n`,
      `// ${REASON}\n// prettier-ignore\nconst m = [1, 0];\n// prettier-ignore\nconst n = [0, 1];\n`,
    ],
  ],
  (want, before, after) => answers(writeCall(MODULE, after, before), want),
);

cases(
  'a skip in a file that does not parse after the edit',
  [
    [
      'a deleted line that opened a template string, whose text then reads as a directive',
      SILENT,
      TEST_FILE,
      GENERATED_TEST,
      GENERATED_TEST.replace('  const header = `// Generated file.\n', ''),
    ],
  ],
  (want, rel, before, after) => answers(writeCall(rel, after, before), want),
);

cases(
  'a directive in JSX',
  [
    [
      'as JSX text, which no tool reads',
      SILENT,
      '<main>\n      // eslint-disable-next-line\n    </main>',
    ],
    [
      'the reason in a JSX comment above',
      REMIND,
      `<main>\n      {/* ${REASON} */}\n      {/* eslint-disable-next-line react/no-danger */}\n      <p />\n    </main>`,
    ],
    [
      'the reason in a JSX comment beside markup',
      STOP,
      `<main>\n      <p>{/* The matrix reads as rows. ${TRIED} */}</p>\n      {/* prettier-ignore */}\n      <p />\n    </main>`,
    ],
  ],
  (want, markup) => answers(editCall(APP, component('<main />'), component(markup)), want),
);

cases(
  'what a stop says in JSX',
  [['the form of a coverage hint', '{/* v8 ignore next */}', '{/* v8 ignore next -- <reason> */}']],
  (directive, words) => {
    const markup = `<main>\n      ${directive}\n      <p />\n    </main>`;
    const text = says(editCall(APP, component('<main />'), component(markup)));
    assert.ok(text.includes(`\`${directive}\``), text);
    assert.ok(text.includes(words), text);
  },
);

cases(
  'what a stop says',
  [
    ['@ts-ignore', '// @ts-ignore', '// @ts-expect-error <reason>'],
    [
      'a coverage range, which Vitest ends at stop',
      '/* v8 ignore start */',
      '/* v8 ignore start -- <reason> */, and /* v8 ignore stop */ after the code',
    ],
  ],
  (directive, form) => {
    const text = says(writeCall(MODULE, `${directive}\n${LOG}\n`));
    assert.ok(text.includes(`\`${directive}\``), text);
    assert.ok(text.includes(form), text);
    assert.ok(text.includes('Tried <alternative>, but <why it was discarded>'), text);
  },
);

cases(
  'the line a stop lists',
  [
    [
      'eslint-disable on the second line of a block comment',
      `/*\n  eslint-disable no-console\n*/\n${LOG}\n`,
      '- `eslint-disable no-console`',
    ],
  ],
  (content, listed) => {
    const text = says(writeCall(MODULE, content));
    assert.ok(text.includes(listed), text);
  },
);
