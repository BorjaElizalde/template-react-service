// From the react-service template: change the template, not this copy.

// ESLint 10.16 (@eslint/plugin-kit 0.7.3) takes the first word of a comment's text, before its
// description, as the label, and reads a line comment only for the two line labels.
const ESLINT_LABEL = /^([a-z]+(?:-[a-z]+)*)(?:\s|$)/;
const ESLINT_LABELS = /^(eslint(?:-env|-enable|-disable(?:(?:-next)?-line)?)?|exported|globals?)$/;
const LINE_LABELS = /^eslint-disable-(?:next-)?line$/;
const DESCRIPTION = /\s-{2,}\s/;

// The label, its value and the description after ` -- `, or null for a comment ESLint does not
// read as a directive.
export function eslintDirective(found) {
  const text = found.text.startsWith('//') ? found.text.slice(2) : found.text.slice(2, -2);
  const split = DESCRIPTION.exec(text);
  const directive = (split ? text.slice(0, split.index) : text).trim();
  const label = ESLINT_LABEL.exec(directive)?.[1];
  if (label === undefined || !ESLINT_LABELS.test(label)) return null;
  if (found.text.startsWith('//') && !LINE_LABELS.test(label)) return null;
  if (label === 'eslint-disable-line' && found.start !== found.end) return null;
  return {
    label,
    value: directive.slice(label.length).trim(),
    description: split ? text.slice(split.index + split[0].length).trim() : '',
  };
}
