// From the react-service template: change the template, not this copy.
import { reasonForm, reasonSteps, short, stop } from './practice.mjs';
import { commentOn, commentsAbove, lineOf, ts } from './source.mjs';

// The flags that make a checker pass whatever it finds.
const PASS_FLAGS = /--no-exit-code|--passWithNoTests|--exit-?code[ =]0/i;
const CHECKER = /eslint|prettier|\btsc\b|knip|jscpd|vitest|placement-audit/;
const HOOK_FILTER = /^\s*(exclude|files):/i;
const HOOK_SKIP = new RegExp(`stages:.*manual|\\|\\|\\s*true|${PASS_FLAGS.source}`, 'i');
// A line that runs pre-commit, as template-hooks does, runs the template's hooks.
const HOOK_RUN = /^\s*-\s*(id|repo):|pre-commit\s+run/i;
const PASSES_ON_FAILURE = /^\t-|\|\|\s*true/;
const RUNS_A_CHECK = new RegExp(`${CHECKER.source}|\\$\\(MAKE\\)|\\bmake\\b|pre-commit\\s+run`);

// Lists that skip what they name: each item they gain switches a check off for it.
const SKIP_LISTS = /^(ignores?|ignore[A-Z]\w*|exclude|testIgnore|grepInvert)$/;
const LOOSE_SEVERITIES = new Set(['off', 'warn', 0, 1]);
const ERROR_SEVERITIES = new Set(['error', 2]);
// The tsconfig options that hold a check while true, and those that let more pass while true.
export const TS_CHECK =
  /^(strict\w*|no(Implicit|Unused|Fallthrough|Unchecked|PropertyAccess)\w+|exactOptionalPropertyTypes|useUnknownInCatchVariables|alwaysStrict|isolatedModules|forceConsistentCasingInFileNames|verbatimModuleSyntax|erasableSyntaxOnly)$/;
export const TS_LOOSE =
  /^(allowUnreachableCode|allowUnusedLabels|suppress\w+|skipLibCheck|skipDefaultLibCheck|noStrictGenericChecks|noCheck)$/;
const LOOSE_SWITCHES = new Set(['passWithNoTests', 'allowOnly']);
// A test runner's switch that holds a check while true, its filters, and its counts of tries.
const CHECK_SWITCHES = new Set(['forbidOnly']);
const TEST_FILTERS = new Set(['grep', 'testNamePattern']);
const RETRIES = new Set(['retries', 'retry']);
const WHERE_THE_REASON_GOES =
  "The reason goes in a comment on the entry's line, or on the comment lines directly above" +
  ' it; it starts with the rule name where there is one. For a removed entry, the edit adds the' +
  ' reason as a comment where the entry was.\n';
const ONLY_WRITTEN = 'Only a comment this edit writes counts.\n';
const ABOVE_THE_LINE =
  'The tool reads each whole line of the file as a path or a fingerprint, so the reason goes on' +
  ' the comment lines directly above the line.\n';
const IN_THE_LIST =
  'jscpd reads no comment, so the reason goes in an item the edit adds to the "//" list of' +
  ' .jscpd.json. Only an item this edit writes counts.\n';

// A config entry that may switch a check off, which needs a reason. addedLines holds the lines
// the edit adds to the entry, on or above one of which its reason goes; a removed entry has none.
// head is the first line of the ESLint entry or the list that holds it, above which its reason
// may go too.
export function loosening(text, addedLines, head) {
  return { text, addedLines, head };
}

// The lines the edit adds among those the edited file writes these settings on.
export function addedTo(edit, ...settings) {
  const lines = settings.flatMap((each) => (each?.own ? each.lines : []));
  return [...new Set(lines)].filter((at) => edit.addedAt.has(at)).sort((one, other) => one - other);
}

// A loosening named by the first line the edit adds to what decides it now, else by a line the
// edit removed from what held the check before, else by the setting's name. holder is the ESLint
// entry or the setting that holds what the edit adds.
export function changedSetting(edit, added, before, name, holder) {
  if (added.length > 0) {
    const head = holder?.own ? holder.lines[0] : undefined;
    return loosening(`added \`${short(edit.new[added[0]])}\``, added, head);
  }
  const removed = new Set(edit.removed.map((line) => line.trim()));
  const at = before
    .flatMap((each) => each?.lines ?? [])
    .find((line) => removed.has(edit.old[line]?.trim()));
  if (at === undefined) return loosening(`changed \`${name}\``, []);
  return loosening(`removed \`${short(edit.old[at])}\``, []);
}

