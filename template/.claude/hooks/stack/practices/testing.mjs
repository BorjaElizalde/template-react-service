// From the react-service template: change the template, not this copy.
import { andMore, remind } from './practice.mjs';
import { lineOf, ts } from './source.mjs';

const TEST_FILE = /^(tests|e2e)\/.+\.(test|spec)\.tsx?$/;
const TEST_CALLS = new Set(['it', 'test']);

// Whether a test pins behavior is the reader's call, so a new one gets a reminder.
export function* check(edit, fresh, old) {
  if (!TEST_FILE.test(edit.rel)) return;
  const before = new Set(old ? [...tests(old.file)].map((test) => test.title) : []);
  const added = [...tests(fresh.file)]
    .filter((test) => edit.addedAt.has(test.at) && !before.has(test.title))
    .map((test) => test.title);
  if (added.length === 0) return;
  yield remind(
    `Practices hook, test rule (in .claude/rules/). This edit adds a test: \`${added[0]}\`` +
      `${andMore(added)}. Check that it pins what a user experiences (rendered text, roles,` +
      ' interactions) through the public boundary, never an implementation detail (state shape,' +
      ' internal calls, CSS classes), and that it would survive a refactor that changes no' +
      ' behavior. Keep it only if no other test already covers that case.',
  );
}

function* tests(node) {
  if (ts.isCallExpression(node) && TEST_CALLS.has(calledName(node.expression))) {
    const [title] = node.arguments;
    if (title && ts.isStringLiteralLike(title)) {
      yield { title: title.text, at: lineOf(node.getSourceFile(), node) };
    }
  }
  for (const child of node.getChildren()) yield* tests(child);
}

// `it` in it(...), and in it.each(...)(...).
function calledName(expression) {
  if (ts.isCallExpression(expression) || ts.isPropertyAccessExpression(expression)) {
    return calledName(expression.expression);
  }
  return ts.isIdentifier(expression) ? expression.text : '';
}
