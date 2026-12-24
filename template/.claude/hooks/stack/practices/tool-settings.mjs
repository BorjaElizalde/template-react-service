// From the react-service template: change the template, not this copy.
import { posix } from 'node:path';

import { TS_CHECK, TS_LOOSE, addedTo, changedSetting, unreadLoosenings } from './config.mjs';
import { covers, uncovered } from './paths.mjs';
import { CODE_EXTENSIONS } from './source.mjs';
import {
  at,
  branchReadings,
  canonical,
  configAt,
  configOf,
  held,
  isObject,
  items,
  readLines,
  tsconfigOf,
} from './settings.mjs';

const TSCONFIG = /(^|\/)tsconfig[^/]*\.json$/;
const KNIP = /(^|\/)knip(\.config|\.base)?\.[cm]?[jt]s$/;
const PLAYWRIGHT = /(^|\/)playwright\.config\.[cm]?[jt]s$/;
const JSCPD = /(^|\/)\.jscpd\.json$/;
// knip reads the first of these it finds, so one before the edited file holds what knip read.
const KNIP_CONFIGS = [
  'knip.json',
  'knip.jsonc',
  '.knip.json',
  '.knip.jsonc',
  'knip.ts',
  'knip.js',
  'knip.config.ts',
  'knip.config.js',
];
// The options `strict` sets, when they are not set apart.
const STRICT_FAMILY = [
  'alwaysStrict',
  'noImplicitAny',
  'noImplicitThis',
  'strictBindCallApply',
  'strictBuiltinIteratorReturn',
  'strictFunctionTypes',
  'strictNullChecks',
  'strictPropertyInitialization',
  'useUnknownInCatchVariables',
];
const EVERY_FILE = held([held('**/*')]);
// Vitest's own include, `**/*.{test,spec}.?(c|m)[jt]s?(x)`, written with braces only.
const VITEST_INCLUDE = held([held('**/*.{test,spec}.{js,jsx,ts,tsx,cjs,cts,mjs,mts}')]);
const VITEST_LOOSE = ['passWithNoTests', 'allowOnly', 'dangerouslyIgnoreUnhandledErrors'];
const TAG_LOOSE = ['skip', 'todo', 'fails', 'only'];
// The least size of a copy that jscpd reports when its config sets none.
export const JSCPD_LEAST = { minLines: 5, minTokens: 50 };
const EVERY_FORMAT = held([held('*')]);
const LEVELS = new Map([
  ['off', 0],
  ['warn', 1],
  ['error', 2],
]);

// A list of paths the tool skips: a path the edited file writes into it loosens it when the list
// did not cover it before. Taking a path away never does.
export function* skipList(edit, name, before, after, cover = covers) {
  const old = items(before);
  const patterns = old.map((each) => each.value).filter((each) => typeof each === 'string');
  for (const item of items(after)) {
    const kept =
      typeof item.value === 'string'
        ? uncovered([item.value], patterns, cover).length === 0
        : old.some((each) => canonical(each) === canonical(item));
    if (item.own && !kept) yield changedSetting(edit, addedTo(edit, item, after), [], name, after);
  }
}

// A list of names the tool skips, such as dependencies or class methods.
export function* nameList(edit, name, before, after) {
  const old = new Set(items(before).map(canonical));
  for (const item of items(after)) {
    if (item.own && !old.has(canonical(item))) {
      yield changedSetting(edit, addedTo(edit, item, after), [], name, after);
    }
  }
}

// A list of paths the tool reads: it loosens when it stops covering a path it covered before,
// whichever file the list comes from.
export function* readList(edit, name, before, after, cover = covers) {
  const now = items(after);
  const patterns = now.map((each) => each.value).filter((each) => typeof each === 'string');
  const kept = new Set(now.map(canonical));
  const lost = items(before).some((item) =>
    typeof item.value === 'string'
      ? uncovered([item.value], patterns, cover).length > 0
      : !kept.has(canonical(item)),
  );
  if (lost) {
    const added = addedTo(edit, after, ...now);
    yield changedSetting(edit, added, [before, ...items(before)], name, after);
  }
}