// A loosening in an ignore file, which is judged by line.
export function* stopUnreasoned(edit, comments, loosenings) {
  // No line of a removed entry is left, so its reason may be in any comment the edit adds.
  const added = comments.filter((each) => edit.addedAt.has(each.start));
  const unreasoned = [...loosenings].filter((found) => !reasoned(found, comments, added));
  yield* stopFor(edit, unreasoned, ABOVE_THE_LINE);
}

// A loosening in a config judged by value, whose reason counts only when the edit writes it, so
// that an old reason beside an entry the edit widens does not pass it. earlier holds the file's
// comments before the edit.
export function* stopUnwritten(edit, comments, earlier, loosenings) {
  const written = writtenBy(comments, earlier);
  const unreasoned = unique(loosenings).filter((each) => !reasoned(each, written, written));
  yield* stopFor(edit, unreasoned, `${WHERE_THE_REASON_GOES}${ONLY_WRITTEN}`);
}

// A loosening in .jscpd.json, whose reason goes in the items the edit writes into its "//" list,
// since jscpd reads no comment. notes holds the list's items after the edit, and earlier before.
export function* stopUnlisted(edit, notes, earlier, loosenings) {
  const written = writtenBy(notes, earlier).map((each) => each.text);
  yield* stopFor(edit, reasonForm(written.join('\n')) ? [] : unique(loosenings), IN_THE_LIST);
}

// jscpd 5.4.3 reads .jscpd.json only as plain JSON: with a comment or a trailing comma in it, it
// runs with its defaults, which pass any copy.
export function* stopUnreadJson(edit) {
  if (!isJson(edit.old) || isJson(edit.new)) return;
  yield stop(
    'Stopped by the practices hook, skipped-checks rule (in .claude/rules/). jscpd reads' +
      ` ${edit.rel} only as plain JSON, and after this edit it is not, so make duplication would` +
      ' check no copy: jscpd passes any copy or fails every run, by its version. Write it as' +
      ' plain JSON, with no comment and no trailing comma; a reason goes in an item of its "//"' +
      ' list.',
  );
}

// knip reads a knip.json, knip.jsonc, .knip.json or .knip.jsonc before knip.js, so a new one
// replaces the seeded settings whole, and no reason lets it in.
export function* stopNewKnipJson(edit) {
  if (edit.old.some((line) => line.trim() !== '')) return;
  yield stop(
    'Stopped by the practices hook, skipped-checks rule (in .claude/rules/). knip reads a' +
      ` ${edit.rel} before knip.js, so a ${edit.rel} replaces the seeded settings whole: never` +
      ' add one. Change knip.js instead.',
  );
}

function isJson(lines) {
  try {
    JSON.parse(lines.join('\n'));
    return true;
  } catch {
    return false;
  }
}

// A loosening found more than once, such as in each branch of a condition, is named once.
function unique(loosenings) {
  return [...new Map([...loosenings].map((each) => [each.text, each])).values()];
}

function* stopFor(edit, unreasoned, where) {
  if (unreasoned.length === 0) return;
  const stopped =
    'Stopped by the practices hook, skipped-checks rule (in .claude/rules/). This edit may' +
    ` switch off a check in ${edit.rel} without a reason in the required form.\n`;
  const steps = reasonSteps('switching the check off', 'the config change');
  const entries = unreasoned.map((found) => `- ${found.text}`).join('\n');
  yield stop(`${stopped}${steps}${where}${entries}`);
}

// The comments the edit writes: those whose text the file holds more often after it than before,
// so that a reason written again for a second entry counts.
function writtenBy(comments, earlier) {
  const before = Map.groupBy(earlier, (each) => each.text);
  const after = Map.groupBy(comments, (each) => each.text);
  return comments.filter(
    (each) => after.get(each.text).length > (before.get(each.text)?.length ?? 0),
  );
}

