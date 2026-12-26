// From the react-service template: change the template, not this copy.
import { DURABILITY, andMore, remind, short, stop } from './practice.mjs';
import { commentsOfSkippedChecks } from './skipped-checks.mjs';
import { hashComments, isPlain } from './source.mjs';

// Version-bound only where the word alone has ordinary uses ("since the lock is held").
const HISTORY = new RegExp(
  [
    String.raw`\b(no longer|anymore|used to)\b`,
    String.raw`\b(since|as of)\s+v?\d+\.\d+`,
    String.raw`\bv?\d+\.\d+(\.\d+)*\s+(dropped|removed|added|deprecated|renamed|changed)\b`,
    String.raw`\b(dropped|removed|added|deprecated|renamed)\s+in\s+v?\d+\.\d+`,
  ].join('|'),
  'i',
);

export function* inCode(edit, fresh, old) {
  const comments = addedExplanations(edit, fresh, old);
  if (comments.length === 0) return;
  const bullets = comments.map((found) => `- \`${short(found.body.split('\n')[0])}\``).join('\n');
  yield stop(
    'Stopped by the practices hook, comment rule (in .claude/rules/). This edit adds or changes a' +
      ` comment that is not the reason for a skipped check:\n${bullets}\n` +
      'Remove the whole text, the old part too. Say it with a name, a type, a smaller function or' +
      ' a test, and leave the rest out. Only a fact that a later session needs and that no code' +
      " can show, such as how a provider behaves, goes in a rule file: the project's own one for" +
      ' that topic in .claude/rules/, or a new one. The reason for a skipped check stays, in the' +
      ' form that the skipped-checks rule gives: on the lines directly above its directive, or' +
      ' after it where the tool reads one there.',
  );
}

export function* inConfig(edit, fresh, old) {
  yield* reminder(addedExplanations(edit, fresh, old));
}

// A file whose comments start with `#`.
export function* inText(edit) {
  yield* reminder(added(edit, hashComments(edit.new), hashComments(edit.old)));
}

function addedExplanations(edit, fresh, old) {
  const allowed = commentsOfSkippedChecks(fresh);
  const comments = added(edit, fresh.comments, old ? old.comments : []);
  return comments.filter((found) => !allowed.has(found));
}

function added(edit, comments, oldComments) {
  const before = new Set(oldComments.map((found) => found.text));
  return comments.filter((found) => addsALineOf(edit, found) && !before.has(found.text));
}

function* reminder(comments) {
  const prose = comments.filter(isPlain).map((found) => found.body.split('\n')[0]);
  if (prose.length === 0) return;
  const history = prose.map((text) => HISTORY.exec(text)).find(Boolean);
  const note = history
    ? `\nIt reads like history (\`${history[0]}\`): say what holds and why, not what changed.`
    : '';
  yield remind(
    'Practices hook, comment rule (in .claude/rules/). This edit adds a comment:' +
      ` \`${short(prose[0])}\`${andMore(prose)}. Keep it only if that rule allows it. ${DURABILITY}` +
      note,
  );
}

function addsALineOf(edit, found) {
  for (let at = found.start; at <= found.end; at += 1) if (edit.addedAt.has(at)) return true;
  return false;
}
