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
const A_TEST = "it('adds an order', () => {});";
const IMPORTS = "import { describe, it, test } from 'vitest';\n";
// A test skip's reason says the outside condition that makes the test impossible here.
const OUTSIDE = `The payment sandbox is down on Sundays. ${TRIED}`;
const SPEC = 'e2e/orders.spec.ts';
const PLAYWRIGHT = "import { test } from '@playwright/test';\n";
// A test whose body runs the line, with the context each tool passes it.
const vitestTest = (line) => `it('adds an order', (ctx) => {\n  ${line}\n});`;
const playwrightTest = (line) =>
  `test('adds an order', async ({ browserName }, testInfo) => {\n  ${line}\n});`;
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
      STOP,
      `// eslint needs the parser option for this file\n${LOG}`,
    ],
    [
      'eslint-disable in a line comment, which ESLint does not read',
      STOP,
      `// eslint-disable no-console\n${LOG}`,
    ],
    [
      'eslint-disable in a doc comment, which ESLint does not read',
      STOP,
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
      SILENT,
      `// The boot banner prints before the logger exists.\n// ${TRIED}`,
    ],
    [
      'a Tried sentence wrapped over two lines',
      SILENT,
      '// The boot banner prints before the logger exists.\n// Tried the logger, but it is\n//   built later.',
    ],
    [
      'code between the reason and the directive',
      STOP,
      `// The boot banner prints before the logger exists. ${TRIED}\nconst ready = true;`,
    ],
    ['a reason whose first word is exported', SILENT, `// exported for the tests. ${TRIED}`],
    [
      'a reason whose second line starts with global',
      SILENT,
      `// The boot banner prints before the\n// global logger exists. ${TRIED}`,
    ],
    [
      'a reason whose second line starts with eslint',
      SILENT,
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
      SILENT,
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
      '@ts-expect-error on the last line of a block comment, its reason in the comment above',
      SILENT,
      `// ${REASON}\n/* typed later\n   @ts-expect-error */`,
    ],
    [
      '@ts-expect-error on the last line of a block comment, after its reason',
      SILENT,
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
      STOP,
      `// prettier-ignore ${REASON}`,
    ],
    ['in a doc comment, which Prettier does not read', STOP, '/** prettier-ignore */'],
    [
      'the reason on the lines above',
      SILENT,
      `// The matrix reads as rows.\n// ${TRIED}\n// prettier-ignore`,
    ],
    [
      'another directive above it, whose reason is not its own',
      STOP,
      `// @ts-expect-error ${REASON}\n// prettier-ignore`,
    ],
    [
      'another directive between the reason and it',
      SILENT,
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
    [
      'v8 ignore start in a string, with its reason on the lines above',
      SILENT,
      `// The hint is part of the text. ${TRIED}\nconst hint = 'v8 ignore start';`,
    ],
    ['v8 ignore end, which Vitest does not read', STOP, '/* v8 ignore end */'],
    [
      'v8 ignore start with its reason over the lines of its comment',
      SILENT,
      `/* v8 ignore start -- The branch runs only in production.\n   ${TRIED} */`,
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
      SILENT,
      `// The payment sandbox is down on Sundays.\n// ${TRIED}\nit.skip('adds an order', () => {});`,
    ],
    [
      'it.skip with the reason on its line',
      SILENT,
      `it.skip('adds an order', () => {}); // The sandbox is down. ${TRIED}`,
    ],
    [
      'it.skip with the reason on its line and prose above',
      STOP,
      `// The fixture holds two orders.\nit.skip('adds an order', () => {}); // The sandbox is down. ${TRIED}`,
    ],
    [
      'it.skip with the reason above and prose on its line',
      STOP,
      `// The sandbox is down. ${TRIED}\nit.skip('adds an order', () => {}); // The fixture holds two orders.`,
    ],
    ['it.each, which skips nothing', REMIND, "it.each([1, 2])('adds %i orders', () => {});"],
    ['a skip method of another object', SILENT, 'queue.skip(order);'],
  ],
  (want, test) => answers(editCall(TEST_FILE, A_TEST, test, `${IMPORTS}${A_TEST}`), want),
);

