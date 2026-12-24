// From the react-service template: change the template, not this copy.
import { posix } from 'node:path';

import { TS_CHECK, TS_LOOSE } from './config.mjs';
import { closing } from './makefile.mjs';
import { Unknown, held } from './settings.mjs';
import {
  JSCPD_LEAST,
  ceiling,
  checkSwitch,
  count,
  exitCodeFlag,
  filter,
  least,
  looseSwitch,
  nameList,
  readList,
  skipList,
} from './tool-settings.mjs';

const OPERATORS = ['&&', '||', ';;', ';&', '|&', ';', '|', '&', '(', ')'];
// A line with groups nested deeper than this is not read, so the reader does not run out of stack.
const MOST_GROUPS = 100;
const REDIRECTION = /^(\d*|&)(>>|>\||>&|>|<<<|<<-?|<>|<&|<)/;
// The shell's reserved words, and set, whose options change which failure fails the line.
const UNREAD_WORDS = new Set(
  names(
    'if then else elif fi for while until do done case esac function select time coproc ! [[ set',
  ),
);
// The commands that hold no check: they print, test or move files.
const PLAIN = new Set(
  names('echo printf true : false exit cd test [ sleep touch mkdir rm cp mv ln'),
);
const STATUS = new Map([
  ['true', 0],
  [':', 0],
  ['false', 1],
]);
const ASSIGNMENT = /^[A-Za-z_]\w*=/;
const HELD_FILES = 'scripts/held-files.mjs';
// git's magic that leaves out what a pathspec matches, as in ':!.claude', and the path after it.
const EXCLUSION = /^:(?:[/!^]*[!^]|\([^)]*\bexclude\b[^)]*\))(.*)$/s;
// The options of a make the recipe runs that keep its Makefile and its targets.
const MAKE_OPTIONS =
  /^(-[sikj]+\d*|--(silent|quiet|no-print-directory|keep-going|ignore-errors|jobs(=\d+)?))$/;

function names(listed) {
  return listed.trim().split(/\s+/);
}

const camelCase = (name) => name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
const each = (kind, listed) => names(listed).map((name) => [name, kind]);
const lookup = (entries) => {
  const kinds = new Map(entries);
  return (name) => kinds.get(name);
};

// How each checker reads its flags: their names, as the tool spells them after its short names
// and synonyms; the flags that take a value, and those that may; the kind of each flag the check
// judges, the kind the same setting has in the tool's config; and the kind of the paths or files
// it is given. The flags that take a value are those each tool's --help lists with one.
const VITEST = {
  spelled: camelCase,
  aliases: {
    t: 'testNamePattern',
    c: 'config',
    r: 'root',
    u: 'update',
    'coverage.enabled': 'coverage',
  },
  values: new Set(
    names(`root config testNamePattern dir reporter outputFile mode browser pool execArgv
      vmMemoryLimit maxWorkers environment shard sequence testTimeout hookTimeout bail retry diff
      exclude project slowTestThreshold teardownTimeout maxConcurrency attachmentsDir configLoader
      tagsFilter experimental coverage.provider coverage.include coverage.exclude
      coverage.reportsDirectory coverage.reporter coverage.thresholds.autoUpdate
      coverage.thresholds.lines coverage.thresholds.functions coverage.thresholds.branches
      coverage.thresholds.statements coverage.ignoreClassMethods coverage.processingConcurrency
      coverage.customProviderModule coverage.watermarks.statements coverage.watermarks.lines
      coverage.watermarks.branches coverage.watermarks.functions coverage.changed
      coverage.htmlDir`),
  ),
  optional: new Set(names('update api silent changed inspect inspectBrk mergeReports listTags')),
  kinds: lookup([
    ...each(looseSwitch, 'passWithNoTests allowOnly dangerouslyIgnoreUnhandledErrors'),
    ...each(count, 'retry'),
    ...each(checkSwitch, 'coverage'),
    ...each(skipList, 'exclude coverage.exclude'),
    ...each(
      filter,
      `testNamePattern tagsFilter project changed shard config root dir coverage.include
        coverage.thresholds.lines coverage.thresholds.functions coverage.thresholds.branches
        coverage.thresholds.statements coverage.thresholds.100 coverage.thresholds.perFile
        coverage.thresholds.autoUpdate`,
    ),
  ]),
  paths: filter,
  // A first word that runs every test, as `vitest` alone does; another, such as related or list,
  // is a filter.
  commands: ['run', 'watch', 'dev'],
};

