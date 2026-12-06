// From the react-service template: change the template, not this copy.
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chosen } from './settings.mjs';
import { CHECKOUT } from './source.mjs';

const MAKEFILE = /(^|\/)Makefile$/;
const INCLUDE = /^(-?include|sinclude)\s+/;
const DEFINE = /^((override|export|private)\s+)*define\b\s*([^\s:+?!=]*)/;
const ENDEF = /^endef\b/;
const IF = /^(ifeq|ifneq|ifdef|ifndef)\b/;
const ELSE = /^else\b/;
const ENDIF = /^endif\b/;
const ASSIGNMENT = /^((?:(?:override|export|private)\s+)*)([^\s:#=]+)\s*(:{1,3}=|[?+!]?=)\s*/;
const EXPORT = /^(export|unexport)(\s+[^=]*)?$/;
const AUTOMATIC = /^[@<^*?+|%][DF]?$/;
const VARIABLE = /^[^\s$:,(){}]+$/;
// The variable that $(call …) or a substitution reference such as $(FILES:%=':!%') names.
const CALLED = /^(call\s+)([^\s$:,(){}]+)/;
const SUBSTITUTED = /^()([^\s$:,(){}]+)(?=:)/;
// How make runs a recipe, which the reader does not follow: these lines are judged by line.
const SHELL_SETTINGS = /^(SHELL|\.SHELLFLAGS|MAKEFLAGS)$/;
const ONE_SHELL = '.ONESHELL';
const IGNORE = '.IGNORE';

// A Makefile as GNU make reads it: its variables, and each target's prerequisites and rules,
// each rule with its recipe lines as written. Each character keeps where it comes from: its line
// in the edited file, or the line of the edited file that includes the file it comes from. A
// .mk file is read through the Makefile that includes it, as the project runs it. unread holds
// the lines of the edited file the reader cannot place, and unreadRules the rules it does not
// follow, from any file, with the targets they make.
export function makeOf(rel, lines) {
  if (MAKEFILE.test(rel)) return read(rel, rel, lines);
  for (const root of rootsOf(rel)) {
    const make = read(root, rel, lines);
    if (make.readsEdited) return make;
  }
  return read(rel, rel, lines);
}

function* rootsOf(rel) {
  for (let dir = posix.dirname(rel); ; dir = posix.dirname(dir)) {
    yield posix.join(dir, 'Makefile');
    if (dir === '.') return;
  }
}

function read(root, rel, lines) {
  const make = {
    dir: posix.dirname(root),
    rel,
    lines,
    variables: new Map(),
    targets: new Map(),
    ignored: [],
    unread: new Set(),
    unreadRules: [],
    readsEdited: false,
    reading: [],
    rule: null,
  };
  readFile(make, root, { own: false });
  return make;
}

function readFile(make, file, via) {
  const edited = file === make.rel;
  const lines = edited ? make.lines : onDisk(file);
  if (lines === null || make.reading.includes(file)) return;
  make.readsEdited ||= edited;
  const origins = lines.map((_, at) => (edited ? { own: true, line: at } : via));
  make.reading.push(file);
  make.rule = null;
  walk(make, blocks(logicalLines(lines, origins)));
  make.rule = null;
  make.reading.pop();
}

function onDisk(rel) {
  try {
    return readFileSync(fileURLToPath(new URL(rel, CHECKOUT)), 'utf8').split('\n');
  } catch {
    return null;
  }
}

// A line that ends in a backslash goes on in the next.
function logicalLines(lines, origins) {
  const found = [];
  let parts = [];
  lines.forEach((text, at) => {
    parts.push({ text, origin: origins[at] });
    if (!/(^|[^\\])(\\\\)*\\$/.test(text)) {
      found.push(parts);
      parts = [];
    }
  });
  if (parts.length > 0) found.push(parts);
  return found;
}

// The lines in the order make reads them, with each condition as its branches. A define block
// is not read, and the variable it sets holds a value the check cannot read; nor is an else or an
// endif with no condition open.
function blocks(logicals) {
  const top = { branches: [[]] };
  const open = [top];
  let defined = null;
  const items = () => open.at(-1).branches.at(-1);
  for (const parts of logicals) {
    const directive = parts[0].text.startsWith('\t') ? '' : parts[0].text.trim();
    if (defined) {
      defined.parts.push(...parts);
      defined.depth += Number(DEFINE.test(directive)) - Number(ENDEF.test(directive));
      if (defined.depth === 0) {
        items().push({ unread: defined.parts, defines: defined.name });
        defined = null;
      }
    } else if (DEFINE.test(directive)) {
      defined = { parts: [...parts], depth: 1, name: DEFINE.exec(directive)[3] };
    } else if (IF.test(directive)) {
      const condition = { branches: [[]] };
      items().push(condition);
      open.push(condition);
    } else if (ELSE.test(directive) && open.length > 1) {
      open.at(-1).branches.push([]);
      open.at(-1).complete = !/^else\s+if/.test(directive);
    } else if (ENDIF.test(directive) && open.length > 1) {
      close(open.pop());
    } else if (ELSE.test(directive) || ENDIF.test(directive)) {
      items().push({ unread: parts });
    } else {
      items().push({ parts });
    }
  }
  if (defined) items().push({ unread: defined.parts, defines: defined.name });
  while (open.length > 1) close(open.pop());
  return top.branches[0];
}

// A condition with no else has an empty one.
function close(condition) {
  if (!condition.complete) condition.branches.push([]);
}

function walk(make, items) {
  for (const item of items) {
    if (item.branches) walk(make, chosen(item.branches));
    else if (item.unread) unread(make, item.unread);
    else readLine(make, item.parts);
    if (item.defines) make.variables.set(item.defines, { unknown: true });
  }
}

function unread(make, parts) {
  for (const { origin } of parts) if (origin.own) make.unread.add(origin.line);
}

// A line that starts with a tab after a rule is a line of its recipe. A comment or a blank line
// keeps the rule open; any other line closes it.
function readLine(make, parts) {
  if (parts[0].text.startsWith('\t') && make.rule) {
    if (make.rule.unread) unread(make, parts);
    else make.rule.recipe.push({ text: recipeText(parts), parts });
    return;
  }
  const full = trimmedStart(makeText(parts));
  const hash = outside(full.text, '#');
  const line = hash < 0 ? full : cut(full, 0, hash);
  if (line.text.trim() === '') return;
  make.rule = null;
  const include = INCLUDE.exec(line.text);
  if (include) includeFiles(make, cut(line, include[0].length), parts);
  else if (ASSIGNMENT.test(line.text)) assign(make, line, parts);
  else if (outside(line.text, ':') >= 0) rule(make, full, parts);
  else if (!EXPORT.test(line.text)) unread(make, parts);
}

function includeFiles(make, written, parts) {
  const names = words(expand(make, written));
  if (names.some((name) => /[*?[$]/.test(name.text) || name.text.startsWith('/'))) {
    unread(make, parts);
    return;
  }
  const via = { own: false, line: parts[0].origin.line };
  for (const name of names) readFile(make, posix.join(make.dir, name.text), via);
}

// A variable set with := is expanded where it is set, one set with = where it is used. != runs
// the shell, so its value is one the check cannot read.
function assign(make, line, parts) {
  const [whole, prefix, written, operator] = ASSIGNMENT.exec(line.text);
  const name = expand(make, cut(line, prefix.length, prefix.length + written.length)).text;
  const value = cut(line, whole.length);
  if (SHELL_SETTINGS.test(name)) unread(make, parts);
  const old = make.variables.get(name);
  if ((operator === '?=' && old) || (operator === '+=' && old?.unknown)) return;
  if (operator === '!=') {
    const origin = parts[0].origin;
    make.variables.set(name, {
      simple: true,
      value: joined([spanOf('$(shell ', origin), value, spanOf(')', origin)]),
    });
  } else if (operator === '+=' && old) {
    const more = old.simple ? expand(make, value) : value;
    make.variables.set(name, {
      simple: old.simple,
      value: joined([old.value, spanOf(' ', parts[0].origin), more]),
    });
  } else {
    const simple = operator.startsWith(':');
    make.variables.set(name, { simple, value: simple ? expand(make, value) : value });
  }
}

// Targets and prerequisites are expanded where make reads them. A rule this reader does not
// follow, such as a pattern rule, a static pattern rule, a double-colon rule or a target's own
// variable, is judged by line, with its recipe, and kept with the targets it makes.
function rule(make, full, parts) {
  const semicolon = outside(full.text, ';');
  const hash = outside(full.text, '#');
  const inline = semicolon >= 0 && (hash < 0 || semicolon < hash);
  const ends = [inline ? semicolon : hash, full.text.length].find((at) => at >= 0);
  const head = cut(full, 0, ends);
  const colon = outside(head.text, ':');
  const targets = words(expand(make, cut(head, 0, colon))).map((target) => target.text);
  const rest = cut(head, colon + 1);
  const followed =
    !rest.text.startsWith(':') &&
    outside(rest.text, ':=') < 0 &&
    !targets.some((target) => target.includes('%') || target === ONE_SHELL);
  make.rule = { recipe: [], lines: ownLines(parts), unread: !followed };
  if (!followed) {
    unread(make, parts);
    const origins = parts.map(({ origin }) => origin);
    make.unreadRules.push({ targets, text: head.text.trim(), origins });
    return;
  }
  const prerequisites = words(expand(make, rest))
    .map((each) => each.text)
    .filter((each) => each !== '|');
  for (const name of targets) {
    if (name === IGNORE) make.ignored.push({ names: prerequisites, origin: parts[0].origin });
    const target = make.targets.get(name) ?? { prerequisites: [], rules: [] };
    target.prerequisites.push(...prerequisites);
    target.rules.push(make.rule);
    make.targets.set(name, target);
  }
  if (inline) make.rule.recipe.push({ text: cut(full, semicolon + 1), parts });
}

// The rules this reader does not follow that make a target: by its name, or by a pattern whose %
// stands for at least one character of it.
export function unreadRulesOf(make, name) {
  return make.unreadRules.filter(({ targets }) =>
    targets.some((target) => {
      const [start, end] = target.split(/%(.*)/s);
      if (end === undefined) return target === name;
      return (
        name.length > start.length + end.length && name.startsWith(start) && name.endsWith(end)
      );
    }),
  );
}

function ownLines(parts) {
  return parts.filter(({ origin }) => origin.own).map(({ origin }) => origin.line);
}

// make joins a line that goes on with one space.
function makeText(parts) {
  return joined(
    parts.map(({ text, origin }, index) => {
      const ends = index < parts.length - 1 ? text.replace(/\s*\\$/, '') : text;
      return spanOf(index > 0 ? ` ${ends.trimStart()}` : ends, origin);
    }),
  );
}

// A recipe line goes to the shell without its tab, and the shell joins a line that goes on with
// nothing.
function recipeText(parts) {
  return joined(
    parts.map(({ text, origin }, index) => {
      const ends = index < parts.length - 1 ? text.slice(0, -1) : text;
      return spanOf(ends.replace(/^\t/, ''), origin);
    }),
  );
}

// A text with each variable reference replaced by its value, as make expands it. A function
// call, such as $(shell …) or $(wildcard …), is not run: it stays one word the check cannot read,
// written with each variable it names expanded, so that the word changes when one of them does.
export function expand(make, written, expanding = new Set()) {
  const pieces = [];
  let from = 0;
  for (let at = written.text.indexOf('$'); at >= 0; at = written.text.indexOf('$', from)) {
    pieces.push(cut(written, from, at));
    const next = written.text[at + 1];
    const end = next === '(' || next === '{' ? closing(written.text, at + 1) : at + 1;
    if (next === undefined || end < 0) {
      from = at;
      break;
    }
    pieces.push(
      next === '$'
        ? cut(written, at, at + 1)
        : reference(make, cut(written, at, end + 1), expanding),
    );
    from = end + 1;
  }
  pieces.push(cut(written, from));
  return joined(pieces);
}

function reference(make, written, expanding) {
  const name = written.text.length === 2 ? written.text[1] : written.text.slice(2, -1);
  if (name === 'MAKE') return spanOf('make', written.from[0]);
  if (AUTOMATIC.test(name)) return written;
  if (VARIABLE.test(name)) return variableValue(make, name, written, expanding);
  return unrun(make, written, expanding);
}

function variableValue(make, name, written, expanding) {
  const variable = make.variables.get(name);
  if (variable?.unknown || expanding.has(name)) return written;
  if (!variable) return spanOf('', written.from[0]);
  if (variable.simple) return variable.value;
  return expand(make, variable.value, new Set([...expanding, name]));
}

// A function call or a substitution reference, with the variable that call or the reference
// names written as its value, and each variable in its arguments expanded.
function unrun(make, written, expanding) {
  const inside = cut(written, 2, written.text.length - 1);
  const found = CALLED.exec(inside.text) ?? SUBSTITUTED.exec(inside.text);
  const [before, name] = found ? [found[1], found[2]] : ['', ''];
  const after = before.length + name.length;
  const named = cut(inside, before.length, after);
  return joined([
    cut(written, 0, 2 + before.length),
    name ? variableValue(make, name, named, expanding) : named,
    expand(make, cut(inside, after), expanding),
    cut(written, written.text.length - 1),
  ]);
}

// The bracket that closes the one at open, or -1.
export function closing(text, open) {
  const [opener, closer] = text[open] === '(' ? ['(', ')'] : ['{', '}'];
  let depth = 0;
  for (let at = open; at < text.length; at += 1) {
    if (text[at] === opener) depth += 1;
    if (text[at] === closer) depth -= 1;
    if (depth === 0) return at;
  }
  return -1;
}

// The first of these characters outside a variable reference or a function call, or -1.
function outside(text, characters) {
  for (let at = 0; at < text.length; at += 1) {
    if (text[at] === '$' && '({'.includes(text[at + 1])) {
      at = closing(text, at + 1);
      if (at < 0) return -1;
    } else if (text[at] === '$' || text[at] === '\\') {
      at += 1;
    } else if (characters.includes(text[at])) {
      return at;
    }
  }
  return -1;
}

function words(written) {
  return [...written.text.matchAll(/\S+/g)].map((match) =>
    cut(written, match.index, match.index + match[0].length),
  );
}

// A text with where each of its characters comes from.
function spanOf(text, origin) {
  return { text, from: Array(text.length).fill(origin) };
}

function cut(written, start, end = written.text.length) {
  return { text: written.text.slice(start, end), from: written.from.slice(start, end) };
}

function trimmedStart(written) {
  return cut(written, written.text.length - written.text.trimStart().length);
}

function joined(spans) {
  return {
    text: spans.map((each) => each.text).join(''),
    from: spans.flatMap((each) => each.from),
  };
}
