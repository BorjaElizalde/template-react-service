// From the react-service template: change the template, not this copy.
import { posix } from 'node:path';

import { commandsOf } from './commands.mjs';
import { addedTo, changedSetting, preCommitLoosenings } from './config.mjs';
import { regexSamples } from './paths.mjs';
import * as runs from './runs.mjs';
import { at, held, isObject, items } from './settings.mjs';
import { linesOnDisk } from './source.mjs';
import { checkSwitch } from './tool-settings.mjs';

const FILES = ['.pre-commit-config.yaml', 'pre-commit.base.yaml'];
// template-hooks runs the hooks of pre-commit.base.yaml with `pre-commit run`, whose stage is
// pre-commit unless it is given another.
const BASE = /(^|\/)pre-commit\.base\.yaml$/;
// pre-commit 4.7.0's stages, at each of which a hook that names none runs, and its old names for
// three of them.
const STAGES = [
  'commit-msg',
  'post-checkout',
  'post-commit',
  'post-merge',
  'post-rewrite',
  'pre-commit',
  'pre-merge-commit',
  'pre-push',
  'pre-rebase',
  'prepare-commit-msg',
  'manual',
];
const OLD_STAGES = { commit: 'pre-commit', push: 'pre-push', 'merge-commit': 'pre-merge-commit' };
const SHELLS = new Set(['sh', 'bash', 'dash', 'ksh', 'zsh']);
const KEY = /^([A-Za-z0-9_][\w.-]*|'[^']*'|"[^"\\]*")\s*:(?:\s+(.+))?$/;
const TRUE = /^(true|True|TRUE|yes|Yes|YES|on|On|ON)$/;
const FALSE = /^(false|False|FALSE|no|No|NO|off|Off|OFF)$/;

// The values the reader reads at each place, by what pre-commit takes there.
const text = (setting) => typeof setting.value === 'string';
const texts = (setting) => Array.isArray(setting.value) && setting.value.every(text);
const list = (setting) => Array.isArray(setting.value);
const regex = (setting) => text(setting) && regexSamples(setting.value) !== null;
const flag = (setting) => typeof setting.value === 'boolean';
const TOP = {
  repos: list,
  files: regex,
  exclude: regex,
  default_stages: texts,
  default_install_hook_types: texts,
};
const REPO = { repo: text, hooks: list };
const HOOK = {
  id: text,
  entry: text,
  language: text,
  args: texts,
  files: regex,
  exclude: regex,
  types: texts,
  types_or: texts,
  exclude_types: texts,
  stages: texts,
  always_run: flag,
};

// A shape of the file that the reader does not read.
class Unread extends Error {}

// The hooks of a pre-commit file before and after an edit, judged as a config: a looser value the
// edit writes, and a check a hook ran that no hook runs after the edit, so that a hook renamed is
// held. A file the reader does not read, before or after the edit, is judged by line, as is a
// hook's command that the reader of commands does not read. A conflict-marked file reads as
// empty.
export function* loosenings(edit) {
  const old = edit.old.some((line) => line.startsWith('<<<<<<< ')) ? [] : edit.old;
  const before = hooksOf(edit.rel, old, true);
  const after = hooksOf(edit.rel, edit.new, true);
  if (before === null || after === null) {
    yield* preCommitLoosenings(edit);
    return;
  }
  yield* runs.loosenings(edit, [before], [after]);
  yield* preCommitLoosenings(edit, { before: before.unread, after: after.unread });
}

// The make each hook of the project's pre-commit files runs, as an entry for the gate's reading
// of a Makefile: its targets, and whether its failure fails the hook. A file the reader does not
// read gives none.
export function hookMakesIn(dir) {
  return FILES.flatMap((name) => {
    const rel = posix.join(dir, name);
    const lines = linesOnDisk(rel);
    const reading = lines && hooksOf(rel, lines, false);
    return (reading?.runs ?? [])
      .filter((run) => run.make)
      .map((run) => ({
        in: run.in,
        targets: run.make,
        switches: [{ fails: run.fails.value, origins: [] }],
      }));
  });
}