const ESLINT = {
  aliases: { c: 'config', o: 'output-file', f: 'format' },
  values: new Set(
    names(`config ext global parser parser-options plugin rule fix-type ignore-pattern
      stdin-filename max-warnings output-file format report-unused-disable-directives-severity
      report-unused-inline-configs cache-file cache-location cache-strategy suppress-rule
      suppressions-location print-config flag concurrency`),
  ),
  optional: new Set(),
  kinds: lookup([
    // ESLint 10.16 lets any number of warnings pass when --max-warnings is unset.
    ['max-warnings', ceiling(Infinity)],
    ...each(skipList, 'ignore-pattern'),
    ...each(nameList, 'suppress-rule'),
    ...each(checkSwitch, 'config-lookup'),
    ...each(looseSwitch, 'pass-on-no-patterns suppress-all'),
    ...each(filter, 'rule config suppressions-location'),
  ]),
  paths: readList,
};

const PRETTIER = {
  aliases: { c: 'check', l: 'check', 'list-different': 'check', w: 'write', u: 'ignore-unknown' },
  values: new Set(
    names(`arrow-parens embedded-language-formatting end-of-line experimental-operator-position
      html-whitespace-sensitivity object-wrap parser print-width prose-wrap quote-props tab-width
      trailing-comma config config-precedence find-config-path ignore-path plugin cursor-offset
      range-end range-start cache-location cache-strategy file-info log-level stdin-filepath`),
  ),
  optional: new Set(),
  kinds: lookup([
    ...each(checkSwitch, 'check error-on-unmatched-pattern'),
    ...each(filter, 'ignore-path config'),
  ]),
  paths: readList,
};

// A file named on tsc's command line makes it check that file alone.
const TSC = {
  aliases: { p: 'project', t: 'target', m: 'module', b: 'build', w: 'watch', d: 'dry', f: 'force' },
  values: new Set(
    names(`locale project baseUrl customConditions module moduleResolution moduleSuffixes rootDir
      rootDirs typeRoots types maxNodeModuleJsDepth charset importsNotUsedAsValues out
      tsBuildInfoFile declarationDir mapRoot newLine outDir outFile sourceRoot generateCpuProfile
      generateTrace jsx jsxFactory jsxFragmentFactory jsxImportSource lib moduleDetection
      reactNamespace target watchFile watchDirectory fallbackPolling excludeDirectories
      excludeFiles`),
  ),
  optional: new Set(),
  kinds: (name) => {
    if (TS_CHECK.test(name)) return checkSwitch;
    if (TS_LOOSE.test(name)) return looseSwitch;
    return name === 'project' ? filter : undefined;
  },
  paths: filter,
};

const KNIP = {
  aliases: { c: 'config', t: 'tsConfig', p: 'production', W: 'workspace', D: 'directory' },
  values: new Set(
    names(`config tsConfig workspace directory include exclude tags fix-type preprocessor
      preprocessor-options reporter reporter-options output-file max-issues max-show-issues
      cache-location performance-fn trace-dependency trace-export trace-file`),
  ),
  optional: new Set(),
  kinds: lookup([
    ...each(checkSwitch, 'exit-code'),
    ...each(looseSwitch, 'production'),
    // knip 6.53 fails on any issue when --max-issues is unset.
    ['max-issues', ceiling(0)],
    ...each(nameList, 'exclude'),
    ...each(
      filter,
      'include dependencies exports files cycles workspace directory config tsConfig',
    ),
  ]),
  commas: ['include', 'exclude'],
};

const JSCPD = {
  aliases: {
    k: 'min-tokens',
    l: 'min-lines',
    x: 'max-lines',
    m: 'mode',
    f: 'format',
    i: 'ignore',
    r: 'reporters',
    o: 'output',
    c: 'config',
    t: 'threshold',
    z: 'max-size',
    p: 'pattern',
    skipLocal: 'skip-local',
  },
  values: new Set(
    names(`min-tokens min-lines max-lines max-gap-lines min-nodes semantic-scope semantic-provider
      semantic-threshold semantic-same-threshold semantic-model semantic-url kind mode format
      ignore ignore-pattern reporters output report-name config threshold sarif-error-tokens
      baseline baseline-from-ref max-size workers formats-exts formats-names cross-formats pattern
      skip-isolated lsp-analyses summary-top summary-by history-since history-every history-limit
      health-input dead-code-categories min-confidence rust-diagnostics entry`),
  ),
  optional: new Set(names('exit-code semantic-download fail-on-new-clones history')),
  kinds: lookup([
    ['exit-code', exitCodeFlag],
    ['min-lines', least(JSCPD_LEAST.minLines)],
    ['min-tokens', least(JSCPD_LEAST.minTokens)],
    ...each(looseSwitch, 'skip-local'),
    ...each(skipList, 'ignore'),
    ...each(nameList, 'ignore-pattern'),
    ...each(readList, 'format'),
    ...each(filter, 'config mode'),
  ]),
  commas: ['ignore', 'format'],
  unset: { format: held([held('*')]) },
  paths: readList,
};