cases(
  'a test skip written as a Vitest option',
  [
    ['skip', STOP, "it('adds an order', { skip: true }, () => {});"],
    ['todo', STOP, "it('adds an order', { todo: true }, () => {});"],
    ['fails', STOP, "it('adds an order', { fails: true }, () => {});"],
    ['only', STOP, "it('adds an order', { only: true }, () => {});"],
    ['skip on a condition', STOP, "it('adds an order', { skip: isCi }, () => {});"],
    [
      'skip set to false, which runs the test',
      SILENT,
      "it('adds an order', { skip: false }, () => {});",
    ],
    ['a timeout, which skips nothing', SILENT, "it('adds an order', { timeout: 500 }, () => {});"],
    ['on describe', STOP, "describe('orders', { skip: true }, () => {});"],
    ['on it.each', STOP, "it.each([1])('adds %i orders', { skip: true }, () => {});"],
    ['on describe.each', STOP, "describe.each([1])('orders %i', { skip: true }, () => {});"],
    ['on it.for', STOP, "it.for([1])('adds %i orders', { skip: true }, () => {});"],
    [
      'with the reason on the lines above',
      SILENT,
      `// ${OUTSIDE}\nit('adds an order', { skip: true }, () => {});`,
    ],
  ],
  (want, test) => answers(editCall(TEST_FILE, A_TEST, test, `${IMPORTS}${A_TEST}`), want),
);

cases(
  'a skip called on a Vitest test context',
  [
    ['ctx.skip()', STOP, vitestTest('ctx.skip();')],
    ['a skip taken from the context', STOP, "it('adds an order', ({ skip }) => {\n  skip();\n});"],
    [
      'skip(condition, note), its note no reason',
      STOP,
      "it('adds an order', ({ skip }) => {\n  skip(isCi, 'the sandbox');\n});",
    ],
    [
      'ctx.skip() under it.for',
      STOP,
      "it.for([1])('adds %i orders', (count, ctx) => {\n  ctx.skip();\n});",
    ],
    ['ctx.skip() in a hook', STOP, 'beforeEach((ctx) => {\n  ctx.skip();\n});'],
    ['ctx.skip(note) with the reason', SILENT, vitestTest(`ctx.skip('${OUTSIDE}');`)],
    [
      'skip(condition, note) with the reason',
      SILENT,
      `it('adds an order', ({ skip }) => {\n  skip(isCi, '${OUTSIDE}');\n});`,
    ],
    [
      'ctx.skip() with the reason on the lines above',
      SILENT,
      vitestTest(`// ${OUTSIDE}\n  ctx.skip();`),
    ],
    [
      'a skip method of a case of it.each',
      REMIND,
      "it.each([pager])('pages %s', (page) => {\n  page.skip(1);\n});",
    ],
    [
      'a skip method of a case of it.for',
      REMIND,
      "it.for([pager])('pages %s', (page, ctx) => {\n  page.skip(ctx.task.id);\n});",
    ],
    [
      "a skip option of a fixture's query",
      SILENT,
      "it('adds an order', async ({ db }) => {\n  await db.orders.findMany({ skip: 10 });\n});",
    ],
  ],
  (want, test) => answers(editCall(TEST_FILE, A_TEST, test, `${IMPORTS}${A_TEST}`), want),
);

cases(
  'a Playwright test skip',
  [
    ['test.fail(title, body)', STOP, "test.fail('adds an order', async () => {});"],
    ['test.fail() in the body', STOP, playwrightTest('test.fail();')],
    [
      'test.fail(condition, description), its description no reason',
      STOP,
      playwrightTest("test.fail(browserName === 'webkit', 'flaky');"),
    ],
    ['testInfo.fail()', STOP, playwrightTest('testInfo.fail();')],
    ['testInfo.skip()', STOP, playwrightTest('testInfo.skip();')],
    ['test.info().skip()', STOP, playwrightTest('test.info().skip();')],
    ['testInfo.fixme()', STOP, playwrightTest('testInfo.fixme();')],
    [
      'step.skip()',
      STOP,
      playwrightTest("await test.step('pays', async (step) => {\n    step.skip();\n  });"),
    ],
    [
      'an annotation of type skip',
      STOP,
      "test('adds an order', { annotation: { type: 'skip' } }, async () => {});",
    ],
    [
      'an annotation of type fixme in a list',
      STOP,
      "test('adds an order', { annotation: [{ type: 'fixme' }] }, async () => {});",
    ],
    [
      'an annotation of type fail',
      STOP,
      "test('adds an order', { annotation: { type: 'fail' } }, async () => {});",
    ],
    [
      'an annotation of another type, which skips nothing',
      REMIND,
      "test('adds an order', { annotation: { type: 'issue', description: '#12' } }, async () => {});",
    ],
    ['test.fail.only', STOP, "test.fail.only('adds an order', async () => {});"],
    ['test.describe.fixme', STOP, "test.describe.fixme('orders', () => {});"],
    ['test.describe.serial.only', STOP, "test.describe.serial.only('orders', () => {});"],
    ['test.fail() for a suite', STOP, "test.describe('orders', () => {\n  test.fail();\n});"],
    [
      'testInfo.skip() in a fixture',
      STOP,
      'export const authed = test.extend({\n  account: async ({}, use, testInfo) => {\n' +
        "    testInfo.skip();\n    await use('none');\n  },\n});",
    ],
    [
      'testInfo.skip() in a hook',
      STOP,
      'test.beforeEach(async ({}, testInfo) => {\n  testInfo.skip();\n});',
    ],
    ['test.slow(), which skips nothing', REMIND, playwrightTest('test.slow();')],
  ],
  (want, test) => answers(writeCall(SPEC, `${PLAYWRIGHT}${test}\n`, PLAYWRIGHT), want),
);