// Each command of each hook as a run, with the hook's files and stages among its settings, beside
// one run for the files of every hook. null for a file the reader does not read.
function hooksOf(rel, lines, own) {
  const root = yamlOf(lines, own);
  if (!fits(root, TOP)) return null;
  const repos = items(at(root, 'repos'));
  if (!repos.every((repo) => fits(repo, REPO) && at(repo, 'repo'))) return null;
  const hooks = repos.flatMap((repo) => items(at(repo, 'hooks')).map((hook) => ({ repo, hook })));
  const read = ({ repo, hook }) =>
    fits(hook, HOOK) && at(hook, 'id') && (at(repo, 'repo').value !== 'local' || at(hook, 'entry'));
  if (!hooks.every(read)) return null;
  const top = topRun(rel, root);
  const reading = {
    runs: [top],
    rules: new Map([[top.target, held(top.target)]]),
    unread: new Set(),
  };
  for (const hook of hooks) addHook(reading, { rel, root, ...hook });
  return reading;
}

function fits(setting, shape) {
  return (
    isObject(setting?.value) &&
    Object.entries(shape).every(
      ([key, reads]) => setting.value[key] === undefined || reads(setting.value[key]),
    )
  );
}

// The files every hook takes, which narrow each hook's own.
function topRun(rel, root) {
  return {
    in: rel,
    target: 'every hook',
    path: ['every hook'],
    key: 'every hook',
    settings: new Map([
      ['files', { kind: fileRegex, setting: at(root, 'files') ?? held('') }],
      ['exclude', { kind: excludeRegex, setting: at(root, 'exclude') ?? held('^$') }],
    ]),
    fails: held(true),
    held: held('every hook'),
  };
}

// A hook's commands, each a run of the hook with the hook's files and stages, named by its repo
// and id. A hook of `language: fail` fails on each file it is given and runs no command. A command
// the reader of commands does not read is kept as its text, and its lines are judged by line too.
function addHook(reading, { rel, root, repo, hook }) {
  const id = at(hook, 'id').value;
  const name = `${at(repo, 'repo').value} ${id}`;
  reading.rules.set(name, held(name, hook.lines, hook.own));
  const place = { in: `the hook \`${id}\``, target: name, path: [name], head: hook.lines[0] };
  const language = at(hook, 'language');
  if (language?.value === 'fail') {
    const key = 'language: fail';
    const settings = hookSettings(rel, root, hook);
    reading.runs.push({ ...place, key, settings, held: held(key, language.lines, language.own) });
    return;
  }
  const shell = shellText(at(hook, 'entry') ? entryWords(hook) : remoteWords(repo, hook), hook);
  const heldOf = (value, words) =>
    runs.heldBy(
      value,
      words.flatMap((word) => shell.from.slice(word.start, word.end)),
    );
  const commands = shell.text === null ? null : commandsOf(shell.text, heldOf);
  if (commands === null) {
    for (const origin of shell.from) if (origin.own) reading.unread.add(origin.line);
    const written = runs.heldBy(shell.written, shell.from);
    const settings = hookSettings(rel, root, hook);
    reading.runs.push({ ...place, key: shell.written, settings, held: written });
    return;
  }
  for (const command of commands) {
    const fails = runs.heldBy(command.fails && !command.ignoring, shell.from);
    const settings = new Map([...(command.settings ?? []), ...hookSettings(rel, root, hook)]);
    settings.set('fails', { kind: checkSwitch, setting: fails });
    reading.runs.push({
      ...place,
      key: command.key,
      settings,
      byText: command.kind === 'other',
      make: command.kind === 'make' && command.targets,
      fails,
      held: heldOf(command.key, command.words),
    });
  }
}

function hookSettings(rel, root, hook) {
  return new Map([
    ['hook files', { kind: fileRegex, setting: at(hook, 'files') ?? held('') }],
    ['hook exclude', { kind: excludeRegex, setting: at(hook, 'exclude') ?? held('^$') }],
    ['types', { kind: requiredTypes, setting: at(hook, 'types') ?? held([held('file')]) }],
    ['types_or', { kind: anyTypes, setting: at(hook, 'types_or') ?? held([]) }],
    ['exclude_types', { kind: skippedTypes, setting: at(hook, 'exclude_types') ?? held([]) }],
    ['stages', { kind: stageList, setting: stagesOf(rel, root, hook) }],
    ['always_run', { kind: alwaysRun, setting: at(hook, 'always_run') ?? held(false) }],
  ]);
}