const CHECKERS = new Map([
  ['vitest', VITEST],
  ['eslint', ESLINT],
  ['prettier', PRETTIER],
  ['tsc', TSC],
  ['knip', KNIP],
  ['jscpd', JSCPD],
]);
const LISTS = new Set([skipList, nameList, readList]);

// The commands a recipe line runs, as the shell runs it, each with whether its failure fails the
// line; null for a line the reader does not read. A command that holds no check is left out.
// heldOf gives a value with the words that write it.
export function commandsOf(text, heldOf) {
  const tree = parsed(text);
  if (tree === null) return null;
  const commands = [...simpleCommands(tree)];
  const read = commands.map((command) => readCommand(command, decides(tree, command), heldOf));
  return read.includes(null) ? null : read.filter(Boolean);
}

// A checker's run, with its settings, also when the template's held-files script starts it; a
// make, with its targets; another command that runs a check, or any other command, as its words,
// the variables set before it among them, since one such as SKIP can change what it checks; null
// for a make it does not read.
function readCommand(node, fails, heldOf) {
  const first = node.words.findIndex((word) => !ASSIGNMENT.test(word.word));
  if (first < 0) return undefined;
  const { pathspecs, end } = heldFilesAt(node.words.slice(first));
  const words = node.words.slice(first + end);
  if (words.length === 0) return undefined;
  const at = programAt(words);
  if (at >= words.length) return undefined;
  const program = nameOf(words[at]);
  const command = {
    words: words.slice(at),
    fails,
    key: node.words.map((word) => word.word).join(' '),
  };
  if (CHECKERS.has(program)) {
    const settings = settingsOf(CHECKERS.get(program), words.slice(at + 1), heldOf, pathspecs);
    return { ...command, kind: 'checker', key: program, settings };
  }
  if (program === 'make') return subMake(command);
  if (runsACheck(words)) return { ...command, kind: 'check' };
  return PLAIN.has(program) ? undefined : { ...command, kind: 'other' };
}

// The program after env and its variables, and after npx or npm exec and their options.
function programAt(words) {
  let at = valueOf(words[0].word) === 'env' ? 1 : 0;
  while (at > 0 && ASSIGNMENT.test(words[at]?.word ?? '')) at += 1;
  const runner = nameOf(words[at]);
  const exec = runner === 'npm' && ['exec', 'x'].includes(valueOf(words[at + 1]?.word ?? ''));
  if (runner !== 'npx' && !exec) return at;
  at += exec ? 2 : 1;
  while (words[at]?.word.startsWith('-')) {
    at += ['-p', '--package'].includes(words[at].word) ? 2 : 1;
  }
  return at;
}

// The template's held-files script, when the words start with it: where the command it runs
// starts, after its `--`, and the pathspecs before it, whose files git lists.
function heldFilesAt(words) {
  const end = words.findIndex((word) => word.word === '--');
  const runs = nameOf(words[0]) === 'node' && valueOf(words[1]?.word ?? '') === HELD_FILES;
  return runs && end > 1
    ? { end: end + 1, pathspecs: words.slice(2, end) }
    : { end: 0, pathspecs: [] };
}

function nameOf(word) {
  const value = word && valueOf(word.word);
  return typeof value === 'string' ? posix.basename(value) : '';
}

// The placement audit, npm audit and pre-commit run each run a check too.
function runsACheck(words) {
  return words.some(
    (word, at) =>
      word.word.includes('placement-audit') ||
      (nameOf(word) === 'npm' && valueOf(words[at + 1]?.word ?? '') === 'audit') ||
      (nameOf(word) === 'pre-commit' && valueOf(words[at + 1]?.word ?? '') === 'run'),
  );
}