cases(
  "a test skip's reason in the description its tool reads",
  [
    [
      'test.skip(condition, description)',
      REMIND,
      playwrightTest(`test.skip(browserName === 'webkit', '${OUTSIDE}');`),
    ],
    [
      'test.fixme(condition, description)',
      REMIND,
      playwrightTest(`test.fixme(browserName === 'webkit', '${OUTSIDE}');`),
    ],
    [
      'test.fail(condition, description)',
      REMIND,
      playwrightTest(`test.fail(browserName === 'webkit', '${OUTSIDE}');`),
    ],
    [
      'test.skip(description), which a Vitest file reads as a title',
      STOP,
      playwrightTest(`test.skip('${OUTSIDE}');`),
    ],
    ['test.info().skip(description)', REMIND, playwrightTest(`test.info().skip('${OUTSIDE}');`)],
    ['testInfo.fixme(description)', REMIND, playwrightTest(`testInfo.fixme('${OUTSIDE}');`)],
    [
      'testInfo.skip(condition, description)',
      REMIND,
      playwrightTest(`testInfo.skip(browserName === 'webkit', '${OUTSIDE}');`),
    ],
    [
      'step.skip(condition, description)',
      REMIND,
      playwrightTest(
        `await test.step('pays', async (step) => {\n    step.skip(true, '${OUTSIDE}');\n  });`,
      ),
    ],
    [
      'step.skip(description), which Playwright does not read',
      STOP,
      playwrightTest(
        `await test.step('pays', async (step) => {\n    step.skip('${OUTSIDE}');\n  });`,
      ),
    ],
    [
      "an annotation's description",
      REMIND,
      `test('adds an order', { annotation: { type: 'skip', description: '${OUTSIDE}' } }, async () => {});`,
    ],
    [
      'a description built from parts',
      STOP,
      playwrightTest(`test.skip(isCi, \`${OUTSIDE} on \${browserName}\`);`),
    ],
    [
      'test.skip() with the reason on the lines above',
      REMIND,
      playwrightTest(`// ${OUTSIDE}\n  test.skip();`),
    ],
  ],
  (want, test) => answers(writeCall(SPEC, `${PLAYWRIGHT}${test}\n`, PLAYWRIGHT), want),
);

cases(
  'a title in the reason form, which is no reason',
  [
    ['in Playwright', SPEC, `${PLAYWRIGHT}test.skip('${OUTSIDE}', async () => {});`],
    [
      'with options before the body',
      SPEC,
      `${PLAYWRIGHT}test.fixme('${OUTSIDE}', { tag: '@slow' }, async () => {});`,
    ],
    ['with the body passed by name', SPEC, `${PLAYWRIGHT}test.fail('${OUTSIDE}', addsAnOrder);`],
    [
      'on a skip taken from the runner',
      SPEC,
      `${PLAYWRIGHT}const { skip } = test;\nskip('${OUTSIDE}', async () => {});`,
    ],
    ['in Vitest', TEST_FILE, `${IMPORTS}it.skip('${OUTSIDE}', () => {});`],
    ['it.skip with no body', TEST_FILE, `${IMPORTS}it.skip('${OUTSIDE}');`],
    ['test.skip with no body', TEST_FILE, `${IMPORTS}test.skip('${OUTSIDE}');`],
    ['describe.skip with no body', TEST_FILE, `${IMPORTS}describe.skip('${OUTSIDE}');`],
    [
      'bench.skip with no body',
      TEST_FILE,
      `import { bench } from 'vitest';\nbench.skip('${OUTSIDE}');`,
    ],
  ],
  (rel, content) => answers(writeCall(rel, `${content}\n`), STOP),
);

