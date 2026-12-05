// From the react-service template: change the template, not this copy.
import { reasonForm, reasonSteps, short, stop } from './practice.mjs';
import { commentOn, commentsAbove, lineOf, ts } from './source.mjs';

const STOPPED =
  'Stopped by the practices hook, skipped-checks rule (in .claude/rules/). This edit skips a' +
  ' check without a reason in the required form.\n';
const WHERE_THE_REASON_GOES =
  'The reason goes after the directive, in the same comment: ESLint reads it after ` -- `. When' +
  ' that line would pass 100 columns, it goes on the comment lines directly above, and the line' +
  ' keeps only the directive. `// prettier-ignore` must stand alone, so its reason always goes' +
  ' above.\n';

const ESLINT_DISABLE = /^eslint-disable(-next-line|-line)?(?![\w-])/;
const ESLINT_DESCRIPTION = /\s-{2,}\s/;
const COVERAGE_HINT = /^(v8|c8|istanbul)\s+ignore\s+(?!stop\b|end\b)\w+(\s+\d+)?/;
const TEST_RUNNERS = new Set(['it', 'test', 'describe', 'suite', 'bench']);
const TEST_SKIPS = new Set(['skip', 'skipIf', 'runIf', 'todo', 'fails', 'only', 'fixme']);
const TEST_SKIP_FORM =
  '<the outside condition that makes this test impossible here, and the Tried sentences> on the' +
  ' comment lines above it';

// Each form puts the reason where its tool still reads the directive; review judges the reason.
export function* check(edit, source) {
  const unreasoned = [...commentSkips(edit, source), ...testSkips(edit, source)];
  if (unreasoned.length === 0) return;
  const skips = unreasoned
    .sort(([one], [other]) => one - other)
    .map(([at, form]) => `- \`${short(edit.new[at])}\`\n  Write it in this form: ${form}`)
    .join('\n');
  const steps = reasonSteps('skipping the check', 'the skipped check');
  yield stop(`${STOPPED}${steps}${WHERE_THE_REASON_GOES}${skips}`);
}

function* commentSkips(edit, source) {
  for (const found of source.comments) {
    if (!adds(edit, found.start, found.end)) continue;
    const form = commentForm(found.body, commentsAbove(source.comments, found.start));
    if (form) yield [found.start, form];
  }
}

function adds(edit, start, end) {
  for (let at = start; at <= end; at += 1) if (edit.addedAt.has(at)) return true;
  return false;
}

// The form a stop shows for a skip that lacks its rule or reason; null when nothing lacks.
function commentForm(body, above) {
  const disable = ESLINT_DISABLE.exec(body);
  if (disable) {
    const [directive, ...description] = body.split(ESLINT_DESCRIPTION);
    const names = directive.slice(disable[0].length).trim();
    if (names && (reasonForm(description.join(' -- ')) || reasonForm(above))) return null;
    return `// ${disable[0]} <rule> -- <reason>`;
  }
  if (/^eslint\s+\S/.test(body)) {
    const [, ...description] = body.split(ESLINT_DESCRIPTION);
    if (reasonForm(description.join(' -- ')) || reasonForm(above)) return null;
    return '/* eslint <rule>: <setting> -- <reason> */';
  }
  if (/^@ts-ignore\b/.test(body)) {
    return (
      '// @ts-expect-error <reason>  (TypeScript reports an @ts-expect-error that hides no' +
      ' error, and never an @ts-ignore)'
    );
  }
  if (/^@ts-expect-error\b/.test(body)) {
    return reasoned(body, /^@ts-expect-error/, above) ? null : '// @ts-expect-error <reason>';
  }
  if (/^@ts-nocheck\b/.test(body)) {
    return reasoned(body, /^@ts-nocheck/, above) ? null : '// @ts-nocheck <reason>';
  }
  if (/^prettier-ignore\b/.test(body)) {
    if (body === 'prettier-ignore' && reasonForm(above)) return null;
    return '<reason> on the comment lines above; // prettier-ignore must stand alone';
  }
  const hint = COVERAGE_HINT.exec(body);
  if (hint) {
    return reasoned(body, COVERAGE_HINT, above) ? null : `/* ${hint[0]} -- <reason> */`;
  }
  if (/^jscpd:ignore-start\b/.test(body)) {
    if (reasoned(body, /^jscpd:ignore-start/, above)) return null;
    return '// jscpd:ignore-start <reason>, and // jscpd:ignore-end after the copy';
  }
  return null;
}

// The comment holds the directive, and the text after it or the lines above hold the reason.
function reasoned(body, directive, above) {
  return reasonForm(body.replace(directive, '')) || reasonForm(above);
}

// Vitest and Playwright take no reason in the call, so it goes in a comment.
function* testSkips(edit, source) {
  for (const skip of skipsIn(source.file)) {
    const at = lineOf(source.file, skip.name);
    if (!edit.addedAt.has(at)) continue;
    const reason = `${commentOn(source.comments, at)}\n${commentsAbove(source.comments, at)}`;
    if (!reasonForm(reason)) yield [at, TEST_SKIP_FORM];
  }
}

function* skipsIn(node) {
  if (
    ts.isPropertyAccessExpression(node) &&
    TEST_SKIPS.has(node.name.text) &&
    TEST_RUNNERS.has(rootName(node.expression))
  ) {
    yield node;
  }
  for (const child of node.getChildren()) yield* skipsIn(child);
}

// `it` in it.skip, and in it.concurrent.skip.
function rootName(expression) {
  if (ts.isPropertyAccessExpression(expression)) return rootName(expression.expression);
  return ts.isIdentifier(expression) ? expression.text : '';
}