function subMake(command) {
  const args = command.words.slice(1).map((word) => valueOf(word.word));
  const options = args.filter((arg) => typeof arg === 'string' && arg.startsWith('-'));
  const targets = args.filter((arg) => !options.includes(arg));
  const read =
    targets.length > 0 &&
    options.every((option) => MAKE_OPTIONS.test(option)) &&
    targets.every((target) => typeof target === 'string' && !target.includes('='));
  if (!read) return null;
  const ignoring = options.some((option) => /^-[a-z]*i|^--ignore-errors$/.test(option));
  return { ...command, kind: 'make', targets, ignoring };
}

// A word as the program gets it, with its quotes and escapes taken away. A word the shell
// expands, such as one with $(…) or a variable in it, is a value the check cannot read.
function valueOf(word) {
  if (/[$`]/.test(word)) return new Unknown(word);
  return word.replace(
    /'([^']*)'|"((?:\\.|[^"\\])*)"|\\(.)/gs,
    (_, single, double, escaped) => single ?? double?.replace(/\\(["\\$`])/g, '$1') ?? escaped,
  );
}

function settingsOf(tool, words, heldOf, pathspecs) {
  const { flags, paths } = flagsOf(tool, words);
  const settings = new Map();
  for (const [name, found] of Map.groupBy(flags, (flag) => flag.name)) {
    const kind = tool.kinds(name);
    if (kind) settings.set(name, { kind, setting: settingOf(tool, name, kind, found, heldOf) });
  }
  for (const [name, setting] of Object.entries(tool.unset ?? {})) {
    if (!settings.has(name)) settings.set(name, { kind: tool.kinds(name), setting });
  }
  const files = tool.commands?.includes(valueOf(paths[0]?.word ?? '')) ? paths.slice(1) : paths;
  const items = files.map((word) => heldOf(pathRead(tool, valueOf(word.word)), [word]));
  const held = heldFilesOf(pathspecs, heldOf);
  items.push(...held.read);
  if (tool.paths && items.length > 0) {
    settings.set('paths', { kind: tool.paths, setting: heldOf(items, [...files, ...pathspecs]) });
  }
  if (held.excluded.length > 0) {
    settings.set('exclusions', { kind: skipList, setting: heldOf(held.excluded, pathspecs) });
  }
  return settings;
}

// The files git lists for the held-files script's pathspecs: `.` reads every file, and an
// exclusion skips its path. Any other pathspec, such as a kind, gives files the check cannot list.
function heldFilesOf(pathspecs, heldOf) {
  const read = [];
  const excluded = [];
  const unread = [];
  for (const word of pathspecs) {
    const value = valueOf(word.word);
    const exclusion = typeof value === 'string' ? EXCLUSION.exec(value) : null;
    if (exclusion) excluded.push(heldOf(exclusion[1], [word]));
    else if (value === '.') read.push(heldOf('**/*', [word]));
    else unread.push(word);
  }
  if (unread.length > 0) {
    const text = unread.map((word) => word.word).join(' ');
    read.push(heldOf(new Unknown(text), unread));
  }
  return { read, excluded };
}

// A list holds each value its flag is given; a filter given twice holds both.
function settingOf(tool, name, kind, found, heldOf) {
  const words = found.flatMap((flag) => flag.words);
  if (LISTS.has(kind)) {
    const items = found.flatMap((flag) =>
      splitAtCommas(tool, name, flag.value).map((value) => heldOf(value, flag.words)),
    );
    return heldOf(items, words);
  }
  if (kind === filter && found.length > 1) {
    return heldOf(
      found.map((flag) => heldOf(flag.value, flag.words)),
      words,
    );
  }
  return heldOf(found.at(-1).value, found.at(-1).words);
}

function splitAtCommas(tool, name, value) {
  return tool.commas?.includes(name) && typeof value === 'string' ? value.split(',') : [value];
}

// A path a checker reads: `.` and a folder stand for all they hold.
function pathRead(tool, value) {
  if (tool.paths !== readList || typeof value !== 'string') return value;
  const path = posix.normalize(value);
  if (path === '.' || path === './') return '**/*';
  return /[*?]|\.[^/]*$/.test(posix.basename(path)) ? path : posix.join(path, '**/*');
}

