// From the react-service template: change the template, not this copy.
import {
  COVERAGE_RANGE,
  coverageHint,
  description,
  eslintDirective,
  prettierIgnores,
} from './directives.mjs';
import { REASON_STEPS, reasonForm, short, stop } from './practice.mjs';
import { skippedTests } from './skipped-tests.mjs';
import { commentsAbove, commentsOnLine, isDirective, lineOf, wordsOf } from './source.mjs';

const STOPPED =
  'Stopped by the practices hook, skipped-checks rule (in .claude/rules/). This edit skips a' +
  ' check without a reason in the required form.\n';
const WHERE_THE_REASON_GOES =
  'The reason goes after the directive, in the same comment: ESLint reads it after ` -- `, and a' +
  ' coverage hint takes it there too. When that line would pass 100 columns, it goes on the' +
  ' comment lines directly above, and the line keeps only the directive. `// prettier-ignore`' +
  ' must stand alone, so its reason always goes above. In JSX, a comment line is' +
  ' `{/* <reason> */}`.\n';

const DISABLES = /^eslint-disable(-next-line|-line)?$/;
const SEVERE = new Set(['error', 2]);
const IGNORE_NOTE =
  '  (TypeScript reports an @ts-expect-error that hides no error, and never an @ts-ignore)';
const TEST_SKIP_REASON =
  '<the outside condition that makes this test impossible here, and the Tried sentences>';

// A check that a file skips: its kind, which the same directive for the same rule shares, the line
// of its directive, whether its reason is in the form, and the form a stop shows for it.
function skip(kind, at, reasoned, form) {
  return { kind, at, reasoned, form };
}

// An edit adds a skip without a reason when the file holds more of its kind after the edit than
// before. So an old skip whose code or text the edit changes passes, and a second copy of a bare
// directive stops. A file that did not parse before the edit held the skips on the lines the edit
// keeps, since its tree can miss comments that a fix of the file brings back. In a file that does
// not parse after the edit, only the skips on the lines the edit adds count, since its tree can
// read the text of a template string as code.
export function* check(edit, fresh, old) {
  const after = skipsOf(fresh);
  const before = old ? skipsOf(old) : after.filter((each) => !edit.addedAt.has(each.at));
  const unreasoned = added(edit, after, before).filter(
    (each) => fresh.parses || edit.addedAt.has(each.at),
  );
  if (unreasoned.length === 0) return;
  const skips = unreasoned
    .sort((one, other) => one.at - other.at)
    .map(({ at, form }) => `- \`${short(edit.new[at])}\`\n  Write it in this form: ${form}`)
    .join('\n');
  yield stop(`${STOPPED}${REASON_STEPS}${WHERE_THE_REASON_GOES}${skips}`);
}

export function commentsOfSkippedChecks(source) {
  const typescriptDirectives = errorDirectives(source).map(({ found }) => found);
  const reasons = placesOfReasons(source).filter((place) => reasonForm(wordsOf(place)));
  return new Set([
    ...source.comments.filter(isDirective),
    ...typescriptDirectives,
    ...reasons.flat(),
  ]);
}

function placesOfReasons(source) {
  const { comments } = source;
  const testSkipLines = [...testSkips(source)].map(({ at }) => at);
  const skipLines = skipsOf(source).map(({ at }) => at);
  const onSkipLines = skipLines.flatMap((at) => commentsOnLine(comments, at));
  const allowedSecrets = comments.filter(({ text }) => text.includes('gitleaks:allow'));
  const firstLines = [...onSkipLines, ...allowedSecrets].map(({ start }) => start);
  return [
    ...testSkipLines.map((at) => commentsBeside(comments, at)),
    ...[...skipLines, ...firstLines].map((at) => commentsAbove(comments, at)),
  ];
}

// For each kind, as many of its skips without a reason as the edit adds, those on the lines it
// adds first.
function added(edit, after, before) {
  const bare = (skips) =>
    Map.groupBy(
      skips.filter((each) => !each.reasoned),
      (each) => each.kind,
    );
  const earlier = bare(before);
  return [...bare(after)].flatMap(([kind, skips]) => {
    const more = skips.length - (earlier.get(kind)?.length ?? 0);
    const addedFirst = skips.toSorted(
      (one, other) => Number(edit.addedAt.has(other.at)) - Number(edit.addedAt.has(one.at)),
    );
    return addedFirst.slice(0, Math.max(more, 0));
  });
}

function skipsOf(source) {
  return [
    ...eslintSkips(source),
    ...typescriptSkips(source),
    ...prettierSkips(source),
    ...coverageSkips(source),
    ...jscpdSkips(source),
    ...testSkips(source),
  ];
}