// beside holds the comments a reason may be in on or above an entry, and anywhere those it may be
// in for a removed entry.
function reasoned(found, beside, anywhere) {
  if (found.addedLines.length === 0) {
    return reasonForm(anywhere.map((each) => each.body).join('\n'));
  }
  if (found.head !== undefined && reasonForm(commentsAbove(beside, found.head))) return true;
  return found.addedLines.some(
    (at) => reasonForm(commentOn(beside, at)) || reasonForm(commentsAbove(beside, at)),
  );
}

// A pre-commit file judged by line: the lines unread names before and after the edit, or each line
// when the reader read none of the file.
export function* preCommitLoosenings(edit, unread) {
  for (const at of addedLines(edit).filter((each) => unread?.after.has(each) ?? true)) {
    const line = edit.new[at];
    if ((HOOK_FILTER.test(line) && narrowsOldChecks(edit, at)) || HOOK_SKIP.test(line)) {
      yield loosening(`added \`${short(line)}\``, [at]);
    }
  }
  const earlier = unread && new Set([...unread.before].map((at) => edit.old[at].trim()));
  for (const line of removedLinesToJudge(edit).filter(
    (each) => earlier?.has(each.trim()) ?? true,
  )) {
    if (HOOK_RUN.test(line)) yield loosening(`removed \`${short(line)}\``, []);
  }
}

// A top-level line narrows every hook; one in a hook narrows it unless the edit adds the hook.
function narrowsOldChecks(edit, at) {
  if (/^\S/.test(edit.new[at])) return true;
  for (let above = at - 1; above >= 0; above -= 1) {
    if (/^\s*-\s*id:/.test(edit.new[above])) return !edit.addedAt.has(above);
  }
  return true;
}

// A command or a line that lets a check pass by its words: a pass flag, or a failure that passes
// while it names a check.
export function letsACheckPass(text, failurePasses) {
  return PASS_FLAGS.test(text) || (failurePasses && RUNS_A_CHECK.test(text));
}

// The lines of a Makefile that the readers of make and of the shell do not read, judged by line.
// unread holds those lines before and after the edit.
export function* makefileLoosenings(edit, unread) {
  const added = addedLines(edit).map((at) => edit.new[at]);
  for (const at of addedLines(edit).filter((each) => unread.after.has(each))) {
    const line = edit.new[at];
    if (letsACheckPass(line, PASSES_ON_FAILURE.test(line))) {
      yield loosening(`added \`${short(line)}\``, [at]);
    }
  }
  const earlier = new Set([...unread.before].map((at) => edit.old[at].trim()));
  for (const line of removedLinesToJudge(edit).filter((each) => earlier.has(each.trim()))) {
    const tool = CHECKER.exec(line);
    if (tool !== null && !added.some((other) => other.includes(tool[0]))) {
      yield loosening(`removed \`${short(line)}\``, []);
    }
  }
}

