// From the react-service template: change the template, not this copy.
import { matchesGlob, posix } from 'node:path';

// `**` read as no folder, one and two: enough to tell `src/**` from `src/*` and `src/*/**`.
const FOLDERS = ['', '*', '*/*'];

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
