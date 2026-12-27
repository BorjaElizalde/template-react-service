import { MODULE, REMIND, SILENT, TEST_FILE, answers, cases, editCall } from './guard.mjs';

const IMPORTS = "import { describe, expect, it, test } from 'vitest';\n\n";
const OLD_TEST = "it('lists the orders', () => {\n  expect(orders()).toHaveLength(2);\n});\n";
const NEW_TEST = "it('adds an order', () => {\n  expect(add()).toBe(1);\n});\n";
const SUITE = `${IMPORTS}${OLD_TEST}`;

cases('a new test reminds', [['an it call', TEST_FILE, NEW_TEST]], (rel, added) =>
  answers(editCall(rel, OLD_TEST, `${OLD_TEST}\n${added}`, SUITE), REMIND),
);

cases(
  'what adds no test is silent',
  [['a test call outside tests/ and e2e/', MODULE, OLD_TEST, `${OLD_TEST}\n${NEW_TEST}`]],
  (rel, old, fresh) => answers(editCall(rel, old, fresh, `${IMPORTS}${old}`), SILENT),
);