// A suite, a benchmark or a step takes no description, and a call that registers a test takes its
// title, so a condition and a reason there are a title and a body to the tool.
cases(
  'a condition and a reason where the tool reads no description',
  [
    ['describe.skip', TEST_FILE, `${IMPORTS}describe.skip(true, '${OUTSIDE}');`],
    ['bench.skip', TEST_FILE, `import { bench } from 'vitest';\nbench.skip(true, '${OUTSIDE}');`],
    ['test.describe.skip', SPEC, `${PLAYWRIGHT}test.describe.skip(true, '${OUTSIDE}');`],
    [
      'test.step.skip',
      SPEC,
      `${PLAYWRIGHT}${playwrightTest(`await test.step.skip(true, '${OUTSIDE}');`)}`,
    ],
  ],
  (rel, content) => answers(writeCall(rel, `${content}\n`), STOP),
);

cases(
  'a runner under another name',
  [
    [
      'test.extend',
      STOP,
      TEST_FILE,
      `${IMPORTS}const mine = test.extend({});\nmine.skip('adds an order', () => {});`,
    ],
    [
      'an extend of test.extend',
      STOP,
      TEST_FILE,
      `${IMPORTS}const mine = test.extend({});\nconst ours = mine.extend({});\nours.only('adds an order', () => {});`,
    ],
    [
      'an import alias',
      STOP,
      TEST_FILE,
      "import { it as spec } from 'vitest';\nspec.skip('adds an order', () => {});",
    ],
    [
      'a namespace import',
      STOP,
      TEST_FILE,
      "import * as vt from 'vitest';\nvt.it.skip('adds an order', () => {});",
    ],
    [
      'a suite taken from test',
      STOP,
      TEST_FILE,
      `${IMPORTS}const { describe: group } = test;\ngroup.skip('orders', () => {});`,
    ],
    [
      'a skip taken from test',
      STOP,
      TEST_FILE,
      `${IMPORTS}const { skip } = test;\nskip('adds an order', () => {});`,
    ],
    [
      "Playwright's test under another name",
      STOP,
      SPEC,
      "import { test as base } from '@playwright/test';\nbase.skip('adds an order', async () => {});",
    ],
    [
      "Playwright's default export",
      STOP,
      SPEC,
      "import pw from '@playwright/test';\npw.skip('adds an order', async () => {});",
    ],
    [
      "a runner of the project's fixture file, under a runner's name",
      STOP,
      SPEC,
      "import { test } from './fixtures';\ntest.fixme('adds an order', async () => {});",
    ],
    [
      "a runner of the project's fixture file that registers a test",
      STOP,
      SPEC,
      "import { authed } from './fixtures';\n\nauthed('lists the orders', async () => {});\n" +
        "authed.fixme('adds an order', async () => {});",
    ],
    [
      "a runner of the project's fixture file that registers only a skipped test",
      STOP,
      SPEC,
      "import { authed } from './fixtures';\nauthed.fixme('adds an order', async () => {});",
    ],
    [
      'the same with its reason on the lines above',
      SILENT,
      SPEC,
      `import { authed } from './fixtures';\n// ${OUTSIDE}\nauthed.fixme('adds an order', async () => {});`,
    ],
  ],
  (want, rel, content) => answers(writeCall(rel, `${content}\n`), want),
);

