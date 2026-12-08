// From the react-service template: change the template, not this copy.
import { addedTo, changedSetting, loosening } from './config.mjs';
import { reasonForm, reasonSteps, short, stop } from './practice.mjs';
import { at, held, isObject, items } from './settings.mjs';
import { commentsAbove } from './source.mjs';

const ALLOW = 'gitleaks:allow';
// The lists of an allowlist, each item of which skips the findings it matches.
const ALLOWED = ['commits', 'paths', 'regexes', 'stopwords'];
const DEFAULTS_DROPPED =
  "`[extend]` does not set `useDefault = true`, so gitleaks's own rules do not run";
const DEFAULTS_ON = /^(extend\s*\.\s*)?usedefault\s*=\s*true\b/i;
// What a line of a file the reader does not read is judged by: the header of a table, and what
// names an allowlist, a list of one, or disabledRules.
const HEADER = /^\s*\[\[?\s*([\w.-]+)\s*\]\]?\s*(#.*)?$/;
const ALLOWING = /allowlist|disabledrules|\b(commits|paths|regexes|stopwords)\s*=/i;
// An array nested deeper than this is not read, so the reader does not run out of stack.
const MOST_DEPTH = 100;
const BARE_KEY = /[A-Za-z0-9_-]+/y;
const LITERAL = /'([^'\n]*)'/y;
const MULTI_LINE_LITERAL = /'''\n?([\s\S]*?'{0,2})'''/y;
const BASIC = /"((?:[^"\\\n]|\\.)*)"/y;
const WORD =
  /(true|false|[+-]?(inf|nan|0x[0-9a-fA-F_]+|0o[0-7_]+|0b[01_]+|\d[\d_]*(\.\d[\d_]*)?([eE][+-]?\d[\d_]*)?))(?=[\s,\]#]|$)/y;
const ESCAPES = { b: '\b', t: '\t', n: '\n', f: '\f', r: '\r', '"': '"', '\\': '\\' };

// A shape of the file that the reader does not read.
class Unread extends Error {}

// gitleaks skips each finding whose line holds gitleaks:allow, in a file of any type. A line the
// edit adds with the marker needs its reason after the marker on that line, or on the comment lines
// directly above it in a file whose comments the check reads; comments gives those, read only for a
// marker with no reason on its line.
export function* allowMarkers(edit, comments) {
  const bare = [...edit.addedAt]
    .sort((one, other) => one - other)
    .filter((line) => {
      const marker = edit.new[line].indexOf(ALLOW);
      return marker >= 0 && !reasonForm(edit.new[line].slice(marker + ALLOW.length));
    });
  const above = bare.length > 0 ? comments() : [];
  const unreasoned = bare.filter((line) => !reasonForm(commentsAbove(above, line)));
  if (unreasoned.length === 0) return;
  yield stop(
    'Stopped by the practices hook, skipped-checks rule (in .claude/rules/). This edit adds' +
      ` ${ALLOW} in ${edit.rel} without a reason in the required form, so the secret scan skips` +
      ' its line.\n' +
      reasonSteps('skipping the finding', 'the marker') +
      'Skip only a value that is not a secret: revoke a real secret and take it out of the code.' +
      ' gitleaks reads the marker only on the line of its finding, so the reason goes after it on' +
      ' that line, or on the comment lines directly above it when that line would pass 100' +
      ' columns.\n' +
      unreasoned.map((line) => `- added \`${short(edit.new[line])}\``).join('\n'),
  );
}

// .gitleaks.toml before and after an edit, judged as a config: an item an allowlist gains under
// commits, paths, regexes or stopwords, a rule disabledRules gains, a rule the file no longer
// holds, and gitleaks's own rules dropped when [extend] does not set useDefault = true, as no file
// before a first .gitleaks.toml did. A file the reader does not read, before or after the edit, is
// judged by line.
export function* loosenings(edit) {
  const created = edit.old.every((line) => line.trim() === '');
  const before = tomlOf(edit.old);
  const after = tomlOf(edit.new);
  if (before === null || after === null) {
    yield* byLine(edit, created);
    return;
  }
  if ((created || usesDefault(before)) && !usesDefault(after)) {
    yield loosening(DEFAULTS_DROPPED, addedTo(edit, at(after, 'extend', 'usedefault')));
  }
  yield* gained(edit, disabled(before), disabled(after));
  yield* gained(edit, allowed(before), allowed(after));
  yield* lostRules(edit, before, after);
}

function usesDefault(file) {
  return at(file, 'extend', 'usedefault')?.value === true;
}

// Each item after the edit that its list did not hold before it, named by the line the edit adds
// to it; its reason may also go above the header of the table that holds the list.
function* gained(edit, before, after) {
  const earlier = new Set(before.map((each) => each.key));
  for (const { key, name, item, table } of after) {
    if (earlier.has(key)) continue;
    const added = addedTo(edit, item);
    const what =
      added.length > 0 ? `added \`${short(edit.new[added[0]])}\`` : `gained \`${item.value}\``;
    yield loosening(`${name}: ${what}`, added, table?.own ? table.lines[0] : undefined);
  }
}

function disabled(file) {
  const extend = at(file, 'extend');
  return items(at(extend, 'disabledrules')).map((item) => ({
    key: String(item.value),
    name: '`disabledRules`',
    item,
    table: extend,
  }));
}

// The items of each allowlist, with the rules it serves: every rule, those its targetRules names,
// or the rule that holds it.
function allowed(file) {
  const global = [at(file, 'allowlist'), ...items(at(file, 'allowlists'))].map((table) => ({
    table,
    rules: targetsOf(table),
  }));
  const ofRules = items(at(file, 'rules')).flatMap((rule) =>
    [at(rule, 'allowlist'), ...items(at(rule, 'allowlists'))].map((table) => ({
      table,
      rules: `the rule \`${at(rule, 'id')?.value}\``,
    })),
  );
  return [...global, ...ofRules]
    .filter(({ table }) => isObject(table?.value))
    .flatMap(({ table, rules }) =>
      ALLOWED.flatMap((list) =>
        items(at(table, list)).map((item) => ({
          key: `${rules}\n${list}\n${item.value}`,
          name: `\`${list}\` of the allowlist for ${rules}`,
          item,
          table,
        })),
      ),
    );
}

function targetsOf(table) {
  const targets = items(at(table, 'targetrules'))
    .map((each) => `\`${each.value}\``)
    .sort();
  return targets.length > 0 ? `the rules ${targets.join(', ')}` : 'every rule';
}

// A rule of the file before the edit whose id no rule holds after it.
function* lostRules(edit, before, after) {
  const kept = new Set(items(at(after, 'rules')).map((rule) => at(rule, 'id')?.value));
  for (const rule of items(at(before, 'rules'))) {
    const id = at(rule, 'id');
    if (kept.has(id?.value)) continue;
    const found = changedSetting(edit, [], [id, rule], 'id');
    yield { ...found, text: `the rule \`${id?.value}\` is no longer in the file: ${found.text}` };
  }
}

// A file the reader does not read is judged by line: a line the edit adds that names an allowlist,
// one of its lists or disabledRules, or that is in an allowlist or in [extend], and useDefault =
// true taken away. A reason above the header of the table a line is in counts for the line.
function* byLine(edit, created) {
  let table = { name: '', line: undefined };
  for (const [line, text] of edit.new.entries()) {
    const header = HEADER.exec(text);
    if (header) table = { name: header[1], line };
    const entry = text.trim();
    if (!edit.addedAt.has(line) || /^(#|$)/.test(entry) || DEFAULTS_ON.test(entry)) continue;
    const inside = !header && /allowlist|^extend$/i.test(table.name);
    if (inside || ALLOWING.test(entry)) {
      yield loosening(`added \`${short(text)}\``, [line], table.line);
    }
  }
  const before = created || edit.old.some((line) => DEFAULTS_ON.test(line.trim()));
  if (before && !edit.new.some((line) => DEFAULTS_ON.test(line.trim()))) {
    yield loosening(DEFAULTS_DROPPED, []);
  }
}

// The TOML a gitleaks config is written in, as far as such files use it: tables, arrays of tables,
// dotted keys, and keys set to strings, booleans, numbers or arrays of them, over several lines or
// one; each value held with its lines. Keys read in lower case, as gitleaks reads them. null for a
// file with any other shape, such as an inline table, a date or a multi-line basic string.
function tomlOf(lines) {
  const text = lines.join('\n');
  const state = { text, at: 0, depth: 0, starts: lineStarts(text) };
  try {
    const root = table([]);
    let current = root;
    for (skipBlank(state); state.at < text.length; skipBlank(state)) {
      current = statement(state, root, current);
      endOfLine(state);
    }
    return root;
  } catch (error) {
    if (error instanceof Unread) return null;
    throw error;
  }
}

function table(lines) {
  return held(Object.create(null), lines, true);
}

// A header, which opens the table it names, or a key set to a value in the open table.
function statement(state, root, current) {
  const line = lineAt(state, state.at);
  if (state.text.startsWith('[[', state.at)) {
    state.at += 2;
    const path = keyPath(state);
    expect(state, ']]');
    const parent = within(root, path.slice(0, -1));
    parent.value[path.at(-1)] ??= held([], [], true);
    const list = parent.value[path.at(-1)];
    if (!Array.isArray(list.value)) throw new Unread();
    const found = table([line]);
    list.value.push(found);
    return found;
  }
  if (state.text[state.at] === '[') {
    state.at += 1;
    const path = keyPath(state);
    expect(state, ']');
    const found = within(root, path);
    found.lines = [line];
    return found;
  }
  const path = keyPath(state);
  expect(state, '=');
  const parent = within(current, path.slice(0, -1));
  const key = path.at(-1);
  if (key in parent.value) throw new Unread();
  const value = valueAt(state);
  parent.value[key] = held(value.value, [...new Set([line, ...value.lines])], true);
  return current;
}

// The table a dotted key or a header names from the table it starts in: through each key's table,
// or the last table of its array of tables; a key not set yet starts a table.
function within(start, path) {
  let found = start;
  for (const key of path) {
    found.value[key] ??= table([]);
    const next = found.value[key];
    found = Array.isArray(next.value) ? next.value.at(-1) : next;
    if (!isObject(found?.value)) throw new Unread();
  }
  return found;
}

// A key, dotted or not, each part bare or quoted.
function keyPath(state) {
  const path = [];
  for (;;) {
    skipSpaces(state);
    path.push(keyPart(state).toLowerCase());
    skipSpaces(state);
    if (state.text[state.at] !== '.') return path;
    state.at += 1;
  }
}

function keyPart(state) {
  const bare = matchAt(state, BARE_KEY);
  if (bare) return bare[0];
  const literal = matchAt(state, LITERAL);
  if (literal) return literal[1];
  const basic = matchAt(state, BASIC);
  if (basic) return unescaped(basic[1]);
  throw new Unread();
}

function valueAt(state) {
  skipSpaces(state);
  const first = lineAt(state, state.at);
  const value = valueOf(state);
  const last = lineAt(state, state.at - 1);
  const lines = Array.from({ length: last - first + 1 }, (_, index) => first + index);
  return held(value, lines, true);
}

function valueOf(state) {
  if (state.text.startsWith('"""', state.at)) throw new Unread();
  if (state.text[state.at] === '[') return array(state);
  const multiLine = matchAt(state, MULTI_LINE_LITERAL);
  if (multiLine) return multiLine[1];
  const literal = matchAt(state, LITERAL);
  if (literal) return literal[1];
  const basic = matchAt(state, BASIC);
  if (basic) return unescaped(basic[1]);
  const word = matchAt(state, WORD);
  if (!word) throw new Unread();
  return { true: true, false: false }[word[0]] ?? word[0];
}

// An array over one line or several, with a comma after its last item or none.
function array(state) {
  if (state.depth === MOST_DEPTH) throw new Unread();
  state.depth += 1;
  state.at += 1;
  const found = [];
  for (skipBlank(state); state.text[state.at] !== ']'; skipBlank(state)) {
    found.push(valueAt(state));
    skipBlank(state);
    if (state.text[state.at] === ',') state.at += 1;
    else if (state.text[state.at] !== ']') throw new Unread();
  }
  state.at += 1;
  state.depth -= 1;
  return found;
}

function unescaped(body) {
  return body.replace(/\\(?:u([0-9a-fA-F]{4})|U([0-9a-fA-F]{8})|(.))/g, (_, four, eight, char) => {
    const code = parseInt(four ?? eight, 16);
    if (char !== undefined && char in ESCAPES) return ESCAPES[char];
    if (char !== undefined || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
      throw new Unread();
    }
    return String.fromCodePoint(code);
  });
}

function matchAt(state, pattern) {
  pattern.lastIndex = state.at;
  const found = pattern.exec(state.text);
  if (found) state.at = pattern.lastIndex;
  return found;
}

function expect(state, text) {
  skipSpaces(state);
  if (!state.text.startsWith(text, state.at)) throw new Unread();
  state.at += text.length;
}

function skipSpaces(state) {
  while (' \t\r'.includes(state.text[state.at] ?? '\n')) state.at += 1;
}

// Spaces, line breaks and comments.
function skipBlank(state) {
  for (;;) {
    skipSpaces(state);
    if (state.text[state.at] === '#') state.at = lineEnd(state);
    else if (state.text[state.at] === '\n') state.at += 1;
    else return;
  }
}

// The end of a statement: a comment, or nothing, before the line break.
function endOfLine(state) {
  skipSpaces(state);
  if (state.text[state.at] === '#') state.at = lineEnd(state);
  if (state.at < state.text.length && state.text[state.at] !== '\n') throw new Unread();
}

function lineEnd(state) {
  const end = state.text.indexOf('\n', state.at);
  return end < 0 ? state.text.length : end;
}

function lineStarts(text) {
  const starts = [0];
  for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) starts.push(at + 1);
  return starts;
}

// The line of a place in the text, found by halves among the lines' starts.
function lineAt(state, place) {
  let low = 0;
  let high = state.starts.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (state.starts[middle] <= place) low = middle;
    else high = middle - 1;
  }
  return low;
}
