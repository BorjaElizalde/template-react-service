// From the react-service template: change the template, not this copy.
import { addedTo, changedSetting, letsACheckPass, loosening } from './config.mjs';
import { short } from './practice.mjs';
import { held } from './settings.mjs';

// What a gate or the commit hooks run before and after an edit, judged as a config: a looser
// value the edit writes, and a check that ran before that nothing runs after the edit. Each
// reading holds its runs, and rules: the lines of the edited file that write each place a run is
// reached through. A run has its key, the tool or the command it runs; where it runs, in; its
// target, the place that runs it, and path, the places on the way there; its settings, each with
// its kind; and whether its failure fails, held by the lines that decide it.
export function* loosenings(edit, before, after) {
  for (const [index, reading] of after.entries()) yield* looserRuns(edit, before[index], reading);
  for (const [index, reading] of before.entries()) {
    yield* lostRuns(edit, reading, after[index], after);
  }
}

// A value with the lines of the edited file that write it, or else those that bring it from
// another file.
export function heldBy(value, origins) {
  const from = [...new Set(origins)];
  const own = from.filter((origin) => origin.own);
  const lines = (own.length > 0 ? own : from)
    .map((origin) => origin.line)
    .filter((line) => line !== undefined);
  return held(
    value,
    [...new Set(lines)].sort((one, other) => one - other),
    own.length > 0,
  );
}

// Gives the function that holds a value by the words that write it, from the origin of each
// character of the text the words are in.
export function heldByWords(origins) {
  return (value, words) =>
    heldBy(
      value,
      words.flatMap((word) => origins.slice(word.start, word.end)),
    );
}

// A run after the edit is judged against its pair before it, or against no setting when it has
// none, as a new Vitest project is. A command no table reads is judged by its text too. A line
// the readers do not read is judged by line.
function* looserRuns(edit, before, after) {
  const pairs = paired(before.runs, after.runs);
  for (const run of after.runs) {
    if (run.settings) yield* looserSettings(edit, run, pairs.get(run));
    if (run.byText) yield* looserText(edit, run);
  }
}

function* looserSettings(edit, run, earlier) {
  const names = new Set([...run.settings.keys(), ...(earlier?.settings?.keys() ?? [])]);
  for (const name of names) {
    const { kind } = run.settings.get(name) ?? earlier.settings.get(name);
    const before = earlier?.settings?.get(name)?.setting;
    for (const found of kind(edit, name, before, run.settings.get(name)?.setting)) {
      yield written(edit, found, run);
    }
  }
}

function* looserText(edit, run) {
  const added = addedTo(edit, run.held, run.fails);
  if (added.length > 0 && letsACheckPass(run.key, !run.fails.value)) {
    yield loosening(`added \`${short(edit.new[added[0]])}\``, added, run.head);
  }
}

// A looser value is named by the line the edit added to its run; its reason may also go above
// the line of what holds the run, its target or its hook.
function written(edit, found, run) {
  const added = found.addedLines.length > 0 ? found.addedLines : addedTo(edit, run.held, run.fails);
  const text =
    added === found.addedLines || added.length === 0
      ? found.text
      : `added \`${short(edit.new[added[0]])}\``;
  return loosening(`\`${short(run.key)}\` in ${run.in}: ${text}`, added, run.head ?? found.head);
}

// A run before the edit with no pair after it is a check taken away when no run after the edit,
// in any reading, holds it, so that a check moved into one branch of a condition, or into a hook
// of another id, is held. It is named by the first line the edit added to a rule on the way to
// it, else by a line the edit removed. An unread line the edit removes is judged by line.
function* lostRuns(edit, before, after, readings) {
  const kept = new Set(paired(before.runs, after.runs).values());
  for (const run of before.runs) {
    if (
      kept.has(run) ||
      readings.some(({ runs }) => runs.some((other) => holds(edit, other, run))) ||
      (run.unread && removedBy(edit, run))
    ) {
      continue;
    }
    const rules = run.path.map((target) => after.rules.get(target));
    const holder = rules.findLast((rule) => rule?.own);
    const earlier = [run.held, ...run.path.map((target) => before.rules.get(target))];
    const found = changedSetting(edit, addedTo(edit, ...rules), earlier, run.key, holder);
    yield { ...found, text: `\`${short(run.key)}\` no longer runs in ${run.in}: ${found.text}` };
  }
}

function removedBy(edit, run) {
  const removed = new Set(edit.removed.map((line) => line.trim()));
  return run.held.own && run.held.lines.some((at) => removed.has(edit.old[at].trim()));
}

// The same command, or a run of the same tool that is no looser, wherever its values come from.
function holds(edit, run, earlier) {
  if (run.key !== earlier.key) return false;
  if (!earlier.settings) return true;
  const names = new Set([...run.settings.keys(), ...earlier.settings.keys()]);
  return [...names].every((name) => {
    const { kind } = run.settings.get(name) ?? earlier.settings.get(name);
    const before = owned(earlier.settings.get(name)?.setting);
    return kind(edit, name, before, owned(run.settings.get(name)?.setting)).next().done;
  });
}

function owned(setting) {
  if (setting === undefined) return undefined;
  const value = Array.isArray(setting.value)
    ? setting.value.map((item) => ({ ...item, own: true }))
    : setting.value;
  return { ...setting, value, own: true };
}

// Each run after the edit with the run before it of the same tool or command in the same place,
// in the order they run, else with one in another place that no run there pairs with, so that a
// hook renamed is judged against its old values.
function paired(before, after) {
  const earlier = Map.groupBy(before, pairKey);
  const seen = new Map();
  const pairs = new Map(
    after.map((run) => {
      const index = seen.get(pairKey(run)) ?? 0;
      seen.set(pairKey(run), index + 1);
      return [run, earlier.get(pairKey(run))?.[index]];
    }),
  );
  const kept = new Set(pairs.values());
  const moved = before.filter((run) => !kept.has(run));
  for (const [run, pair] of pairs) {
    const found = pair ? -1 : moved.findIndex((each) => each.key === run.key);
    if (found >= 0) pairs.set(run, moved.splice(found, 1)[0]);
  }
  return pairs;
}

function pairKey(run) {
  return `${run.in}\n${run.target}\n${run.key}`;
}