cases(
  'a call named like a skip on what is no runner',
  [
    [
      'assert.fail() from node:assert',
      TEST_FILE,
      `import assert from 'node:assert';\n${IMPORTS}it('adds an order', () => {\n  assert.fail('never');\n});`,
    ],
    [
      "RxJS's skip",
      TEST_FILE,
      `import { skip } from 'rxjs';\n${IMPORTS}it('adds an order', () => {\n  orders$.pipe(skip(1));\n});`,
    ],
    [
      'a skip method of an object the app exports',
      TEST_FILE,
      `import { pager } from '../src/pager';\n${IMPORTS}it('pages', () => {\n  pager.skip(10);\n});`,
    ],
    [
      "a wizard's step beside the step a test.step passes",
      SPEC,
      `${PLAYWRIGHT}test('walks the wizard', async () => {\n` +
        "  await test.step('opens', async (step) => {\n    await step.attach('log', {});\n  });\n" +
        '  wizard.steps.forEach((step) => step.skip());\n});',
    ],
    [
      'a fixture named todo',
      SPEC,
      "import { test as base } from '@playwright/test';\n" +
        "const test = base.extend({ todo: async ({}, use) => use('pay') });\n" +
        "test('adds a todo', async ({ todo }) => {\n  expect(todo).toBe('pay');\n});",
    ],
    [
      'an expectation on an object with an only key',
      SPEC,
      `${PLAYWRIGHT}test('adds an order', async () => {\n` +
        '  test.expect(order).toEqual({ only: true });\n});',
    ],
    [
      "the fields of an event an imported bus passes, read in a test's body",
      TEST_FILE,
      `import { bus } from '../src/bus';\n${IMPORTS}it('filters', () => {\n` +
        "  bus.on('orders:filter', (filter) => {\n    expect(filter.only && filter.skip).toBe(true);\n  });\n});",
    ],
  ],
  (rel, content) => answers(writeCall(rel, `${content}\n`), REMIND),
);

cases(
  'a skip called on what a method of an import passes, in a test file',
  [
    [
      'an event bus',
      `import { bus } from '../src/bus';\n${IMPORTS}it('filters', () => {\n` +
        "  bus.on('orders:filter', (event) => {\n    event.skip();\n  });\n});",
    ],
    [
      'a query of a model the test watches',
      `import { Order } from '../src/models';\n${IMPORTS}it('pages', async () => {\n` +
        "  Order.watch().on('change', (change) => {\n    expect(change).toBeDefined();\n  });\n" +
        '  await Order.find().skip(10);\n});',
    ],
  ],
  (content) => answers(writeCall(TEST_FILE, `${content}\n`), REMIND),
);

// Application code calls a name with a string and a function too, as a test is registered.
cases(
  'application code shaped like a test',
  [
    [
      "a thunk's payload with a skip field",
      'src/features/orders/ordersSlice.ts',
      "import { createAsyncThunk } from '@reduxjs/toolkit';\n" +
        "export const fetchOrders = createAsyncThunk('orders/fetch', async (page) =>\n" +
        '  api.list({ skip: page.skip, take: page.take }),\n);',
    ],
    [
      "a command handler's skip and only flags",
      'scripts/seed.mjs',
      "import yargs from 'yargs';\n" +
        "yargs(process.argv.slice(2)).command('seed', 'seeds the database', () => {}, async (argv) => {\n" +
        '  if (argv.skip) return;\n  if (argv.only) console.log(argv.only);\n});',
    ],
    [
      "an event bus callback's only field",
      'src/features/orders/filters.ts',
      "import { bus } from '@shared/bus';\nbus.on('orders:filter', (filter) => {\n  render(filter.only);\n});",
    ],
    [
      "a query's skip beside a watch on the same model",
      'src/features/orders/page.ts',
      "import { Order } from '@shared/models';\n" +
        'export const page = (n) => Order.find().skip(n * 10).limit(10);\n' +
        "Order.watch().on('change', (change) => {\n  console.info(change);\n});",
    ],
    [
      "a stream callback's skip",
      'src/features/orders/stream.ts',
      "import { stream } from '@shared/stream';\nstream.subscribe('orders', (ctx) => {\n  ctx.skip();\n});",
    ],
  ],
  (rel, content) => answers(writeCall(rel, `${content}\n`), SILENT),
);

