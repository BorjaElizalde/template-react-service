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
const OPEN_BEFORE = 'export const ready = true;\n';
// A test whose template strings hold the text of comments, as a test of generated code does.
const GENERATED_TEST =
  `${IMPORTS}it('writes the header', () => {\n  const header = \`// Generated file.\n\`;\n` +
  '  const expected = `/* eslint-disable */\nexport const a = 1;\n`;\n' +
  '  expect(generate()).toBe(header + expected);\n});\n';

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
    ['a rule raised to error alone', SILENT, `/* eslint no-console: "error" */\n${LOG}`],
    [
      "a rule set to error with options, which replace the config's",
      STOP,
      `/* eslint no-restricted-syntax: ["error", "WithStatement"] */\n${LOG}`,
    ],
    [
      'a rule set to error with an empty list',
      STOP,
      `/* eslint no-restricted-imports: ["error", {"paths": []}] */\n${LOG}`,
    ],
    [
      'a setting ESLint cannot read, which may switch any rule off',
      STOP,
      `/* eslint no-console: error no-alert: off */\n${LOG}`,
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
    ['@ts-ignore on the last line of a block comment', STOP, '/* typed later\n   @ts-ignore */'],
    [
      '@ts-expect-error on the last line of a block comment, no reason',
      STOP,
      '/* typed later\n   @ts-expect-error */',
    ],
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
  [
    ['@ts-nocheck below code', `${WRONG}\n// @ts-nocheck`],
    ['@ts-nocheck in a block comment', `/* @ts-nocheck */\n${WRONG}`],
    [
      '@ts-ignore on the first line of a block comment',
      `/* @ts-ignore\n   typed later */\n${WRONG}`,
    ],
  ],
  (content) => answers(editCall(MODULE, WRONG, content), SILENT),
);

cases(
  'a Prettier directive',
  [
    ['prettier-ignore, no reason', STOP, '// prettier-ignore'],
    [
      'a reason after it, which stops Prettier reading the directive',
      REMIND,
      `// prettier-ignore ${REASON}`,
    ],
    ['in a doc comment, which Prettier does not read', REMIND, '/** prettier-ignore */'],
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
    ['v8 ignore next with a reason but no --', STOP, `/* v8 ignore next ${REASON} */`],
    ['node:coverage ignore next, no reason', STOP, '/* node:coverage ignore next */'],
    ['node:coverage ignore start, no reason', STOP, '/* node:coverage ignore start */'],
    ['node:coverage ignore file, no reason', STOP, '/* node:coverage ignore file */'],
    [
      'v8 ignore start after other words, which Vitest still reads',
      STOP,
      '// The branch below runs only in production: v8 ignore start',
    ],
    ['v8 ignore start after @preserve', STOP, '/* @preserve v8 ignore start */'],
    [
      'v8 ignore start in a string, which Vitest still reads',
      STOP,
      "const hint = 'v8 ignore start';",
    ],
    ['v8 ignore end, which Vitest does not read', REMIND, '/* v8 ignore end */'],
    [
      'v8 ignore start with its reason over the lines of its comment',
      SILENT,
      `/* v8 ignore start -- The branch runs only in production.\n   ${TRIED} */`,
    ],
  ],
  (want, hint) =>
    answers(editCall(MODULE, 'if (ready) start();', `${hint}\nif (ready) start();`), want),
);

const REASONED_SKIPS = Array.from(
  { length: 16_000 },
  (_, at) => `// ${REASON}\n// eslint-disable-next-line no-console\nconsole.log(${at});\n`,
).join('');