// Each flag a checker is given, by the name its table knows it by, and the words that are no
// flag: its paths or files. A flag in no table takes no value unless = gives it one; a flag
// that takes none may take true or false. --no-x sets a judged x to false.
function flagsOf(tool, words) {
  const flags = [];
  const paths = [];
  for (let at = 0; at < words.length; at += 1) {
    const { word } = words[at];
    if (word === '--') {
      paths.push(...words.slice(at + 1));
      break;
    }
    if (!/^-[^-\d]|^--./.test(word)) {
      paths.push(words[at]);
      continue;
    }
    const [, written, inline] = /^--?([^=]*)(?:=(.*))?$/s.exec(word);
    const { name, negated } = flagName(tool, written);
    const next = words[at + 1];
    const takes =
      inline === undefined &&
      next !== undefined &&
      (tool.values.has(name) || (tool.optional.has(name) && !next.word.startsWith('-')));
    const switched = inline === undefined && !takes && /^(true|false)$/.test(next?.word ?? '');
    const given = takes || switched ? [words[at], next] : [words[at]];
    const raw = given.length > 1 ? next.word : inline;
    const value = raw === undefined ? true : typed(valueOf(raw));
    flags.push({ name, value: negated ? false : value, words: given });
    at += given.length - 1;
  }
  return { flags, paths };
}

function flagName(tool, written) {
  const negated =
    written.startsWith('no-') && tool.kinds(knownName(tool, written.slice(3))) !== undefined;
  return { name: knownName(tool, negated ? written.slice(3) : written), negated };
}

// The name a tool's table knows a flag by.
function knownName(tool, text) {
  const spelled = tool.spelled ? tool.spelled(text) : text;
  return tool.aliases[text] ?? tool.aliases[spelled] ?? spelled;
}

function typed(value) {
  if (value === 'true' || value === 'false') return value === 'true';
  return typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : value;
}

// Whether a command's failure fails the line, with every other command succeeding: the line fails
// when the command fails and passes when it passes. true, false and exit end as they always do.
function decides(tree, command) {
  return listStatus(tree, new Set([command])).code !== 0 && listStatus(tree, new Set()).code === 0;
}

// The status a list ends with. A command run in the background ends with 0 for the list; exit
// ends the shell, but not a subshell's.
function listStatus(list, failing) {
  let status = { code: 0, exited: false };
  for (const { node, background } of list.items) {
    const ran = andOrStatus(node, failing, status.code);
    if (background) status = { code: 0, exited: false };
    else if (ran.exited) return ran;
    else status = ran;
  }
  return status;
}

function andOrStatus({ first, rest }, failing, last) {
  let status = pipelineStatus(first, failing, last);
  for (const { operator, pipeline } of rest) {
    if (status.exited) return status;
    if ((operator === '&&') === (status.code === 0)) {
      status = pipelineStatus(pipeline, failing, status.code);
    }
  }
  return status;
}

// A pipeline ends with its last command's status, and each of its commands runs in a subshell.
function pipelineStatus({ commands }, failing, last) {
  const status = commandStatus(commands.at(-1), failing, last);
  return commands.length > 1 ? { code: status.code, exited: false } : status;
}

function commandStatus(node, failing, last) {
  if (node.list) {
    const status = listStatus(node.list, failing);
    return node.subshell ? { code: status.code, exited: false } : status;
  }
  const program = programOf(node);
  if (program === 'exit') {
    const code = Number(valueOf(node.words.find((word) => word.word !== 'exit')?.word ?? ''));
    return { code: Number.isInteger(code) && code >= 0 ? code : last, exited: true };
  }
  if (STATUS.has(program)) return { code: STATUS.get(program), exited: false };
  return { code: failing.has(node) ? 1 : 0, exited: false };
}

function programOf(node) {
  const word = node.words.find((each) => !ASSIGNMENT.test(each.word));
  return word ? valueOf(word.word) : '';
}

function* simpleCommands(list) {
  for (const { node } of list.items) {
    for (const pipeline of [node.first, ...node.rest.map((each) => each.pipeline)]) {
      for (const command of pipeline.commands) {
        if (command.list) yield* simpleCommands(command.list);
        else yield command;
      }
    }
  }
}