// A list of paths the tool reads as code, as coverage does: it loosens when it stops covering
// code it covered before.
function* codeList(edit, name, before, after) {
  yield* readList(edit, name, before, after, coversCode);
}

// A path whose kind is not code holds no code to lose. A path that names no kind, such as
// `src/*`, stands for a file of each kind of code.
function coversCode(patterns, path) {
  const extension = /\.(\w+)$/.exec(posix.basename(path))?.[1];
  if (extension === undefined) {
    return CODE_EXTENSIONS.every((each) => covers(patterns, `${path}.${each}`));
  }
  return !CODE_EXTENSIONS.includes(extension) || covers(patterns, path);
}

// A setting with one value, judged by whether its value after the edit is looser than before.
// A looser value from another file is that file's, judged when it is edited.
function scalar(looser) {
  return function* (edit, name, before, after) {
    if ((after === undefined || after.own) && looser(before?.value, after?.value)) {
      yield changedSetting(edit, addedTo(edit, after), [before], name, after);
    }
  };
}

export const checkSwitch = scalar((was, is) =>
  is === false ? was !== false : was === true && is !== true,
);
export const looseSwitch = scalar((was, is) => is === true && was !== true);
const threshold = scalar((was, is) => typeof was === 'number' && !(is >= was));
export const count = scalar((was, is) => retries(is) > (retries(was) ?? 0));
const level = scalar((was, is) => LEVELS.get(is) < (LEVELS.get(was) ?? 2));
// A test filter, which any new value narrows.
export const filter = scalar(
  (was, is) => is !== undefined && canonical(held(is)) !== canonical(held(was)),
);
// Playwright's forbidOnly, which lets `.only` pass when false or unset. A value the check cannot
// read, such as Playwright's own `!!process.env.CI`, counts as set.
const forbidSwitch = scalar((was, is) =>
  is === false ? was !== false : is === undefined && was !== undefined && was !== false,
);
// jscpd's exitCode, which fails the gate on a copy unless it is 0, as it is when unset.
const exitCode = scalar((was, is) => failsWith(was) && !failsWith(is));
// jscpd's least size of a copy, which lets more copies pass when it is higher.
export const least = (unset) => scalar((was, is) => is > (was ?? unset));
// The most findings a checker lets pass, such as ESLint's --max-warnings: a higher one loosens
// it, and so does none, or one the check cannot read.
export const ceiling = (unset) => scalar((was, is) => limit(is, unset) > limit(was, unset));
// jscpd's --exit-code, which takes the place of the config's exitCode: a code that does not fail
// loosens it. Given with no code, it is 1.
export const exitCodeFlag = scalar(
  (was, is) =>
    is !== undefined && !failsWith(given(is)) && (was === undefined || failsWith(given(was))),
);

function failsWith(code) {
  return typeof code === 'number' && code !== 0;
}

function limit(value, unset) {
  if (value === undefined) return unset;
  return typeof value === 'number' && value >= 0 ? value : Infinity;
}

function given(code) {
  return code === true ? 1 : code;
}

// Vitest's retry: a count, or an object whose count is 0 when it has none.
function retries(value) {
  if (typeof value === 'number') return value;
  if (!isObject(value)) return undefined;
  return typeof value.count?.value === 'number' ? value.count.value : 0;
}