// One skip per rule a directive switches off or changes. The rule's plugin stays out of the kind,
// so that renaming the plugin keeps an old skip old.
function* eslintSkips({ comments }) {
  for (const found of comments) {
    const directive = eslintDirective(found);
    if (directive === null) continue;
    const { label, value } = directive;
    const at = lineAt(found, found.text.indexOf(label));
    const inForm = reasoned(directive.description, comments, found.start);
    if (DISABLES.test(label)) {
      const rules = ruleNames(value);
      const form = wrap(found, `${label} <rule> -- <reason>`);
      // A directive that names no rule switches off every rule, which no reason can cover.
      for (const rule of rules.length > 0 ? rules : ['*']) {
        yield skip(`${label} ${withoutPlugin(rule)}`, at, inForm && rules.length > 0, form);
      }
    } else if (label === 'eslint') {
      const form = wrap(found, 'eslint <rule>: <setting> -- <reason>');
      for (const rule of changedRules(value)) {
        yield skip(`eslint ${withoutPlugin(rule)}`, at, inForm, form);
      }
    }
  }
}

// ESLint splits the rules of a directive at commas, and takes the quotes off each.
function ruleNames(value) {
  return value
    .split(',')
    .map((name) => name.trim().replace(/^(['"]?)(.*)\1$/s, '$2'))
    .filter(Boolean);
}

function withoutPlugin(rule) {
  return rule.split('/').at(-1);
}

// The rules a setting changes. ESLint keeps the options the config gives a rule only when the
// setting is a level alone (linter.js in ESLint 10.16), so a rule raised to `error` alone is the
// one change that loosens nothing. ESLint reads the setting as JSON once it quotes the names; a
// setting the hook cannot read that way counts as changing every rule.
function changedRules(value) {
  const json = value
    .replace(/(?<![-a-zA-Z0-9/@])([-a-zA-Z0-9/@]+):/g, '"$1":')
    .replace(/(:\s*(?:\[\s*)?)(off|warn|error)\b/g, '$1"$2"');
  try {
    return Object.entries(JSON.parse(`{${json}}`))
      .filter(([, setting]) => !isErrorAlone([setting].flat()))
      .map(([rule]) => rule);
  } catch {
    return ['*'];
  }
}

function isErrorAlone([level, ...options]) {
  return options.length === 0 && SEVERE.has(level);
}

function* typescriptSkips(source) {
  for (const { found, name, at } of [...errorDirectives(source), ...noCheckDirectives(source)]) {
    const form = wrap(found, `${name === '@ts-ignore' ? '@ts-expect-error' : name} <reason>`);
    if (name === '@ts-ignore') {
      yield skip(name, at, false, `${form}${IGNORE_NOTE}`);
    } else {
      const words = found.body.replace(name, '');
      yield skip(name, at, reasoned(words, source.comments, found.start), form);
    }
  }
}

// @ts-ignore and @ts-expect-error, which TypeScript reads at the start of a comment's last line.
// Its parse lists them in a field its typings do not name, once each time its scanner passes the
// comment, as it does again after `(`; so one counts per comment. Should a release drop the field,
// a comment that starts with one counts, so that none passes unread.
function errorDirectives({ file, comments }) {
  if (!('commentDirectives' in file)) return written(comments, /^@ts-(?:ignore|expect-error)\b/);
  const byEnd = new Map(comments.map((each) => [each.pos + each.text.length, each]));
  const ranges = new Map((file.commentDirectives ?? []).map(({ range }) => [range.end, range]));
  return [...ranges.values()].flatMap((range) => {
    const found = byEnd.get(range.end);
    const [name] = /@ts-(?:expect-error|ignore)/.exec(file.text.slice(range.pos, range.end)) ?? [];
    const at = file.getLineAndCharacterOfPosition(range.pos).line;
    return found ? [{ found, name: name ?? '@ts-ignore', at }] : [];
  });
}

// @ts-nocheck, which TypeScript reads in a line comment among those that open the file. Its parse
// keeps the last one in a field its typings do not name; should a release drop the field, a
// comment that starts with @ts-nocheck counts.
function noCheckDirectives({ file, comments }) {
  if (!('checkJsDirective' in file)) return written(comments, /^@ts-nocheck\b/);
  const pragma = file.checkJsDirective;
  const found = comments.find((each) => each.pos === pragma?.pos);
  return pragma?.enabled === false && found
    ? [{ found, name: '@ts-nocheck', at: found.start }]
    : [];
}

function written(comments, directive) {
  return comments.flatMap((found) => {
    const [name] = directive.exec(found.body) ?? [];
    return name ? [{ found, name, at: lineAt(found, found.text.indexOf(name)) }] : [];
  });
}

function* prettierSkips({ comments }) {
  for (const found of comments.filter(prettierIgnores)) {
    const form =
      `${wrap(found, '<reason>')} on the comment lines above;` +
      ` ${wrap(found, 'prettier-ignore')} must stand alone`;
    const at = lineAt(found, found.text.indexOf('prettier-ignore'));
    yield skip('prettier-ignore', at, reasoned('', comments, found.start), form);
  }
}

// Vitest reads no count after `next`, and no `end`: a `start` skips up to the next `stop`, which
// skips nothing.
function* coverageSkips({ file, comments }) {
  for (const found of comments) {
    const hint = coverageHint(found);
    if (hint === null) continue;
    const form = wrap(found, `${hint.tool} ignore ${hint.type} -- <reason>`);
    const at = lineAt(found, found.text.indexOf(hint.tool));
    const inForm = reasoned(description(hint.rest), comments, found.start);
    yield skip(`ignore ${hint.type}`, at, inForm, form);
  }
  if (!COVERAGE_RANGE.test(file.text)) return;
  let lineStart = 0;
  for (const [at, line] of file.text.split('\n').entries()) {
    const range = COVERAGE_RANGE.exec(line);
    if (range?.[2] === 'start') yield startSkip(range, lineStart + range.index, at, comments);
    lineStart += line.length + 1;
  }
}

// A `start` in a comment reads its reason in the rest of that comment, as the other hints do. One
// in a string or in code can have its reason only on the comment lines above.
function startSkip([, tool], hintAt, at, comments) {
  const found = commentsOnLine(comments, at).find(
    (each) => each.pos <= hintAt && hintAt < each.pos + each.text.length,
  );
  if (found === undefined) {
    return skip(
      'ignore start',
      at,
      reasoned('', comments, at),
      '<reason> on the comment lines above',
    );
  }
  const form =
    `${wrap(found, `${tool} ignore start -- <reason>`)}, and` +
    ` ${wrap(found, `${tool} ignore stop`)} after the code`;
  const words = description(found.text.slice(hintAt - found.pos));
  return skip('ignore start', at, reasoned(words, comments, found.start), form);
}

function* jscpdSkips({ comments }) {
  for (const found of comments.filter((each) => /^jscpd:ignore-start\b/.test(each.body))) {
    const form =
      `${wrap(found, 'jscpd:ignore-start <reason>')}, and` +
      ` ${wrap(found, 'jscpd:ignore-end')} after the copy`;
    const words = found.body.replace('jscpd:ignore-start', '');
    const at = lineAt(found, found.text.indexOf('jscpd:ignore-start'));
    yield skip('jscpd:ignore-start', at, reasoned(words, comments, found.start), form);
  }
}

// A test skip's reason is in the description where its tool reads one, or in a comment on its line
// or the comment lines above it. Its kind is the unit its runner resolves to and the skip's name,
// so that a test's new title, a longer chain, or another name for its runner keeps an old skip old.
function* testSkips({ file, comments }) {
  for (const found of skippedTests(file)) {
    const at = lineOf(file, found.at);
    const inForm =
      reasonForm(found.description?.text ?? '') ||
      reasonForm(wordsOf(commentsBeside(comments, at)));
    yield skip(found.kind, at, inForm, testSkipForm(found.description));
  }
}

// The reason in the description, in the call or the annotation that holds it, or on the comment
// lines above.
function testSkipForm(told) {
  const above = 'on the comment lines above it';
  if (told === null) return `${TEST_SKIP_REASON} ${above}`;
  const written =
    told.callee === undefined
      ? `{ type: '${told.type}', description: '${TEST_SKIP_REASON}' }`
      : `${told.callee}(<condition>, '${TEST_SKIP_REASON}')`;
  return `${written}, or that reason ${above}`;
}

function commentsBeside(comments, at) {
  return [...commentsOnLine(comments, at), ...commentsAbove(comments, at)];
}

// The reason is in the form in the directive's own words, or on the comment lines above it.
function reasoned(words, comments, line) {
  return reasonForm(words) || reasonForm(wordsOf(commentsAbove(comments, line)));
}

// The line of a comment that holds the character at an index of its text.
function lineAt(found, index) {
  return found.start + found.text.slice(0, index).split('\n').length - 1;
}

// The words written as the comment that holds the directive: in JSX braces, a block or a line.
function wrap(found, words) {
  if (found?.inJsx) return `{/* ${words} */}`;
  return found?.text.startsWith('/*') ? `/* ${words} */` : `// ${words}`;
}