cases(
  'a runner the file does not import',
  [
    ["it.skip, which Vitest's globals give", "it.skip('adds an order', () => {});"],
    [
      "test.skip on a runner's name taken from a call",
      "const { test } = make();\ntest.skip('adds an order', () => {});",
    ],
    [
      "it.skip on a parameter with a runner's name",
      "export function later(it) {\n  it.skip('adds an order', () => {});\n}",
    ],
    ['it.skip.each', "it.skip.each([1])('adds %i orders', () => {});"],
    ['test.describe.skip', "test.describe.skip('orders', () => {});"],
    ['test.step.skip', playwrightTest("await test.step.skip('pays', async () => {});")],
    [
      'it.skip in a script whose JSDoc holds a function type',
      "/** @param {function(string): void} done */\nexport function later(done) {\n  done('x');\n}\n" +
        "it.skip('adds an order', () => {});",
    ],
  ],
  (content) => answers(writeCall(TEST_FILE, `${content}\n`), STOP),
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
    [
      'an old bare it.todo made test.todo',
      SILENT,
      "it.todo('adds an order');",
      "test.todo('adds an order');",
    ],
    [
      'an old bare describe.skip made suite.skip',
      SILENT,
      "describe.skip('orders', () => {});",
      "suite.skip('orders', () => {});",
    ],
    [
      'an old bare it.skip made a skip option',
      SILENT,
      "it.skip('adds an order', () => {});",
      "it('adds an order', { skip: true }, () => {});",
    ],
    [
      'an old bare it.skip made ctx.skip() in its body',
      SILENT,
      "it.skip('adds an order', () => {});",
      vitestTest('ctx.skip();'),
    ],
    [
      'a bare skip option beside an old bare it.skip',
      STOP,
      "it.skip('adds an order', () => {});",
      "it.skip('adds an order', () => {});\nit('totals the orders', { skip: true }, () => {});",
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
      SILENT,
      `<main>\n      {/* ${REASON} */}\n      {/* eslint-disable-next-line react/no-danger */}\n      <p />\n    </main>`,
    ],
    [
      'the reason in a JSX comment above prettier-ignore',
      SILENT,
      `<main>\n      {/* The matrix reads as rows. ${TRIED} */}\n      {/* prettier-ignore */}\n      <p />\n    </main>`,
    ],
    [
      'the reason in a JSX comment over two lines',
      SILENT,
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

const SHAPE =
  '<the outside condition that makes this test impossible here, and the Tried sentences>';
const ABOVE = `${SHAPE} on the comment lines above it`;
const described = (call) =>
  `${call}(<condition>, '${SHAPE}'), or that reason on the comment lines above it`;

// Each row: the bare skip, the form its stop shows, and that form filled in each way it gives.
cases(
  'what a stop says for a test skip, and its form filled in',
  [
    [
      'it.skip',
      TEST_FILE,
      `${IMPORTS}it.skip('adds an order', () => {});`,
      ABOVE,
      `${IMPORTS}// ${OUTSIDE}\nit.skip('adds an order', () => {});`,
    ],
    [
      'a skip option',
      TEST_FILE,
      `${IMPORTS}it('adds an order', { skip: true }, () => {});`,
      ABOVE,
      `${IMPORTS}// ${OUTSIDE}\nit('adds an order', { skip: true }, () => {});`,
    ],
    [
      'ctx.skip()',
      TEST_FILE,
      `${IMPORTS}${vitestTest('ctx.skip();')}`,
      described('ctx.skip'),
      `${IMPORTS}${vitestTest(`ctx.skip(true, '${OUTSIDE}');`)}`,
      `${IMPORTS}${vitestTest(`// ${OUTSIDE}\n  ctx.skip();`)}`,
    ],
    [
      'a skip taken from the context',
      TEST_FILE,
      `${IMPORTS}it('adds an order', ({ skip }) => {\n  skip(isCi);\n});`,
      described('skip'),
      `${IMPORTS}it('adds an order', ({ skip }) => {\n  skip(isCi, '${OUTSIDE}');\n});`,
      `${IMPORTS}it('adds an order', ({ skip }) => {\n  // ${OUTSIDE}\n  skip(isCi);\n});`,
    ],
    [
      'test.fail(condition, description)',
      SPEC,
      `${PLAYWRIGHT}${playwrightTest("test.fail(browserName === 'webkit', 'flaky');")}`,
      described('test.fail'),
      `${PLAYWRIGHT}${playwrightTest(`test.fail(browserName === 'webkit', '${OUTSIDE}');`)}`,
      `${PLAYWRIGHT}${playwrightTest(`// ${OUTSIDE}\n  test.fail(browserName === 'webkit', 'flaky');`)}`,
    ],
    [
      'testInfo.fixme()',
      SPEC,
      `${PLAYWRIGHT}${playwrightTest('testInfo.fixme();')}`,
      described('testInfo.fixme'),
      `${PLAYWRIGHT}${playwrightTest(`testInfo.fixme(true, '${OUTSIDE}');`)}`,
      `${PLAYWRIGHT}${playwrightTest(`// ${OUTSIDE}\n  testInfo.fixme();`)}`,
    ],
    [
      'test.info().skip()',
      SPEC,
      `${PLAYWRIGHT}${playwrightTest('test.info().skip();')}`,
      described('test.info().skip'),
      `${PLAYWRIGHT}${playwrightTest(`test.info().skip(true, '${OUTSIDE}');`)}`,
      `${PLAYWRIGHT}${playwrightTest(`// ${OUTSIDE}\n  test.info().skip();`)}`,
    ],
    [
      'step.skip()',
      SPEC,
      `${PLAYWRIGHT}${playwrightTest("await test.step('pays', async (step) => {\n    step.skip();\n  });")}`,
      described('step.skip'),
      `${PLAYWRIGHT}${playwrightTest(`await test.step('pays', async (step) => {\n    step.skip(true, '${OUTSIDE}');\n  });`)}`,
      `${PLAYWRIGHT}${playwrightTest(`await test.step('pays', async (step) => {\n    // ${OUTSIDE}\n    step.skip();\n  });`)}`,
    ],
    [
      'an annotation',
      SPEC,
      `${PLAYWRIGHT}test('adds an order', { annotation: { type: 'fixme' } }, async () => {});`,
      `{ type: 'fixme', description: '${SHAPE}' }, or that reason on the comment lines above it`,
      `${PLAYWRIGHT}test(\n  'adds an order',\n  { annotation: { type: 'fixme', description: '${OUTSIDE}' } },\n  async () => {},\n);`,
      `${PLAYWRIGHT}// ${OUTSIDE}\ntest('adds an order', { annotation: { type: 'fixme' } }, async () => {});`,
    ],
    [
      'test.fail(title, body)',
      SPEC,
      `${PLAYWRIGHT}test.fail('adds an order', async () => {});`,
      ABOVE,
      `${PLAYWRIGHT}// ${OUTSIDE}\ntest.fail('adds an order', async () => {});`,
    ],
    [
      'test.describe.fixme',
      SPEC,
      `${PLAYWRIGHT}test.describe.fixme('orders', () => {});`,
      ABOVE,
      `${PLAYWRIGHT}// ${OUTSIDE}\ntest.describe.fixme('orders', () => {});`,
    ],
    [
      'test.skip(description) in a body',
      SPEC,
      `${PLAYWRIGHT}${playwrightTest(`test.skip('${OUTSIDE}');`)}`,
      described('test.skip'),
      `${PLAYWRIGHT}${playwrightTest(`test.skip(true, '${OUTSIDE}');`)}`,
      `${PLAYWRIGHT}${playwrightTest(`// ${OUTSIDE}\n  test.skip();`)}`,
    ],
    [
      'describe.skip with a component as its name',
      TEST_FILE,
      `${IMPORTS}describe.skip(OrderList, () => {});`,
      ABOVE,
      `${IMPORTS}// ${OUTSIDE}\ndescribe.skip(OrderList, () => {});`,
    ],
    [
      'it.skip with a name from a loop',
      TEST_FILE,
      `${IMPORTS}for (const each of cases) {\n  it.skip(each.name, () => {});\n}`,
      ABOVE,
      `${IMPORTS}for (const each of cases) {\n  // ${OUTSIDE}\n  it.skip(each.name, () => {});\n}`,
    ],
    [
      'test.describe.skip with no title',
      SPEC,
      `${PLAYWRIGHT}test.describe.skip(() => {});`,
      ABOVE,
      `${PLAYWRIGHT}// ${OUTSIDE}\ntest.describe.skip(() => {});`,
    ],
    [
      'test.step.skip with a name from a variable',
      SPEC,
      `${PLAYWRIGHT}${playwrightTest('await test.step.skip(name, async () => {});')}`,
      ABOVE,
      `${PLAYWRIGHT}${playwrightTest(`// ${OUTSIDE}\n  await test.step.skip(name, async () => {});`)}`,
    ],
  ],
  (rel, bare, form, ...filled) => {
    const text = says(writeCall(rel, `${bare}\n`));
    assert.ok(text.includes(`Write it in this form: ${form}`), text);
    assert.ok(text.includes('Vitest, Playwright'), text);
    for (const each of filled) assert.notEqual(answer(writeCall(rel, `${each}\n`)), STOP, each);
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
