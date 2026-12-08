// From the react-service template: change the template, not this copy.
// What each tool reads as a directive in a comment of a script, as its own source reads it.

// ESLint 10.16 (@eslint/plugin-kit 0.7.3) takes the first word of a comment's text, before its
// description, as the label, and reads a line comment only for the two line labels.
const ESLINT_LABEL = /^([a-z]+(?:-[a-z]+)*)(?:\s|$)/;
const ESLINT_LABELS = /^(eslint(?:-env|-enable|-disable(?:(?:-next)?-line)?)?|exported|globals?)$/;
const LINE_LABELS = /^eslint-disable-(?:next-)?line$/;
const DESCRIPTION = /\s-{2,}\s/;
// ast-v8-to-istanbul 1.0.8, the coverage parser of Vitest 4, reads `if`, `else`, `next` and `file`
// at the start of a comment, once it takes off the comment's marks one by one, and `start` and
// `stop` anywhere on a line of the source, a string's included.
const COVERAGE_MARKS = [/^\/\*\*/, /^\/\*/, /\*\*\/$/, /\*\/$/, /^\/\//];
const COVERAGE_HINT = /^\s*(istanbul|[cv]8|node:coverage)\s+ignore\s+(if|else|next|file)(?=\W|$)/;
export const COVERAGE_RANGE = /(istanbul|[cv]8|node:coverage)\s+ignore\s+(start|stop)(?=\W|$)/;

// The label, its value and the description after ` -- `, or null for a comment ESLint does not
// read as a directive.
export function eslintDirective(found) {
  const text = valueOf(found);
  const split = DESCRIPTION.exec(text);
  const directive = (split ? text.slice(0, split.index) : text).trim();
  const label = ESLINT_LABEL.exec(directive)?.[1];
  if (label === undefined || !ESLINT_LABELS.test(label)) return null;
  if (found.text.startsWith('//') && !LINE_LABELS.test(label)) return null;
  if (label === 'eslint-disable-line' && found.start !== found.end) return null;
  return { label, value: directive.slice(label.length).trim(), description: description(text) };
}

// Prettier 3.10 reads a comment as its directive only when the comment holds nothing else.
export function prettierIgnores(found) {
  return valueOf(found).trim() === 'prettier-ignore';
}

// The tool, the hint and the words after it, or null for a comment the coverage parser does not
// read as `if`, `else`, `next` or `file`.
export function coverageHint(found) {
  const text = COVERAGE_MARKS.reduce((rest, mark) => rest.replace(mark, ''), found.text);
  const hint = COVERAGE_HINT.exec(text);
  return hint && { tool: hint[1], type: hint[2], rest: text.slice(hint[0].length) };
}

// The words after ` -- `, where ESLint reads a description and the rule puts a hint's reason.
export function description(text) {
  const split = DESCRIPTION.exec(text);
  return split ? text.slice(split.index + split[0].length).trim() : '';
}

function valueOf(found) {
  return found.text.startsWith('//') ? found.text.slice(2) : found.text.slice(2, -2);
}