// What a tsconfig, a knip, Vitest or Playwright config, or .jscpd.json can switch off. An edit
// loosens it when it writes a looser value or takes away a check it held, in the file or in its
// base. A file that held no config, such as a new one, held no setting, not the tool's defaults.
// Each branch of the config is judged on its own, and a line the reader did not read by its
// setting's name.
export function* loosenings(edit, fresh, old) {
  const tool = toolFor(edit.rel);
  const reads = [
    () => old && tool.config(edit.rel, old.file),
    () => tool.config(edit.rel, fresh.file) ?? held({}),
  ];
  if (tool.before) reads.push(() => tool.before(edit.rel));
  const [edited, after, outside] = branchReadings(reads);
  const before = outside?.[0] ? outside : edited;
  for (const [index, config] of after.entries()) yield* judged(edit, tool, before[index], config);
  yield* unreadLoosenings(edit, fresh, old, { before: readLines(edited), after: readLines(after) });
}

function* judged(edit, tool, earlier, config) {
  const before = settingsBy(earlier ? tool.settings(earlier) : []);
  const after = settingsBy(tool.settings(config, earlier));
  for (const name of new Set([...before.keys(), ...after.keys()])) {
    const { kind } = after.get(name) ?? before.get(name);
    yield* kind(edit, name, before.get(name)?.setting, after.get(name)?.setting);
  }
}

function toolFor(rel) {
  if (TSCONFIG.test(rel)) return { config: tsconfigOf, settings: tsconfigSettings };
  if (KNIP.test(rel)) return { config: configOf, settings: knipSettings, before: knipBefore };
  if (PLAYWRIGHT.test(rel)) return { config: configOf, settings: playwrightSettings };
  if (JSCPD.test(rel)) return { config: configOf, settings: jscpdSettings };
  return { config: configOf, settings: vitestSettings };
}

function settingsBy(found) {
  return new Map([...found].map(([name, kind, setting]) => [name, { kind, setting }]));
}

function* tsconfigSettings(config) {
  const options = at(config, 'compilerOptions');
  const set = isObject(options?.value) ? options.value : {};
  for (const [name, setting] of Object.entries(set)) {
    if (TS_CHECK.test(name)) yield [name, checkSwitch, setting];
    if (TS_LOOSE.test(name)) yield [name, looseSwitch, setting];
  }
  for (const name of STRICT_FAMILY.filter((each) => set[each] === undefined && set.strict)) {
    yield [name, checkSwitch, set.strict];
  }
  const files = at(config, 'files');
  const include = at(config, 'include') ?? (files ? undefined : EVERY_FILE);
  yield ['include', readList, joined(folders(include), files)];
  yield ['exclude', skipList, folders(at(config, 'exclude'))];
}

// A path with no wildcard and no extension names a folder, which TypeScript reads whole.
function folders(setting) {
  if (setting === undefined) return undefined;
  const paths = items(setting).map((each) =>
    typeof each.value === 'string' && !/[*?]|\.[^/]*$/.test(posix.basename(each.value))
      ? { ...each, value: posix.join(each.value, '**/*') }
      : each,
  );
  return { ...setting, value: paths };
}

function joined(...settings) {
  const found = settings.filter(Boolean);
  const lines = found.flatMap((each) => (each.own ? each.lines : []));
  return held(
    found.flatMap(items),
    lines,
    found.some((each) => each.own),
  );
}

function* knipSettings(config) {
  for (const [name, setting] of Object.entries(isObject(config?.value) ? config.value : {})) {
    if (name === 'ignore' || name === 'ignoreFiles') yield [name, skipList, setting];
    else if (/^ignore[A-Z]/.test(name) || name === 'exclude') yield [name, nameList, setting];
  }
  const rules = at(config, 'rules');
  for (const [name, setting] of Object.entries(isObject(rules?.value) ? rules.value : {})) {
    yield [`rules.${name}`, level, setting];
  }
}

function knipBefore(rel) {
  const place = KNIP_CONFIGS.indexOf(posix.basename(rel));
  const earlier = KNIP_CONFIGS.slice(0, Math.max(place, 0));
  for (const name of earlier) {
    const found = configAt(posix.join(posix.dirname(rel), name));
    if (found) return found;
  }
  return null;
}