// The stages a hook runs at: those it names, or when it names none the file's default ones, or
// each of them, that are run. pre-commit.base.yaml's hooks run at pre-commit; the project's, at
// each type of hook the file has installed.
function stagesOf(rel, root, hook) {
  const own = at(hook, 'stages');
  const named = own?.value.length > 0 ? own : at(root, 'default_stages');
  const installed = BASE.test(rel) ? undefined : at(root, 'default_install_hook_types');
  const run = installed ? valuesOf(installed) : ['pre-commit'];
  const stages = named ? valuesOf(named).map((stage) => OLD_STAGES[stage] ?? stage) : STAGES;
  const lines = [named, installed].flatMap((setting) => setting?.lines ?? []);
  const found = stages.filter((stage) => run.includes(stage)).map((stage) => held(stage));
  return held(found, lines, root.own && lines.length > 0);
}

// The words of a hook's command as pre-commit splits the entry the file writes, then its args, each
// with the line that writes it.
function entryWords(hook) {
  const entry = at(hook, 'entry');
  const split = splitWords(entry.value);
  if (split === null) return null;
  const origin = { own: entry.own, line: entry.lines[0] };
  return [...split.map((word) => ({ text: word, origin })), ...argWords(hook)];
}

// A hook of another repo that writes no entry runs the one that repo gives it, which the file does
// not hold.
function remoteWords(repo, hook) {
  const origin = { own: hook.own, line: hook.lines[0] };
  return [{ text: `${at(repo, 'repo').value}#${at(hook, 'id').value}`, origin }, ...argWords(hook)];
}

function argWords(hook) {
  return items(at(hook, 'args')).map((arg) => ({
    text: arg.value,
    origin: { own: arg.own, line: arg.lines[0] },
  }));
}

// The text the shell reads for a hook's words, with the origin of each of its characters: the
// script that a shell's `-c` is given, or else the words, each quoted, as one command, since
// pre-commit runs them with no shell. written is the command as the file writes it. text is null
// when pre-commit cannot split the hook's entry, or when a shell runs a script that is not found
// there, such as one that `env` runs.
function shellText(words, hook) {
  if (words === null) {
    const entry = at(hook, 'entry');
    return { text: null, from: [{ own: entry.own, line: entry.lines[0] }], written: entry.value };
  }
  const script = scriptOf(words);
  if (script) {
    const from = Array(script.text.length).fill(script.origin);
    return { text: script.text, from, written: script.text };
  }
  let text = '';
  const from = [];
  for (const word of words) {
    const piece = `${text ? ' ' : ''}${quoted(word.text)}`;
    text += piece;
    from.push(...Array(piece.length).fill(word.origin));
  }
  const shell = words.some((word) => SHELLS.has(posix.basename(word.text)));
  return { text: shell ? null : text, from, written: words.map((word) => word.text).join(' ') };
}

function scriptOf(words) {
  if (!SHELLS.has(posix.basename(words[0]?.text ?? ''))) return null;
  let next = 1;
  let command = false;
  while (/^[-+]/.test(words[next]?.text ?? '')) {
    command ||= /^-[a-z]*c/.test(words[next].text);
    next += /^[-+]o$/.test(words[next].text) ? 2 : 1;
  }
  return command ? (words[next] ?? null) : null;
}