// Each path an ignore file gains is a file its tool stops reading, and each fingerprint a finding
// gitleaks skips. In .prettierignore, a line that starts with `!` can only take a path back; in
// .gitleaksignore, it is a fingerprint like any other.
export function* ignoreFileLoosenings(edit) {
  const harmless = edit.rel.endsWith('.prettierignore') ? /^[#!]/ : /^#/;
  for (const at of addedLines(edit)) {
    const line = edit.new[at].trim();
    if (line && !harmless.test(line)) yield loosening(`added \`${short(line)}\``, [at]);
  }
}

// A setting of a config written as JavaScript, TypeScript or JSON on a line the reader of
// settings.mjs did not read, such as `config.push(…)` after the config: it is judged by its name,
// so that a loosening in a shape the reader cannot follow still stops. read holds the lines the
// reader read before and after the edit. old is null when the file did not parse before the edit.
export function* unreadLoosenings(edit, fresh, old, read) {
  const after = [...settingsIn(fresh.file, [])];
  const before = old ? [...settingsIn(old.file, [])] : [];
  for (const setting of after) {
    if (!edit.addedAt.has(setting.at) || read.after.has(setting.at)) continue;
    if (loosens(setting, before)) {
      yield loosening(`added \`${short(edit.new[setting.at])}\``, [setting.at]);
    }
  }
  for (const setting of before) {
    if (read.before.has(setting.at)) continue;
    if (keepsACheck(setting) && !after.some((other) => keeps(other, setting))) {
      yield loosening(`removed \`${short(edit.old[setting.at])}\``, []);
    }
  }
}

// Each setting the file holds, with the names that lead to it: a property with a plain value, an
// item of a list with its index, or a spread.
function* settingsIn(node, path) {
  const file = node.getSourceFile();
  if (ts.isSpreadElement(node) || ts.isSpreadAssignment(node)) {
    const spread = `...${node.expression.getText(file)}`;
    yield { path: [...path, spread], value: spread, at: lineOf(file, node), spread: true };
    return;
  }
  if (!ts.isPropertyAssignment(node)) {
    for (const child of node.getChildren()) yield* settingsIn(child, path);
    return;
  }
  const inner = [...path, node.name.text ?? node.name.getText(file)];
  const { initializer } = node;
  if (ts.isArrayLiteralExpression(initializer)) {
    for (const [index, item] of initializer.elements.entries()) {
      if (ts.isSpreadElement(item)) continue;
      yield { path: inner, value: plainValue(item), at: lineOf(file, item), index };
    }
  } else if (!ts.isObjectLiteralExpression(initializer)) {
    yield { path: inner, value: plainValue(initializer), at: lineOf(file, node) };
  }
  yield* settingsIn(initializer, inner);
}

function plainValue(node) {
  if (ts.isStringLiteralLike(node) || ts.isRegularExpressionLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  return undefined;
}

function loosens(setting, before) {
  const name = setting.path.at(-1);
  const earlier = before.filter((other) => samePath(other, setting));
  if (setting.spread) return false;
  if (setting.index !== undefined && SKIP_LISTS.test(name)) {
    return !earlier.some((other) => other.value === setting.value);
  }
  if (severity(setting)) {
    return LOOSE_SEVERITIES.has(setting.value) && !earlier.some(sameValue(setting));
  }
  if (TEST_FILTERS.has(name)) return !earlier.some(sameValue(setting));
  if (setting.index !== undefined) return false;
  if (isCheck(name)) return setting.value === false && !earlier.some(sameValue(setting));
  if (TS_LOOSE.test(name) || LOOSE_SWITCHES.has(name)) {
    return setting.value === true && !earlier.some(sameValue(setting));
  }
  if (RETRIES.has(name)) {
    return setting.value > 0 && !earlier.some((other) => other.value >= setting.value);
  }
  if (setting.path.includes('thresholds') && typeof setting.value === 'number') {
    return earlier.some((other) => typeof other.value === 'number' && other.value > setting.value);
  }
  return false;
}

function isCheck(name) {
  return TS_CHECK.test(name) || CHECK_SWITCHES.has(name);
}

// A rule's level: its value, or the first item of its list of options.
function severity(setting) {
  return setting.path.at(-2) === 'rules' && (setting.index ?? 0) === 0;
}

function keepsACheck(setting) {
  const name = setting.path.at(-1);
  if (setting.spread || name === 'extends') return true;
  if (severity(setting)) return ERROR_SEVERITIES.has(setting.value);
  if (setting.index !== undefined) return name === 'include';
  if (isCheck(name)) return setting.value === true;
  return setting.path.includes('thresholds') && typeof setting.value === 'number';
}

// Whether a setting after the edit still holds the check that one before it held.
function keeps(after, before) {
  if (!samePath(after, before)) return false;
  if (severity(before)) return severity(after) && ERROR_SEVERITIES.has(after.value);
  if (before.index !== undefined) return after.value === before.value;
  if (isCheck(before.path.at(-1))) return after.value === true;
  return true;
}

function samePath(one, other) {
  return one.path.join('\n') === other.path.join('\n');
}

function sameValue(setting) {
  return (other) => other.value === setting.value;
}

function addedLines(edit) {
  return [...edit.addedAt].sort((one, other) => one - other);
}

// A conflict-marked file reads as empty, so a session can resolve it one edit at a time.
function removedLinesToJudge(edit) {
  const conflicted = edit.old.some((line) => line.startsWith('<<<<<<< '));
  return conflicted ? [] : edit.removed;
}
