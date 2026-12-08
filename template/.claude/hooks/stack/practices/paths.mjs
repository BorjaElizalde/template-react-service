// From the react-service template: change the template, not this copy.
import { matchesGlob, posix } from 'node:path';

// `**` read as no folder, one and two: enough to tell `src/**` from `src/*` and `src/*/**`.
const FOLDERS = ['', '*', '*/*'];
// A regex that spells more samples than this, a piece longer than this, or groups nested deeper
// than this, is not read.
const MOST_SAMPLES = 256;
const LONGEST_PIECE = 1000;
const MOST_GROUPS = 100;
// What `.` or a class that lists no character is read as: the first of these it lets through.
const ANY = ['x', '0', '_', '-', '/', '.'];
const CLASS_ESCAPES = { d: '0', D: 'x', w: 'x', W: '-', s: ' ', S: 'x' };

// The paths a pattern names: the pattern with each brace choice and each reading of `**`. A `*`
// left in a sample is matched only by a wildcard, so a sample no list covers is a path it lost.
// A pattern none of whose readings it matches, such as one with a character class, is its own
// sample. A pattern is read with no `./`, as the tools read it.
export function samples(written) {
  const pattern = posix.normalize(written);
  const found = braceChoices(pattern)
    .flatMap(readings)
    .filter((path) => matchesGlob(path, pattern));
  return found.length > 0 ? [...new Set(found)] : [pattern];
}

export function covers(patterns, path) {
  return patterns
    .map((each) => posix.normalize(each))
    .some((pattern) => pattern === path || matchesGlob(path, pattern));
}

// The samples of `patterns` that `others` does not cover.
export function uncovered(patterns, others, cover = covers) {
  return patterns.flatMap(samples).filter((path) => !cover(others, path));
}

// The strings a regex, such as pre-commit's files or exclude, spells: each alternative of a
// group, each reading of `?`, `*`, `+` and `{m,n}`, and a character for `.` and each class, so
// that `^(src|tests)/` gives `src/` and `tests/`. null for a regex outside that subset, such as
// one with a flag, a lookaround or a back reference, or one that spells too many.
export function regexSamples(pattern) {
  try {
    new RegExp(pattern);
  } catch {
    return null;
  }
  const state = { pattern, at: 0, groups: 0 };
  const found = alternatives(state);
  return found === null || state.at < pattern.length ? null : [...new Set(found)];
}

function alternatives(state) {
  const found = [];
  for (;;) {
    const branch = sequence(state);
    if (branch === null || found.push(...branch) > MOST_SAMPLES) return null;
    if (state.pattern[state.at] !== '|') return found;
    state.at += 1;
  }
}

function sequence(state) {
  let found = [''];
  while (state.at < state.pattern.length && !'|)'.includes(state.pattern[state.at])) {
    const atom = atomAt(state);
    const counts = atom && countsAt(state);
    if (!counts) return null;
    const longest = Math.max(...atom.map((each) => each.length)) * Math.max(...counts);
    if (longest > LONGEST_PIECE) return null;
    const pieces = counts.flatMap((count) => atom.map((each) => each.repeat(count)));
    found = found.flatMap((start) => pieces.map((piece) => start + piece));
    if (found.length > MOST_SAMPLES) return null;
  }
  return found;
}

function atomAt(state) {
  const { pattern } = state;
  const char = pattern[state.at];
  state.at += 1;
  if (char === '^' || char === '$') return [''];
  if (char === '.') return [ANY[0]];
  if (char === '[') return classAt(state, state.at - 1);
  if (char === '\\') return escapeAt(state);
  if (char !== '(') return '*+?{'.includes(char) ? null : [char];
  if (pattern.startsWith('?:', state.at)) state.at += 2;
  else if (pattern[state.at] === '?' || state.groups === MOST_GROUPS) return null;
  state.groups += 1;
  const inner = alternatives(state);
  state.groups -= 1;
  if (inner === null || pattern[state.at] !== ')') return null;
  state.at += 1;
  return inner;
}

function escapeAt(state) {
  const char = state.pattern[state.at];
  state.at += 1;
  if (char in CLASS_ESCAPES) return [CLASS_ESCAPES[char]];
  return /^[^\sA-Za-z0-9]$/.test(char ?? '') ? [char] : null;
}

// A class read as each character it lists and the first of each range, or, when it lists none it
// lets through, as one it does.
function classAt(state, start) {
  const end = /^\^?\]?(\\.|[^\]\\])*\]/.exec(state.pattern.slice(start + 1));
  if (!end) return null;
  state.at = start + 1 + end[0].length;
  const written = state.pattern.slice(start, state.at);
  const inside = written.slice(1, -1).replace(/^\^/, '');
  const listed = [...inside.matchAll(/\\(.)|(.)(?:-(?:\\.|[^\]]))?/g)].map(([, escaped, plain]) =>
    escaped === undefined ? plain : (CLASS_ESCAPES[escaped] ?? escaped),
  );
  const lets = new RegExp(`^${written}$`);
  const found = listed.filter((char) => lets.test(char));
  const other = ANY.find((char) => lets.test(char));
  if (found.length > 0) return [...new Set(found)];
  return other === undefined ? null : [other];
}

// The counts a quantifier reads its atom as: once with none.
function countsAt(state) {
  const found = /^(?:([?*+])|\{(\d+)(,(\d*))?\})[?+]?/.exec(state.pattern.slice(state.at));
  if (!found) return [1];
  state.at += found[0].length;
  const [, sign, least, range, most] = found;
  if (sign) return { '?': [0, 1], '*': [0, 1, 2], '+': [1, 2] }[sign];
  return [Number(least), range ? Number(most || Number(least) + 1) : Number(least)];
}

function braceChoices(pattern) {
  const brace = /\{([^{}]*)\}/.exec(pattern);
  if (!brace) return [pattern];
  const before = pattern.slice(0, brace.index);
  const after = pattern.slice(brace.index + brace[0].length);
  return brace[1].split(',').flatMap((choice) => braceChoices(before + choice + after));
}

function readings(pattern) {
  const at = pattern.indexOf('**');
  if (at < 0) return [pattern];
  return FOLDERS.flatMap((folders) => {
    const path = pattern.slice(0, at) + folders + pattern.slice(at + 2);
    return readings(path.replace(/\/{2,}/g, '/').replace(/^\/|\/$/g, ''));
  });
}
