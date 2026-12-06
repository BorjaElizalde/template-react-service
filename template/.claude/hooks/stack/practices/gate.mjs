// From the react-service template: change the template, not this copy.
import { commandsOf } from './commands.mjs';
import { makefileLoosenings } from './config.mjs';
import { expand, makeOf, unreadRulesOf } from './makefile.mjs';
import { hookMakesIn } from './pre-commit.mjs';
import * as runs from './runs.mjs';
import { branchReadings, held } from './settings.mjs';
import { checkSwitch } from './tool-settings.mjs';

const GATE = { in: 'make gate', targets: ['gate'], switches: [] };

// What make gate runs before and after an edit of a Makefile or a .mk file, and what the make of
// each commit hook runs that the gate does not, judged as a config: a looser value the edit
// writes, and a check that ran before that nothing runs after the edit. Each branch of a condition
// is read on its own. The lines the readers do not read are judged by line. A conflict-marked file
// reads as empty.
export function* loosenings(edit) {
  const old = edit.old.some((line) => line.startsWith('<<<<<<< ')) ? [] : edit.old;
  const [before, after] = branchReadings([
    () => makeOf(edit.rel, old),
    () => makeOf(edit.rel, edit.new),
  ]);
  const gates = [before, after].map((makes) => makes.map((make) => readingOf(make, [GATE])));
  const reached = new Set(gates.flat().flatMap((reading) => [...reading.reached]));
  const hooks = [before, after].map((makes) =>
    makes.map((make) => readingOf(make, hookMakesIn(make.dir), reached)),
  );
  yield* runs.loosenings(edit, ...gates);
  yield* runs.loosenings(edit, ...hooks);
  const [unreadBefore, unreadAfter] = [0, 1].map((side) => unreadIn([gates[side], hooks[side]]));
  yield* makefileLoosenings(edit, { before: unreadBefore, after: unreadAfter });
}

// The runs of each make the entries give, with the target whose recipe runs each and the targets
// on the way there, leaving out the targets in skipped.
function readingOf(make, entries, skipped = new Set()) {
  const reading = {
    runs: [],
    unread: new Set(make.unread),
    rules: rulesOf(make),
    reached: new Set(),
  };
  for (const entry of entries) {
    invoke(make, entry.targets, { ...entry, path: [], made: [], skipped }, reading);
  }
  return reading;
}

// One make: each target it reaches runs once, after its prerequisites.
function invoke(make, goals, via, reading) {
  const done = new Set(via.skipped);
  const visit = (name, path) => {
    const target = make.targets.get(name);
    if (done.has(name)) return;
    done.add(name);
    reading.reached.add(name);
    const at = { ...via, target: name, path: [...path, name] };
    for (const { text, origins } of unreadRulesOf(make, name)) {
      reading.runs.push(unreadRun(text, origins, at));
    }
    if (!target) return;
    for (const prerequisite of target.prerequisites) visit(prerequisite, [...path, name]);
    const rule = target.rules.findLast((each) => each.recipe.length > 0);
    for (const line of rule?.recipe ?? []) runLine(make, line, { ...at, rule }, reading);
  };
  for (const goal of goals) visit(goal, via.path);
}

// A recipe line, expanded as make runs it. A - before it, or .IGNORE naming its target, lets each
// failure in it pass; so does a make the gate follows to it whose own failure passes.
function runLine(make, line, at, reading) {
  const expanded = expand(make, line.text);
  const prefix = /^[\s@+-]*/.exec(expanded.text)[0];
  const heldOf = (value, words) =>
    runs.heldBy(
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
  invoke(make, command.targets, { ...at, path: at.path, made: [...at.made, goals] }, reading);
}

// A run, with whether its failure fails the gate or the hook. A checker's run and another command
// that runs a check have settings; any other command is its text.
function runOf(command, at, heldOf) {
  const fails = runs.heldBy(
    at.switches.every((each) => each.fails),
    at.switches.flatMap((each) => each.origins),
  );
  const settings = command.kind === 'check' ? new Map() : command.settings;
  settings?.set('fails', { kind: checkSwitch, setting: fails });
  return {
    in: at.in,
    target: at.target,
    path: at.path,
    key: command.key,
    settings,
    byText: command.kind === 'other',
    fails,
    held: heldOf(command.key, command.words),
    head: at.rule.lines[0],
  };
}

// A rule or a recipe line the readers do not read, from any file, kept as its text: what it
// writes is judged by line, and the gate no longer reaching it is a check taken away.
function unreadRun(text, origins, at) {
  return {
    in: at.in,
    target: at.target,
    path: at.path,
    key: text,
    unread: true,
    held: runs.heldBy(text, origins),
  };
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

function unreadIn(readings) {
  return new Set(readings.flat().flatMap((reading) => [...reading.unread]));
}