// A check whose time grows with the square of the input takes several seconds on each of these.
cases(
  'an edit the hook judges within two seconds',
  [
    [
      'a setting with a long run of spaces after its colon',
      STOP,
      `${LOG}\n`,
      `/* eslint no-console:${' '.repeat(100_000)}x */\n${LOG}\n`,
    ],
    [
      'one line changed in a file with 16,000 reasoned skips',
      SILENT,
      `${REASONED_SKIPS}export const total = 1;\n`,
      `${REASONED_SKIPS}export const total = 2;\n`,
    ],
  ],
  (want, before, after) => {
    const started = performance.now();
    answers(writeCall(MODULE, after, before), want);
    const took = performance.now() - started;
    assert.ok(took < 2000, `${Math.round(took)} ms`);
  },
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
  'a skip judged against the file before the edit',
  [
    [
      'a second bare prettier-ignore, the first with its reason above',
      STOP,
      `// ${REASON}\n// prettier-ignore\nconst m = [1, 0];\n`,
      `// ${REASON}\n// prettier-ignore\nconst m = [1, 0];\n// prettier-ignore\nconst n = [0, 1];\n`,
    ],
    [
      'a second bare eslint-disable-next-line, the first with its reason above',
      STOP,
      `// ${REASON}\n// eslint-disable-next-line no-console\n${LOG}\n`,
      `// ${REASON}\n// eslint-disable-next-line no-console\n${LOG}\n// eslint-disable-next-line no-console\nconsole.log('done');\n`,
    ],
    [
      'a second bare @ts-expect-error, the first with its reason above',
      STOP,
      `// ${REASON}\n// @ts-expect-error\n${WRONG}\n`,
      `// ${REASON}\n// @ts-expect-error\n${WRONG}\n// @ts-expect-error\nexport const other: number = 'four';\n`,
    ],
    [
      'a second @ts-ignore',
      STOP,
      `// @ts-ignore\n${WRONG}\n`,
      `// @ts-ignore\n${WRONG}\n// @ts-ignore\nexport const other: number = 'four';\n`,
    ],
    [
      'code changed on the line of an old bare eslint-disable-line',
      SILENT,
      'console.log(1); // eslint-disable-line no-console\n',
      'console.log(2); // eslint-disable-line no-console\n',
    ],
    [
      "an old directive's rule moved to another plugin, its reason older than the form",
      SILENT,
      '// eslint-disable-next-line local/no-raw-fetch -- the client predates it\nfetch(url);\n',
      '// eslint-disable-next-line react-service/no-raw-fetch -- the client predates it\nfetch(url);\n',
    ],
    [
      'the reason taken from an old directive',
      STOP,
      `// eslint-disable-next-line no-console -- ${REASON}\n${LOG}\n`,
      `// eslint-disable-next-line no-console\n${LOG}\n`,
    ],
    [
      'a rule added to an old directive, and its reason taken away',
      STOP,
      `// eslint-disable-next-line no-console -- ${REASON}\n${LOG}\n`,
      `// eslint-disable-next-line no-console, no-alert\n${LOG}\n`,
    ],
    [
      'a rule added to an old directive that keeps its reason',
      SILENT,
      `// eslint-disable-next-line no-console -- ${REASON}\n${LOG}\n`,
      `// eslint-disable-next-line no-console, no-alert -- ${REASON}\n${LOG}\n`,
    ],
    [
      'a rule taken from an old bare directive',
      SILENT,
      `// eslint-disable-next-line no-console, no-alert\n${LOG}\n`,
      `// eslint-disable-next-line no-console\n${LOG}\n`,
    ],
    [
      'an old bare directive in the parameters of a function made an arrow function',
      SILENT,
      "export function handle(\n  // @ts-expect-error\n  event: number = 'x',\n) {\n  return event;\n}\n",
      "export const handle = (\n  // @ts-expect-error\n  event: number = 'x',\n) => {\n  return event;\n};\n",
    ],
    [
      'a new bare directive beside an old one in parentheses made a call',
      STOP,
      'export const total = (\n  // @ts-expect-error\n  order.total\n);\n',
      `export const total = Number(\n  // @ts-expect-error\n  order.total\n);\n// @ts-expect-error\n${WRONG}\n`,
    ],
  ],
  (want, before, after) => answers(writeCall(MODULE, after, before), want),
);

