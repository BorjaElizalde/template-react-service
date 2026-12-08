import assert from 'node:assert/strict';

import { MODULE, REMIND, SILENT, TEST_FILE, answers, cases, editCall, says } from './guard.mjs';

const IMPORTS = "import { describe, expect, it, test } from 'vitest';\n\n";
const OLD_TEST = "it('lists the orders', () => {\n  expect(orders()).toHaveLength(2);\n});\n";
const NEW_TEST = "it('adds an order', () => {\n  expect(add()).toBe(1);\n});\n";
const SUITE = `${IMPORTS}${OLD_TEST}`;

cases(
  'a new test reminds',
  [
    ['an it call', TEST_FILE, NEW_TEST],
    ['a test call', TEST_FILE, "test('adds an order', () => {});\n"],
    ['inside a describe', TEST_FILE, `describe('orders', () => {\n  ${NEW_TEST}});\n`],
    ['an it.each call', TEST_FILE, "it.each([1, 2])('adds %i orders', () => {});\n"],
    ['a title in a template string', TEST_FILE, 'it(`adds an order`, () => {});\n'],
    ['in an end-to-end spec', 'e2e/orders.spec.ts', NEW_TEST],
  ],
  (rel, added) => answers(editCall(rel, OLD_TEST, `${OLD_TEST}\n${added}`, SUITE), REMIND),
);

cases(
  'what adds no test is silent',
  [
    ['an old test whose body changes', TEST_FILE, OLD_TEST, OLD_TEST.replace('2', '3')],
    [
      'an old test moved into a describe',
      TEST_FILE,
      OLD_TEST,
      `describe('orders', () => {\n${OLD_TEST}});\n`,
    ],
    [
      'a helper added to a test file',
      TEST_FILE,
      OLD_TEST,
      `${OLD_TEST}\nconst order = () => ({ id: 1 });\n`,
    ],
    [
      'a describe block with no test',
      TEST_FILE,
      OLD_TEST,
      `${OLD_TEST}\ndescribe('orders', () => {});\n`,
    ],
    ['a test call outside tests/ and e2e/', MODULE, OLD_TEST, `${OLD_TEST}\n${NEW_TEST}`],
    [
      'a file in tests/ that is no test file',
      'tests/setup.ts',
      OLD_TEST,
      `${OLD_TEST}\n${NEW_TEST}`,
    ],
  ],
  (rel, old, fresh) => answers(editCall(rel, old, fresh, `${IMPORTS}${old}`), SILENT),
);

cases(
  'what a remind says',
  [
    ['one test', NEW_TEST, '`adds an order`. Check'],
    [
      'two tests',
      `${NEW_TEST}\ntest('removes an order', () => {});\n`,
      '`adds an order` (and 1 more). Check',
    ],
  ],
  (added, words) => {
    const text = says(editCall(TEST_FILE, OLD_TEST, `${OLD_TEST}\n${added}`, SUITE));
    assert.ok(text.includes(words), text);
  },
);
