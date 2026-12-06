// From the react-service template: change the template, not this copy.
import { commandsOf } from './commands.mjs';
import {
  addedTo,
  changedSetting,
  letsACheckPass,
  loosening,
  makefileLoosenings,
} from './config.mjs';
import { expand, makeOf, unreadRulesOf } from './makefile.mjs';
import { short } from './practice.mjs';
import { branchReadings, held } from './settings.mjs';
import { checkSwitch } from './tool-settings.mjs';

const GATE = 'gate';

// What make gate runs before and after an edit of a Makefile or a .mk file, judged as a config:
// a looser value the edit writes, and a check the gate ran that nothing runs after the edit.
// Each branch of a condition is read on its own. The lines the readers do not read are judged by
// line. A conflict-marked file reads as empty.
export function* loosenings(edit) {
  const old = edit.old.some((line) => line.startsWith('<<<<<<< ')) ? [] : edit.old;
  const [before, after] = branchReadings([
    () => gateOf(edit.rel, old),
    () => gateOf(edit.rel, edit.new),
  ]);
  for (const [index, reading] of after.entries()) yield* looserRuns(edit, before[index], reading);
  for (const [index, reading] of before.entries()) {
    yield* lostRuns(edit, reading, after[index], after);
  }
  yield* makefileLoosenings(edit, { before: unreadIn(before), after: unreadIn(after) });
}

// The runs of make gate: each command its reached targets' recipes run, with the target whose
// recipe runs it and the targets on the way there.
function gateOf(rel, lines) {
  const make = makeOf(rel, lines);
  const reading = { runs: [], unread: new Set(make.unread), rules: rulesOf(make) };
  invoke(make, [GATE], { switches: [], path: [], made: [] }, reading);
  return reading;
}

// One make: each target it reaches runs once, after its prerequisites.
function invoke(make, goals, via, reading) {
  const done = new Set();
  const visit = (name, path) => {
    const target = make.targets.get(name);
    if (done.has(name)) return;
    done.add(name);
    const at = { target: name, path: [...path, name] };
    for (const { text, origins } of unreadRulesOf(make, name)) {
      reading.runs.push(unreadRun(text, origins, at));
    }
    if (!target) return;
    for (const prerequisite of target.prerequisites) visit(prerequisite, [...path, name]);
    const rule = target.rules.findLast((each) => each.recipe.length > 0);
    for (const line of rule?.recipe ?? []) runLine(make, line, { ...via, ...at, rule }, reading);
  };
  for (const goal of goals) visit(goal, via.path);
}

// A recipe line, expanded as make runs it. A - before it, or .IGNORE naming its target, lets each
// failure in it pass; so does a make the gate follows to it whose own failure passes.
function runLine(make, line, at, reading) {
  const expanded = expand(make, line.text);
  const prefix = /^[\s@+-]*/.exec(expanded.text)[0];
  const heldOf = (value, words) =>
    heldBy(
      value,
      words.flatMap((word) =>
        expanded.from.slice(prefix.length + word.start, prefix.length + word.end),
      ),
    );
  const commands = commandsOf(expanded.text.slice(prefix.length), heldOf);
  if (commands === null) {
    for (const { origin } of line.parts) if (origin.own) reading.unread.add(origin.line);
    const origins = line.parts.map((part) => part.origin);
    reading.runs.push(unreadRun(expanded.text.slice(prefix.length), origins, at));
    return;
  }
  const ignored = make.ignored.find(
    (each) => each.names.length === 0 || each.names.includes(at.target),
  );
  const origins = [...line.parts.map((part) => part.origin), ...(ignored ? [ignored.origin] : [])];
  const passes = prefix.includes('-') || ignored !== undefined;
  for (const command of commands) {
    const fails = command.fails && !passes && !command.ignoring;
    const switches = [...at.switches, { fails, origins }];
    if (command.kind === 'make') followed(make, command, { ...at, switches }, reading);
    else reading.runs.push(runOf(command, { ...at, switches }, heldOf));
  }
}

function followed(make, command, at, reading) {
  const goals = command.targets.join(' ');
  if (at.made.includes(goals)) return;
  const via = { switches: at.switches, path: at.path, made: [...at.made, goals] };
  invoke(make, command.targets, via, reading);
}

// A run, with whether its failure fails the gate. A checker's run and another command that runs a
// check have settings; any other command is its text.
function runOf(command, at, heldOf) {
  const fails = heldBy(
    at.switches.every((each) => each.fails),
    at.switches.flatMap((each) => each.origins),
  );
  const settings = command.kind === 'check' ? new Map() : command.settings;
  settings?.set('fails', { kind: checkSwitch, setting: fails });
  return {
    target: at.target,
    path: at.path,
    key: command.key,
    settings,
    fails,
    held: heldOf(command.key, command.words),
    head: at.rule.lines[0],
  };
}

// A rule or a recipe line the readers do not read, from any file, kept as its text: what it
// writes is judged by line, and the gate no longer reaching it is a check taken away.
function unreadRun(text, origins, at) {
  return { target: at.target, path: at.path, key: text, unread: true, held: heldBy(text, origins) };
}

// A value with the lines of the edited file that write it, or else those that bring it from
// another file.
function heldBy(value, origins) {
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

// The lines of the edited file that write each target's rules.
function rulesOf(make) {
  return new Map(
    [...make.targets].map(([name, target]) => {
      const lines = target.rules.flatMap((rule) => rule.lines);
      return [name, held(name, lines, lines.length > 0)];
    }),
  );
}

// A run after the edit is judged against its pair before it, or against no setting when it has
// none, as a new Vitest project is. A command no table reads is judged by its text.
function* looserRuns(edit, before, after) {
  const pairs = paired(before.runs, after.runs);
  for (const run of after.runs) {
    if (run.settings) yield* looserSettings(edit, run, pairs.get(run));
    else if (!run.unread) yield* looserText(edit, run);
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
// the line of its target.
function written(edit, found, run) {
  const added = found.addedLines.length > 0 ? found.addedLines : addedTo(edit, run.held, run.fails);
  const text =
    added === found.addedLines || added.length === 0
      ? found.text
      : `added \`${short(edit.new[added[0]])}\``;
  return loosening(`\`${short(run.key)}\` in make gate: ${text}`, added, run.head ?? found.head);
}

// A run before the edit with no pair after it is a check taken away when no run after the edit,
// in any reading, holds it, so that a check moved into one branch of a condition is held. It is
// named by the first line the edit added to a rule on the gate's way to it, else by a line the
// edit removed. An unread line the edit removes is judged by line.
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
    yield { ...found, text: `\`${short(run.key)}\` no longer runs in make gate: ${found.text}` };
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

// Each run after the edit with the run before it of the same tool or command in the same target,
// in the order the gate runs them.
function paired(before, after) {
  const earlier = Map.groupBy(before, pairKey);
  const seen = new Map();
  return new Map(
    after.map((run) => {
      const index = seen.get(pairKey(run)) ?? 0;
      seen.set(pairKey(run), index + 1);
      return [run, earlier.get(pairKey(run))?.[index]];
    }),
  );
}

function pairKey(run) {
  return `${run.target}\n${run.key}`;
}

function unreadIn(readings) {
  return new Set(readings.flatMap((reading) => [...reading.unread]));
}