cases(
  'a skipped test judged against the file before the edit',
  [
    [
      'an old bare it.skip with a new title',
      REMIND,
      "it.skip('adds an order', () => {});",
      "it.skip('adds one order', () => {});",
    ],
    [
      'an old bare it.skip made it.concurrent.skip',
      SILENT,
      "it.skip('adds an order', () => {});",
      "it.concurrent.skip('adds an order', () => {});",
    ],
    [
      'an old bare it.skip made it.skipIf',
      STOP,
      "it.skip('adds an order', () => {});",
      "it.skipIf(isCi)('adds an order', () => {});",
    ],
    [
      'a second bare it.only',
      STOP,
      "it.only('adds an order', () => {});",
      "it.only('adds an order', () => {});\nit.only('totals the orders', () => {});",
    ],
  ],
  (want, before, after) =>
    answers(writeCall(TEST_FILE, `${IMPORTS}${after}\n`, `${IMPORTS}${before}\n`), want),
);

cases(
  'a skip in a file that does not parse after the edit',
  [
    [
      'a bare skip in a function whose closing brace comes in the next edit',
      STOP,
      MODULE,
      OPEN_BEFORE,
      `${OPEN_BEFORE}export function report() {\n  // eslint-disable-next-line no-console\n  ${LOG}\n`,
    ],
    [
      'a skip with its reason there',
      SILENT,
      MODULE,
      OPEN_BEFORE,
      `${OPEN_BEFORE}export function report() {\n  // eslint-disable-next-line no-console -- ${REASON}\n  ${LOG}\n`,
    ],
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
  [
    ['prettier-ignore', '{/* prettier-ignore */}', 'In JSX, a comment line is `{/* <reason> */}`'],
    [
      'the form of prettier-ignore',
      '{/* prettier-ignore */}',
      '{/* <reason> */} on the comment lines above; {/* prettier-ignore */} must stand alone',
    ],
    [
      'the form of an ESLint directive',
      '{/* eslint-disable-next-line react/no-danger */}',
      '{/* eslint-disable-next-line <rule> -- <reason> */}',
    ],
    ['the form of a coverage hint', '{/* v8 ignore next */}', '{/* v8 ignore next -- <reason> */}'],
  ],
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
    [
      'eslint-disable in a block comment',
      '/* eslint-disable no-console */',
      '/* eslint-disable <rule> -- <reason> */',
    ],
    ['@ts-ignore', '// @ts-ignore', '// @ts-expect-error <reason>'],
    ['@ts-ignore in a block comment', '/* @ts-ignore */', '/* @ts-expect-error <reason> */'],
    ['prettier-ignore', '// prettier-ignore', '// prettier-ignore must stand alone'],
    [
      'a coverage hint, whose count Vitest does not read',
      '/* v8 ignore next 3 */',
      '/* v8 ignore next -- <reason> */',
    ],
    ['a coverage hint with c8', '/* c8 ignore next 3 */', '/* c8 ignore next -- <reason> */'],
    ['a coverage hint in a line comment', '// v8 ignore next', '// v8 ignore next -- <reason>'],
    [
      'a coverage range, which Vitest ends at stop',
      '/* v8 ignore start */',
      '/* v8 ignore start -- <reason> */, and /* v8 ignore stop */ after the code',
    ],
    [
      'a coverage range in a string, which only a reason above can cover',
      "export const hint = 'v8 ignore start';",
      'Write it in this form: <reason> on the comment lines above',
    ],
    [
      'a duplication marker',
      '// jscpd:ignore-start',
      '// jscpd:ignore-start <reason>, and // jscpd:ignore-end after the copy',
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
      '@ts-ignore on the second line of a block comment',
      `/* typed later\n   @ts-ignore */\n${WRONG}\n`,
      '- `@ts-ignore */`',
    ],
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