function quoted(word) {
  return /^[\w@%+=:,./-][\w@%+=:,./#-]*$/.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`;
}

// An entry split as Python's shlex.split splits it, which pre-commit does; null for a quote left
// open.
function splitWords(entry) {
  const words = [];
  let word = null;
  let quote = null;
  for (let index = 0; index < entry.length; index += 1) {
    const char = entry[index];
    if (quote === "'") {
      if (char === "'") quote = null;
      else word += char;
    } else if (quote === '"') {
      if (char === '"') quote = null;
      else if (char === '\\' && '"\\'.includes(entry[index + 1] ?? '')) word += entry[(index += 1)];
      else word += char;
    } else if (/\s/.test(char)) {
      if (word !== null) words.push(word);
      word = null;
    } else {
      word ??= '';
      if (char === '\\') word += entry[(index += 1)] ?? '';
      else if (char === "'" || char === '"') quote = char;
      else word += char;
    }
  }
  if (quote) return null;
  if (word !== null) words.push(word);
  return words;
}

// A kind of hook setting, judged by looser on the values before and after the edit. unset is the
// value a new hook's setting is judged against: a new hook's files, types and stages narrow
// nothing, since it ran nowhere before, and its exclude is judged against pre-commit's default.
function hookKind(looser, unset) {
  return function* (edit, name, before, after) {
    const was = before === undefined ? unset : valuesOf(before);
    if (was !== undefined && looser(was, valuesOf(after))) {
      yield changedSetting(edit, addedTo(edit, after), before ? [before] : [], name, after);
    }
  };
}

function valuesOf(setting) {
  return Array.isArray(setting.value) ? setting.value.map((item) => item.value) : setting.value;
}

// pre-commit matches files and exclude with Python's re.search. A regex is judged on the paths
// either regex spells: files loosens on one it matched before and does not after, exclude on one
// it did not skip before and does after.
const fileRegex = hookKind((was, is) =>
  samplesOf(was, is).some((path) => matches(was, path) && !matches(is, path)),
);
const excludeRegex = hookKind(
  (was, is) => samplesOf(was, is).some((path) => !matches(was, path) && matches(is, path)),
  '^$',
);
// types: a file has each of them; types_or: one of them, or any when there are none.
const requiredTypes = hookKind((was, is) => is.some((type) => !was.includes(type)));
const anyTypes = hookKind(
  (was, is) => is.length > 0 && (was.length === 0 || was.some((type) => !is.includes(type))),
);
const skippedTypes = hookKind((was, is) => is.some((type) => !was.includes(type)), []);
const stageList = hookKind((was, is) => was.some((stage) => !is.includes(stage)));
const alwaysRun = hookKind((was, is) => was === true && is !== true);

// The paths the regexes spell, with a file's path for the empty one, which no file has.
function samplesOf(...patterns) {
  return patterns.flatMap(regexSamples).map((path) => path || 'x');
}

function matches(pattern, path) {
  return new RegExp(pattern).test(path);
}

// The YAML a pre-commit file is written in, as far as these files use it: block maps and lists,
// `[a, b]` lists, and plain or quoted values, each held with its lines. null for a file with any
// other shape, such as an anchor, an alias, a tag, a block scalar, a flow map, a value on more
// than one line or a second document.
export function yamlOf(lines, own) {
  try {
    const state = { entries: entriesOf(lines), at: 0, own };
    const first = state.entries[0];
    const root = first ? node(state, first.indent) : held({}, [], own);
    if (state.at < state.entries.length) throw new Unread();
    return root;
  } catch (error) {
    if (error instanceof Unread) return null;
    throw error;
  }
}

// Each line with its text and its indent, without comments and blank lines. The file may start
// its one document with `---`.
function entriesOf(lines) {
  const entries = [];
  let started = false;
  lines.forEach((written, line) => {
    const text = uncommented(written).trimEnd();
    if (text.trim() === '') return;
    if (/^(---|\.\.\.)(\s|$)/.test(text)) {
      if (text !== '---' || started) throw new Unread();
      started = true;
      return;
    }
    started = true;
    const indent = text.length - text.trimStart().length;
    if (text.slice(0, indent).includes('\t')) throw new Unread();
    entries.push({ indent, text: text.trim(), line });
  });
  return entries;
}

// A line without its comment: a `#` that starts the line or follows a space, outside quotes. Such
// a `#` inside quotes is not read, since a value that is not quoted ends there, its quotes and
// all.
function uncommented(line) {
  let quote = null;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    const comment = char === '#' && (index === 0 || /\s/.test(line[index - 1]));
    if (quote && comment) throw new Unread();
    if (quote === "'" && char === "'" && line[index + 1] === "'") index += 1;
    else if (quote === '"' && char === '\\') index += 1;
    else if (quote && char === quote) quote = null;
    else if (comment) return line.slice(0, index);
    else if (!quote && `'"`.includes(char) && (index === 0 || /[\s[,]/.test(line[index - 1]))) {
      quote = char;
    }
  }
  if (quote) throw new Unread();
  return line;
}

function node(state, indent) {
  const entry = state.entries[state.at];
  if (!entry || entry.indent < indent) return held(null, [], state.own);
  return isItem(entry.text) ? sequence(state, entry.indent) : mapping(state, entry.indent);
}

function isItem(text) {
  return text === '-' || text.startsWith('- ');
}

// A list of `- ` items. An item that holds `key: value` starts a map at its column.
function sequence(state, indent) {
  const found = [];
  for (let entry = state.entries[state.at]; entry?.indent === indent && isItem(entry.text);) {
    const content = entry.text.slice(1).trimStart();
    if (content === '') {
      state.at += 1;
      found.push(node(state, indent + 1));
    } else {
      const column = indent + entry.text.length - content.length;
      state.entries[state.at] = { indent: column, text: content, line: entry.line };
      const nested = isItem(content) || KEY.test(content);
      found.push(nested ? node(state, column) : inline(state, content, entry.line, indent));
    }
    entry = state.entries[state.at];
  }
  return held(found, spanned(found), state.own);
}

// A map of `key: value` lines; a key with no value holds the block indented below it, or a list
// at its own indent.
function mapping(state, indent) {
  const found = {};
  for (let entry = state.entries[state.at]; entry?.indent === indent && !isItem(entry.text);) {
    const parts = KEY.exec(entry.text);
    if (!parts) throw new Unread();
    const value =
      parts[2] === undefined ? block(state, indent) : inline(state, parts[2], entry.line, indent);
    found[parts[1].replace(/^(['"])(.*)\1$/, '$2')] = held(
      value.value,
      spanned([value, held(null, [entry.line])]),
      state.own,
    );
    entry = state.entries[state.at];
  }
  return held(found, spanned(Object.values(found)), state.own);
}

function block(state, indent) {
  state.at += 1;
  const next = state.entries[state.at];
  const below = next && (next.indent > indent || (next.indent === indent && isItem(next.text)));
  return below ? node(state, next.indent) : held(null, [], state.own);
}

// A value on the line of its key or its `- `; a line indented below it would go on with it.
function inline(state, written, line, indent) {
  state.at += 1;
  if (state.entries[state.at]?.indent > indent) throw new Unread();
  if (!written.startsWith('[')) return held(scalar(written), [line], state.own);
  if (
    !written.endsWith(']') ||
    /[[\]{}]/.test(written.slice(1, -1).replace(/'[^']*'|"[^"]*"/g, ''))
  ) {
    throw new Unread();
  }
  const values = flowItems(written.slice(1, -1)).map((each) =>
    held(scalar(each), [line], state.own),
  );
  return held(values, [line], state.own);
}

// The items of a `[a, b]` list, split at commas outside quotes.
function flowItems(inside) {
  const found = inside.match(/('[^']*'|"(\\.|[^"\\])*"|[^,])+/g)?.map((each) => each.trim()) ?? [];
  if (found.some((each) => each === '')) throw new Unread();
  return found;
}

// A plain or quoted value, read as pre-commit's YAML reads it.
function scalar(written) {
  if (/^[&*!|>{}%@`[\]]|^\?(\s|$)|^-$/.test(written)) throw new Unread();
  if (written.startsWith("'")) {
    const quoted = /^'((?:[^']|'')*)'$/.exec(written);
    if (!quoted) throw new Unread();
    return quoted[1].replaceAll("''", "'");
  }
  if (written.startsWith('"')) {
    const quoted = /^"((?:[^"\\]|\\["\\/])*)"$/.exec(written);
    if (!quoted) throw new Unread();
    return quoted[1].replace(/\\(["\\/])/g, '$1');
  }
  if (/:(\s|$)/.test(written)) throw new Unread();
  if (TRUE.test(written)) return true;
  if (FALSE.test(written)) return false;
  return /^(null|Null|NULL|~)$/.test(written) ? null : written;
}

function spanned(values) {
  return [...new Set(values.flatMap((each) => each.lines))].sort((one, other) => one - other);
}
