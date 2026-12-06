import assert from 'node:assert/strict';

import {
  APP,
  MODULE,
  REMIND,
  SILENT,
  STOP,
  TEST_FILE,
  TRIED,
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
const A_TEST = "it('adds an order', () => {});";
const IMPORTS = "import { describe, it, test } from 'vitest';\n";
const component = (body) => `export function Orders() {\n  return (\n    ${body}\n  );\n}\n`;

cases(
  'an ESLint directive above a line',
  [
    ['no rule and no reason', STOP, '// eslint-disable-next-line'],
    ['a rule, no reason', STOP, '// eslint-disable-next-line no-console'],
    ['no rule, with a reason', STOP, `// eslint-disable-next-line -- ${REASON}`],
    ['a rule and a reason', SILENT, `// eslint-disable-next-line no-console -- ${REASON}`],
    [
      'a block comment with a rule and a reason',
      SILENT,
      `/* eslint-disable-next-line no-console -- ${REASON} */`,
    ],
    ['a why, no Tried sentence', STOP, `// eslint-disable-next-line no-console -- ${WHY}`],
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
    [
      'a second Tried with no but',
      STOP,
      `// eslint-disable-next-line no-console -- ${REASON} Tried a stub.`,
    ],
    [
      'a reason after one dash, which ESLint reads as rule names',
      STOP,
      `// eslint-disable-next-line no-console - ${REASON}`,
    ],
  ],
  (want, directive) => answers(editCall(MODULE, LOG, `${directive}\n${LOG}`), want),
);

cases(
  'an ESLint directive in other places',
  [
    ['at the end of the line, no reason', STOP, `${LOG} // eslint-disable-line no-console`],
    [
      'at the end of the line, with a reason',
      SILENT,
      `${LOG} // eslint-disable-line no-console -- ${REASON}`,
    ],
    ['for the whole file, no reason', STOP, `/* eslint-disable no-console */\n${LOG}`],
    [
      'for the whole file, with a reason',
      SILENT,
      `/* eslint-disable no-console -- ${REASON} */\n${LOG}`,
    ],
    ['a rule set in a comment, no reason', STOP, `/* eslint no-console: "off" */\n${LOG}`],
    [
      'a rule set in a comment, with a reason',
      SILENT,
      `/* eslint no-console: "off" -- ${REASON} */\n${LOG}`,
    ],
    ['eslint-enable, which skips nothing', SILENT, `${LOG}\n/* eslint-enable no-console */`],
    ['a global declared for ESLint', SILENT, `/* global process */\n${LOG}`],
    [
      'a line comment that starts with eslint, which ESLint reads as no directive',
      REMIND,
      `// eslint needs the parser option for this file\n${LOG}`,
    ],
    [
      'eslint-disable in a line comment, which ESLint does not read',
      REMIND,
      `// eslint-disable no-console\n${LOG}`,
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
  'a reason on the comment lines above an ESLint directive',
  [
    [
      'on the lines above',
      REMIND,
      `// The boot banner prints before the logger exists.\n// ${TRIED}`,
    ],
    [
      'a Tried sentence wrapped over two lines',
      REMIND,
      '// The boot banner prints before the logger exists.\n// Tried the logger, but it is\n//   built later.',
    ],
    [
      'code between the reason and the directive',
      STOP,
      `// The boot banner prints before the logger exists. ${TRIED}\nconst ready = true;`,
    ],
    ['a reason whose first word is exported', REMIND, `// exported for the tests. ${TRIED}`],
    [
      'a reason whose second line starts with global',
      REMIND,
      `// The boot banner prints before the\n// global logger exists. ${TRIED}`,
    ],
    [
      'a reason whose second line starts with eslint',
      REMIND,
      `// The boot banner prints before the logger exists, and\n// eslint has no logger rule for it. ${TRIED}`,
    ],
  ],
  (want, above) =>
    answers(
      editCall(MODULE, LOG, `${above}\n// eslint-disable-next-line no-console\n${LOG}`),
      want,
    ),
);

cases(
  'a TypeScript directive',
  [
    ['@ts-ignore, even with a reason', STOP, `// @ts-ignore ${REASON}`],
    ['@ts-expect-error, no reason', STOP, '// @ts-expect-error'],
    ['@ts-expect-error with a reason', SILENT, `// @ts-expect-error ${REASON}`],
    ['@ts-expect-error with a why only', STOP, `// @ts-expect-error ${WHY}`],
    ['@ts-nocheck, no reason', STOP, '// @ts-nocheck'],
    ['@ts-nocheck with a reason', SILENT, `// @ts-nocheck ${REASON}`],
    [
      '@ts-nocheck with the reason on the lines above',
      REMIND,
      `// The generated client has no types.\n// ${TRIED}\n// @ts-nocheck`,
    ],
    ['@ts-check, which skips nothing', SILENT, '// @ts-check'],
  ],
  (want, directive) => answers(editCall(MODULE, WRONG, `${directive}\n${WRONG}`), want),
);

cases(
  'a Prettier directive',
  [
    ['prettier-ignore, no reason', STOP, '// prettier-ignore'],
    [
      'a reason after it, which stops Prettier reading the directive',
      STOP,
      `// prettier-ignore ${REASON}`,
    ],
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
    ['v8 ignore next 3 with a reason', SILENT, `/* v8 ignore next 3 -- ${REASON} */`],
    ['v8 ignore if, no reason', STOP, '/* v8 ignore if */'],
    ['v8 ignore start, no reason', STOP, '/* v8 ignore start */'],
    ['v8 ignore stop, which ends a skip', SILENT, '/* v8 ignore stop */'],
    ['istanbul ignore next, no reason', STOP, '/* istanbul ignore next */'],
    ['istanbul ignore else with a reason', SILENT, `/* istanbul ignore else -- ${REASON} */`],
    ['c8 ignore next, no reason', STOP, '/* c8 ignore next */'],
  ],
  (want, hint) =>
    answers(editCall(MODULE, 'if (ready) start();', `${hint}\nif (ready) start();`), want),
);

cases(
  'a duplication marker',
  [
    ['jscpd:ignore-start, no reason', STOP, '// jscpd:ignore-start'],
    ['jscpd:ignore-start with a reason', SILENT, `// jscpd:ignore-start ${REASON}`],
    ['jscpd:ignore-end, which ends a skip', SILENT, '// jscpd:ignore-end'],
  ],
  (want, marker) => answers(editCall(MODULE, LOG, `${marker}\n${LOG}`), want),
);

cases(
  'a skipped test',
  [
    ['it.skip', STOP, "it.skip('adds an order', () => {});"],
    ['it.only', STOP, "it.only('adds an order', () => {});"],
    ['it.todo', STOP, "it.todo('adds an order');"],
    ['it.fails', STOP, "it.fails('adds an order', () => {});"],
    ['it.skipIf', STOP, "it.skipIf(isCi)('adds an order', () => {});"],
    ['it.concurrent.skip', STOP, "it.concurrent.skip('adds an order', () => {});"],
    ['test.skip', STOP, "test.skip('adds an order', () => {});"],
    ['describe.skip', STOP, "describe.skip('orders', () => {});"],
    ['describe.only', STOP, "describe.only('orders', () => {});"],
    [
      'it.skip with the reason on the lines above',
      REMIND,
      `// The payment sandbox is down on Sundays.\n// ${TRIED}\nit.skip('adds an order', () => {});`,
    ],
    [
      'it.skip with the reason on its line',
      REMIND,
      `it.skip('adds an order', () => {}); // The sandbox is down. ${TRIED}`,
    ],
    ['it.each, which skips nothing', REMIND, "it.each([1, 2])('adds %i orders', () => {});"],
    ['a skip method of another object', SILENT, 'queue.skip(order);'],
  ],
  (want, test) => answers(editCall(TEST_FILE, A_TEST, test, `${IMPORTS}${A_TEST}`), want),
);

cases(
  'a skip the edit does not add',
  [
    [
      'code changed below an old directive',
      '// eslint-disable-next-line no-console\nconsole.log(1);',
      '// eslint-disable-next-line no-console\nconsole.log(2);',
    ],
    [
      'an old directive indented with its block',
      '// @ts-expect-error\nrun();',
      'if (ready) {\n  // @ts-expect-error\n  run();\n}',
    ],
    ['a directive inside a string', LOG, "const hint = '// eslint-disable-next-line';"],
    ['a directive inside a template string', LOG, 'const hint = `\n// @ts-ignore\n`;'],
  ],
  (old, fresh) => answers(editCall(MODULE, old, fresh), SILENT),
);

cases(
  'a directive in JSX',
  [
    [
      'in a JSX comment, no reason',
      STOP,
      '<main>\n      {/* eslint-disable-next-line react/no-danger */}\n      <p />\n    </main>',
    ],
    [
      'in a JSX comment, with a reason',
      SILENT,
      `<main>\n      {/* eslint-disable-next-line react/no-danger -- ${REASON} */}\n      <p />\n    </main>`,
    ],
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
      'the reason in a JSX comment above prettier-ignore',
      REMIND,
      `<main>\n      {/* The matrix reads as rows. ${TRIED} */}\n      {/* prettier-ignore */}\n      <p />\n    </main>`,
    ],
    [
      'the reason in a JSX comment over two lines',
      REMIND,
      `<main>\n      {/* The matrix reads as rows.\n          ${TRIED} */}\n      {/* prettier-ignore */}\n      <p />\n    </main>`,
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
  [['prettier-ignore', '{/* prettier-ignore */}', 'In JSX, a comment line is `{/* <reason> */}`']],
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
    [
      'an ESLint directive',
      '// eslint-disable-next-line no-console',
      '// eslint-disable-next-line <rule> -- <reason>',
    ],
    ['@ts-ignore', '// @ts-ignore', '// @ts-expect-error <reason>'],
    ['prettier-ignore', '// prettier-ignore', '// prettier-ignore must stand alone'],
    ['a coverage hint', '/* v8 ignore next 3 */', '/* v8 ignore next 3 -- <reason> */'],
  ],
  (directive, form) => {
    const text = says(writeCall(MODULE, `${directive}\n${LOG}\n`));
    assert.ok(text.includes(`\`${directive}\``), text);
    assert.ok(text.includes(form), text);
    assert.ok(text.includes('Tried <alternative>, but <why it was discarded>'), text);
  },
);

cases(
  'two skips in one edit',
  [
    [
      'each is listed, in the order of its line',
      `// @ts-ignore\n${WRONG}\n// prettier-ignore\n${LOG}\n`,
    ],
  ],
  (content) => {
    const text = says(writeCall(MODULE, content));
    assert.ok(text.indexOf('- `// @ts-ignore`') < text.indexOf('- `// prettier-ignore`'), text);
    assert.ok(text.includes('- `// @ts-ignore`'), text);
    assert.equal(text.split('Stopped by the practices hook').length, 2, text);
  },
);
