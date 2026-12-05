// From the react-service template: change the template, not this copy.
import { reasonForm, reasonSteps, short, stop } from './practice.mjs';
import { commentOn, commentsAbove, lineOf, ts } from './source.mjs';

// The flags that make a checker pass whatever it finds.
const PASS_FLAGS = /--no-exit-code|--passWithNoTests|--exit-?code[ =]0/i;
const CHECKER = /eslint|prettier|\btsc\b|knip|jscpd|vitest|npm audit|placement-audit/;
const HOOK_FILTER = /^\s*(exclude|files):/i;
const HOOK_SKIP = new RegExp(`stages:.*manual|\\|\\|\\s*true|${PASS_FLAGS.source}`, 'i');
// A line that runs pre-commit, as template-hooks does, runs the template's hooks.
const HOOK_RUN = /^\s*-\s*(id|repo):|pre-commit\s+run/i;
const PASSES_ON_FAILURE = /^\t-|\|\|\s*true/;
const RUNS_A_CHECK = new RegExp(`${CHECKER.source}|\\$\\(MAKE\\)|\\bmake\\b|pre-commit\\s+run`);

// Lists that skip what they name: each item they gain switches a check off for it.
const SKIP_LISTS = /^(ignores?|ignore[A-Z]\w*|exclude)$/;
const LOOSE_SEVERITIES = new Set(['off', 'warn', 0, 1]);
const ERROR_SEVERITIES = new Set(['error', 2]);
// The tsconfig options that hold a check while true, and those that let more pass while true.
const TS_CHECK =
  /^(strict\w*|no(Implicit|Unused|Fallthrough|Unchecked|PropertyAccess)\w+|exactOptionalPropertyTypes|useUnknownInCatchVariables|alwaysStrict|isolatedModules|forceConsistentCasingInFileNames|verbatimModuleSyntax|erasableSyntaxOnly)$/;
const TS_LOOSE =
  /^(allowUnreachableCode|allowUnusedLabels|suppress\w+|skipLibCheck|skipDefaultLibCheck|noStrictGenericChecks)$/;
const LOOSE_SWITCHES = new Set(['passWithNoTests', 'allowOnly']);
const WHERE_THE_REASON_GOES =
  "The reason goes in a comment on the entry's line, or on the comment lines directly above" +
  ' it; it starts with the rule name where there is one. For a removed entry, the edit adds the' +
  ' reason as a comment where the entry was.\n';

// A config entry that may switch a check off, which needs a reason. addedLines holds the lines
// the edit adds to the entry, on or above one of which its reason goes; a removed entry has none.
function loosening(text, addedLines) {
  return { text, addedLines };
}

export function* stopUnreasoned(edit, comments, loosenings) {
  const unreasoned = [...loosenings].filter((found) => !reasoned(found, edit, comments));
  if (unreasoned.length === 0) return;
  const stopped =
    'Stopped by the practices hook, skipped-checks rule (in .claude/rules/). This edit may' +
    ` switch off a check in ${edit.rel} without a reason in the required form.\n`;
  const steps = reasonSteps('switching the check off', 'the config change');
  const entries = unreasoned.map((found) => `- ${found.text}`).join('\n');
  yield stop(`${stopped}${steps}${WHERE_THE_REASON_GOES}${entries}`);
}

function reasoned(found, edit, comments) {
  if (found.addedLines.length === 0) {
    // No line of a removed entry is left, so its reason may be in any comment the edit adds.
    const added = comments.filter((each) => edit.addedAt.has(each.start));
    return reasonForm(added.map((each) => each.body).join('\n'));
  }
  return found.addedLines.some(
    (at) => reasonForm(commentOn(comments, at)) || reasonForm(commentsAbove(comments, at)),
  );
}

export function* preCommitLoosenings(edit) {
  for (const at of addedLines(edit)) {
    const line = edit.new[at];
    if ((HOOK_FILTER.test(line) && narrowsOldChecks(edit, at)) || HOOK_SKIP.test(line)) {
      yield loosening(`added \`${short(line)}\``, [at]);
    }
  }
  for (const line of removedLinesToJudge(edit)) {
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

export function* makefileLoosenings(edit) {
  const added = addedLines(edit).map((at) => edit.new[at]);
  for (const at of addedLines(edit)) {
    const line = edit.new[at];
    if (PASS_FLAGS.test(line) || (PASSES_ON_FAILURE.test(line) && RUNS_A_CHECK.test(line))) {
      yield loosening(`added \`${short(line)}\``, [at]);
    }
  }
  const gate = (added.find((line) => line.startsWith('gate:')) ?? '').split(' ');
  for (const line of removedLinesToJudge(edit)) {
    const tool = CHECKER.exec(line);
    const dropsTool = tool !== null && !added.some((other) => other.includes(tool[0]));
    const dropsLeg =
      line.startsWith('gate:') &&
      line
        .split(' ')
        .slice(1)
        .some((leg) => leg && !gate.includes(leg));
    if (dropsTool || dropsLeg) yield loosening(`removed \`${short(line)}\``, []);
  }
}

// Each path an ignore file gains is a file its tool stops reading.
export function* ignoreFileLoosenings(edit) {
  for (const at of addedLines(edit)) {
    const line = edit.new[at].trim();
    if (line && !line.startsWith('#')) yield loosening(`added \`${short(line)}\``, [at]);
  }
}

// A config written as JavaScript, TypeScript or JSON: eslint.config.js, tsconfig.json, knip.js,
// vitest.config.ts. old is null when the file did not parse before the edit, and reads as empty.
export function* settingLoosenings(edit, fresh, old) {
  const after = [...settingsIn(fresh.file, [])];
  const before = old ? [...settingsIn(old.file, [])] : [];
  for (const setting of after) {
    if (edit.addedAt.has(setting.at) && loosens(setting, before)) {
      yield loosening(`added \`${short(edit.new[setting.at])}\``, [setting.at]);
    }
  }
  for (const setting of before) {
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
  if (ts.isStringLiteralLike(node)) return node.text;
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
  if (setting.index !== undefined) return false;
  if (TS_CHECK.test(name)) return setting.value === false && !earlier.some(sameValue(setting));
  if (TS_LOOSE.test(name) || LOOSE_SWITCHES.has(name)) {
    return setting.value === true && !earlier.some(sameValue(setting));
  }
  if (setting.path.includes('thresholds') && typeof setting.value === 'number') {
    return earlier.some((other) => typeof other.value === 'number' && other.value > setting.value);
  }
  return false;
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
  if (TS_CHECK.test(name)) return setting.value === true;
  return setting.path.includes('thresholds') && typeof setting.value === 'number';
}

// Whether a setting after the edit still holds the check that one before it held.
function keeps(after, before) {
  if (!samePath(after, before)) return false;
  if (severity(before)) return severity(after) && ERROR_SEVERITIES.has(after.value);
  if (before.index !== undefined) return after.value === before.value;
  if (TS_CHECK.test(before.path.at(-1))) return after.value === true;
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