// A line as the shell reads it: lists of and-or lists of pipelines of commands, each a simple
// command, a subshell or a group. null for a shape the reader does not read, such as an if, a
// for, a function, a here-document or a quote left open.
function parsed(text) {
  const found = tokens(text);
  if (found === null) return null;
  const state = { tokens: found, at: 0, groups: 0 };
  try {
    const list = sequence(state);
    return state.at < found.length ? null : list;
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

function sequence(state, closer) {
  const items = [];
  while (!closes(state.tokens[state.at], closer)) {
    const node = andOr(state);
    const separator = state.tokens[state.at]?.operator;
    items.push({ node, background: separator === '&' });
    if (separator !== ';' && separator !== '&') break;
    state.at += 1;
  }
  return { items };
}

function closes(token, closer) {
  if (token === undefined) return true;
  return closer === ')' ? token.operator === ')' : closer === '}' && token.word === '}';
}

function andOr(state) {
  const first = pipeline(state);
  const rest = [];
  while (['&&', '||'].includes(state.tokens[state.at]?.operator)) {
    const { operator } = state.tokens[state.at];
    state.at += 1;
    rest.push({ operator, pipeline: pipeline(state) });
  }
  return { first, rest };
}

function pipeline(state) {
  const commands = [command(state)];
  while (['|', '|&'].includes(state.tokens[state.at]?.operator)) {
    state.at += 1;
    commands.push(command(state));
  }
  return { commands };
}

function command(state) {
  const token = state.tokens[state.at];
  if (token?.operator === '(' || token?.word === '{') {
    const closer = token.operator ? ')' : '}';
    if (state.groups === MOST_GROUPS) throw new SyntaxError('too many groups in groups');
    state.at += 1;
    state.groups += 1;
    const list = sequence(state, closer);
    state.groups -= 1;
    if (state.tokens[state.at] === undefined) throw new SyntaxError(`no ${closer}`);
    state.at += 1;
    return { list, subshell: closer === ')' };
  }
  const words = [];
  for (; state.tokens[state.at]?.word !== undefined; state.at += 1)
    words.push(state.tokens[state.at]);
  if (
    words.length === 0 ||
    UNREAD_WORDS.has(words[0].word) ||
    state.tokens[state.at]?.operator === '('
  ) {
    throw new SyntaxError('not a simple command');
  }
  return { words };
}

// The words and operators of a line, with where each word starts and ends. A redirection is
// left out with its file; a comment ends the line.
function tokens(text) {
  const found = [];
  for (let at = 0; at < text.length;) {
    const token = tokenAt(text, at);
    if (token === null) return null;
    if (token.comment) break;
    if (token.operator || token.word) found.push(token);
    at = token.end;
  }
  return found;
}

function tokenAt(text, at) {
  const space = /^\s+/.exec(text.slice(at));
  if (space) return { end: at + space[0].length };
  if (text[at] === '#') return { comment: true };
  const redirection = REDIRECTION.exec(text.slice(at));
  if (redirection) return redirectionAt(text, at + redirection[0].length, redirection[2]);
  const operator = OPERATORS.find((each) => text.startsWith(each, at));
  if (operator) return { operator, end: at + operator.length };
  const end = wordEnd(text, at);
  return end < 0 ? null : { word: text.slice(at, end), start: at, end };
}

// A here-document is not read.
function redirectionAt(text, at, operator) {
  if (operator === '<<' || operator === '<<-') return null;
  const duplicated = /^(\d+|-)/.exec(text.slice(at));
  if (operator.endsWith('&') && duplicated) return { end: at + duplicated[0].length };
  const start = at + /^\s*/.exec(text.slice(at))[0].length;
  const end = wordEnd(text, start);
  return end <= start ? null : { end };
}

// The end of the word at `at`: a quote, an escape, $(…) and `…` are part of it. -1 when a quote
// or a bracket is left open.
function wordEnd(text, at) {
  let end = at;
  while (end >= 0 && end < text.length && !/[\s;&|()<>]/.test(text[end])) end = partEnd(text, end);
  return Math.min(end, text.length);
}

function partEnd(text, at) {
  const character = text[at];
  if (character === '\\') return at + 2;
  if (character === "'" || character === '`') return after(text.indexOf(character, at + 1));
  if (character === '"') return quoteEnd(text, at + 1);
  if (character === '$' && (text[at + 1] === '(' || text[at + 1] === '{')) {
    return after(closing(text, at + 1));
  }
  return at + 1;
}

// Within double quotes, a single quote is a character like any other.
function quoteEnd(text, at) {
  let end = at;
  while (end >= 0 && end < text.length && text[end] !== '"') {
    end = text[end] === "'" ? end + 1 : partEnd(text, end);
  }
  return end >= 0 && end < text.length ? end + 1 : -1;
}

function after(at) {
  return at < 0 ? -1 : at + 1;
}
