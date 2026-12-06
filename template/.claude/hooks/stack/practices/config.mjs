// From the react-service template: change the template, not this copy.
import { reasonForm, reasonSteps, short, stop } from './practice.mjs';
import { commentOn, commentsAbove } from './source.mjs';

// The flags that make a checker pass whatever it finds.
const PASS_FLAGS = /--no-exit-code|--passWithNoTests|--exit-?code[ =]0/i;
const CHECKER = /eslint|prettier|\btsc\b|knip|jscpd|vitest|placement-audit/;
const HOOK_FILTER = /^\s*(exclude|files):/i;
const HOOK_SKIP = new RegExp(`stages:.*manual|\\|\\|\\s*true|${PASS_FLAGS.source}`, 'i');
// A line that runs pre-commit, as template-hooks does, runs the template's hooks.
const HOOK_RUN = /^\s*-\s*(id|repo):|pre-commit\s+run/i;
const PASSES_ON_FAILURE = /^\t-|\|\|\s*true/;
const RUNS_A_CHECK = new RegExp(`${CHECKER.source}|\\$\\(MAKE\\)|\\bmake\\b|pre-commit\\s+run`);

const WHERE_THE_REASON_GOES =
  "The reason goes in a comment on the entry's line, or on the comment lines directly above" +
  ' it; it starts with the rule name where there is one. For a removed entry, the edit adds the' +
  ' reason as a comment where the entry was. Only a comment this edit writes counts.\n';

// A config entry that may switch a check off, which needs a reason. addedLines holds the lines
// the edit adds to the entry, on or above one of which its reason goes; a removed entry has none.
export function loosening(text, addedLines) {
  return { text, addedLines };
}

// The lines the edit adds among those the edited file writes these settings on.
export function addedTo(edit, ...settings) {
  const lines = settings.flatMap((each) => (each?.own ? each.lines : []));
  return [...new Set(lines)].filter((at) => edit.addedAt.has(at)).sort((one, other) => one - other);
}

// A loosening named by the first line the edit adds to what decides it now, else by a line the
// edit removed from what held the check before, else by the setting's name.
export function changedSetting(edit, added, before, name) {
  if (added.length > 0) return loosening(`added \`${short(edit.new[added[0]])}\``, added);
  const removed = new Set(edit.removed.map((line) => line.trim()));
  const at = before
    .flatMap((each) => each?.lines ?? [])
    .find((line) => removed.has(edit.old[line]?.trim()));
  if (at === undefined) return loosening(`changed \`${name}\``, []);
  return loosening(`removed \`${short(edit.old[at])}\``, []);
}

// earlier holds the file's comments before the edit.
export function* stopUnreasoned(edit, comments, earlier, loosenings) {
  const found = [...new Map([...loosenings].map((each) => [each.text, each])).values()];
  if (found.length === 0) return;
  const written = writtenBy(comments, earlier);
  const unreasoned = found.filter((each) => !reasoned(each, written));
  if (unreasoned.length === 0) return;
  const stopped =
    'Stopped by the practices hook, skipped-checks rule (in .claude/rules/). This edit may' +
    ` switch off a check in ${edit.rel} without a reason in the required form.\n`;
  const steps = reasonSteps('switching the check off', 'the config change');
  const entries = unreasoned.map((each) => `- ${each.text}`).join('\n');
  yield stop(`${stopped}${steps}${WHERE_THE_REASON_GOES}${entries}`);
}

// The comments the edit writes: those whose text the file holds more often after it than before,
// so that an old reason beside a widened entry does not count, and a reason written again does.
function writtenBy(comments, earlier) {
  const before = Map.groupBy(earlier, (each) => each.text);
  const after = Map.groupBy(comments, (each) => each.text);
  return comments.filter(
    (each) => after.get(each.text).length > (before.get(each.text)?.length ?? 0),
  );
}

function reasoned(found, written) {
  if (found.addedLines.length === 0) {
    // No line of a removed entry is left, so its reason may be in any comment the edit writes.
    return reasonForm(written.map((each) => each.body).join('\n'));
  }
  return found.addedLines.some(
    (at) => reasonForm(commentOn(written, at)) || reasonForm(commentsAbove(written, at)),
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

function addedLines(edit) {
  return [...edit.addedAt].sort((one, other) => one - other);
}

// A conflict-marked file reads as empty, so a session can resolve it one edit at a time.
function removedLinesToJudge(edit) {
  const conflicted = edit.old.some((line) => line.startsWith('<<<<<<< '));
  return conflicted ? [] : edit.removed;
}
