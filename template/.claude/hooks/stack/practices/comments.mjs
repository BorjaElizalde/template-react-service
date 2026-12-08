// From the react-service template: change the template, not this copy.
import { DURABILITY, andMore, remind, short } from './practice.mjs';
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

export function* inSource(edit, fresh, old) {
  yield* added(edit, fresh.comments, old ? old.comments : []);
}

// A file whose comments start with `#`.
export function* inText(edit) {
  yield* added(edit, hashComments(edit.new), hashComments(edit.old));
}

function* added(edit, comments, oldComments) {
  const before = new Set(oldComments.map((found) => found.text));
  const prose = comments
    .filter((found) => addsALineOf(edit, found) && !before.has(found.text))
    .filter(isPlain)
    .map((found) => found.body.split('\n')[0]);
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