// The test settings of vitest.config.*, vite.config.* or vitest.base.*, at the root and in each
// project.
function* vitestSettings(config, earlier) {
  const test = at(config, 'test');
  yield* testSettings('', test);
  const named = projects(at(test, 'projects'), at(earlier, 'test', 'projects'), ['test', 'name']);
  for (const [prefix, project] of named) yield* testSettings(prefix, at(project, 'test'));
}

// Each project of a list, keyed by the project of the earlier list that has its name, else by
// its place.
function* projects(list, earlier, namePath) {
  const names = items(earlier).map((project) => projectName(project, namePath));
  for (const [index, project] of items(list).entries()) {
    const name = projectName(project, namePath);
    const place = name === undefined ? -1 : names.indexOf(name);
    yield [`projects.${place < 0 ? index : place}.`, project];
  }
}

function projectName(project, namePath) {
  const name = at(project, ...namePath)?.value;
  return typeof name === 'string' ? name : undefined;
}

function* testSettings(prefix, test) {
  yield [`${prefix}include`, readList, at(test, 'include') ?? VITEST_INCLUDE];
  yield [`${prefix}exclude`, skipList, at(test, 'exclude')];
  yield [`${prefix}coverage.include`, codeList, at(test, 'coverage', 'include')];
  yield [`${prefix}coverage.exclude`, skipList, at(test, 'coverage', 'exclude')];
  yield [
    `${prefix}coverage.ignoreClassMethods`,
    nameList,
    at(test, 'coverage', 'ignoreClassMethods'),
  ];
  for (const name of VITEST_LOOSE) yield [`${prefix}${name}`, looseSwitch, at(test, name)];
  yield [`${prefix}testNamePattern`, filter, at(test, 'testNamePattern')];
  yield [`${prefix}retry`, count, at(test, 'retry')];
  for (const [path, setting] of leaves(at(test, 'coverage', 'thresholds'), 'coverage.thresholds')) {
    yield [`${prefix}${path}`, threshold, setting];
  }
  for (const tag of items(at(test, 'tags'))) {
    const name = `${prefix}tags.${at(tag, 'name')?.value}`;
    for (const key of TAG_LOOSE) yield [`${name}.${key}`, looseSwitch, at(tag, key)];
    yield [`${name}.retry`, count, at(tag, 'retry')];
  }
}

// playwright.config.*, at the root and in each project. forbidOnly is the root's alone.
function* playwrightSettings(config, earlier) {
  yield ['forbidOnly', forbidSwitch, at(config, 'forbidOnly')];
  yield* runSettings('', config);
  const named = projects(at(config, 'projects'), at(earlier, 'projects'), ['name']);
  for (const [prefix, project] of named) yield* runSettings(prefix, project);
}

function* runSettings(prefix, project) {
  yield [`${prefix}testIgnore`, skipList, at(project, 'testIgnore')];
  yield [`${prefix}grep`, filter, at(project, 'grep')];
  yield [`${prefix}grepInvert`, nameList, at(project, 'grepInvert')];
  yield [`${prefix}retries`, count, at(project, 'retries')];
}

// .jscpd.json. A threshold is not judged: with an exitCode, jscpd fails on any copy.
function* jscpdSettings(config) {
  yield ['ignore', skipList, at(config, 'ignore')];
  yield ['ignorePattern', nameList, at(config, 'ignorePattern')];
  yield ['exitCode', exitCode, at(config, 'exitCode')];
  yield ['format', readList, at(config, 'format') ?? EVERY_FORMAT];
  for (const [name, unset] of Object.entries(JSCPD_LEAST)) {
    yield [name, least(unset), at(config, name)];
  }
}

function* leaves(setting, path) {
  if (!isObject(setting?.value)) {
    if (setting !== undefined) yield [path, setting];
    return;
  }
  for (const [key, each] of Object.entries(setting.value)) yield* leaves(each, `${path}.${key}`);
}
