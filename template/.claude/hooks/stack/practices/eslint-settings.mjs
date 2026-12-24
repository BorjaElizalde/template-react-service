// From the react-service template: change the template, not this copy.
import { addedTo, changedSetting, loosening, unreadLoosenings } from './config.mjs';
import { covers, samples } from './paths.mjs';
import {
  Unknown,
  at,
  branchReadings,
  canonical,
  configOf,
  held,
  isObject,
  items,
  readLines,
} from './settings.mjs';
import { skipList } from './tool-settings.mjs';

const LEVELS = new Map([
  ['off', 0],
  ['warn', 1],
  ['error', 2],
  [0, 0],
  [1, 1],
  [2, 2],
]);
// The files ESLint reads when no entry names others.
const DEFAULT_FILES = '**/*.{js,mjs,cjs}';
// The rules whose options are a list a project adds to, by the name eslint.base.js exports it.
const RESTRICTED = new Map([
  ['no-restricted-syntax', 'restrictedSyntax'],
  ['no-restricted-properties', 'restrictedProperties'],
  ['no-restricted-imports', 'restrictedImports'],
]);

// An ESLint config, judged on each path its entries name, before and after the edit: an entry
// the edit writes that lowers a rule there, a rule at error there that nothing holds after it,
// a path its global ignores gain, and a preset it no longer holds. Each branch of the config is
// judged on its own, and a line the reader did not read by its setting's name.
export function* loosenings(edit, fresh, old) {
  const [before, after] = branchReadings([
    () => entriesOf(edit.rel, old),
    () => entriesOf(edit.rel, fresh),
  ]);
  for (const [index, config] of after.entries()) {
    yield* judged(edit, items(before[index]), items(config));
  }
  yield* unreadLoosenings(edit, fresh, old, { before: readLines(before), after: readLines(after) });
}

function entriesOf(rel, parsed) {
  return parsed && configOf(rel, parsed.file, { entries: true });
}

function* judged(edit, before, after) {
  yield* skipList(edit, 'ignores', globalIgnores(before), globalIgnores(after), ignored);
  const kept = new Set(after.filter(isPreset).map(canonical));
  for (const entry of before.filter((each) => isPreset(each) && !kept.has(canonical(each)))) {
    yield changedSetting(edit, [], [entry], entry.value.name);
  }
  for (const path of pathsOf([...before, ...after])) {
    const was = rulesAt(before, path);
    const is = rulesAt(after, path);
    // A path ESLint skips had no rule before, and a path the edit makes it skip is judged above.
    if (was === null || is === null) continue;
    for (const rule of new Set([...was.keys(), ...is.keys()])) {
      yield* ruleAt(edit, rule, was.get(rule), is.get(rule));
    }
  }
}

// A preset such as js.configs.recommended: the check cannot read which rules it turns on.
function isPreset(entry) {
  return entry.value instanceof Unknown;
}

function isGlobalIgnores(entry) {
  const keys = isObject(entry.value) ? Object.keys(entry.value) : [];
  return keys.includes('ignores') && keys.every((key) => key === 'ignores' || key === 'name');
}

function globalIgnores(entries) {
  return held(entries.filter(isGlobalIgnores).flatMap((entry) => items(at(entry, 'ignores'))));
}

// A global ignore skips a folder it matches with all the folder holds.
function ignored(patterns, path) {
  const parts = path.split('/');
  return parts.some((_, index) => covers(patterns, parts.slice(0, index + 1).join('/')));
}

// The paths an entry names under `files` or `ignores`; null when it names none. An entry whose
// files the check cannot read applies to every path, so that what it switches off is judged.
function patternsOf(entry, key) {
  const setting = at(entry, key);
  if (setting === undefined) return null;
  const patterns = items(setting).map((each) => each.value);
  if (key === 'files' && patterns.some((each) => typeof each !== 'string')) return null;
  return patterns.filter((each) => typeof each === 'string' && !each.startsWith('!'));
}

function pathsOf(entries) {
  const patterns = entries.flatMap((entry) => [
    ...(patternsOf(entry, 'files') ?? []),
    ...(patternsOf(entry, 'ignores') ?? []),
  ]);
  return new Set([DEFAULT_FILES, ...patterns].flatMap(samples));
}

// Each rule's level and options on a path, as ESLint works them out: the last entry that applies
// and sets the rule decides its level, and a level written alone keeps the options set earlier.
// null when a global ignore skips the path.
function rulesAt(entries, path) {
  const skipped = entries.filter(isGlobalIgnores).flatMap((entry) => patternsOf(entry, 'ignores'));
  if (ignored(skipped, path)) return null;
  const rules = new Map();
  for (const entry of entries.filter((each) => applies(each, path))) {
    const set = at(entry, 'rules');
    for (const [rule, setting] of Object.entries(isObject(set?.value) ? set.value : {})) {
      const level = levelOf(setting);
      if (level === undefined) continue;
      const written = Array.isArray(setting.value) ? setting.value.slice(1) : [];
      const options = written.length > 0 ? written : (rules.get(rule)?.options ?? []);
      rules.set(rule, {
        level,
        options,
        setting,
        entry,
        paths: [at(entry, 'files'), at(entry, 'ignores')],
      });
    }
  }
  return rules;
}

function applies(entry, path) {
  if (!isObject(entry.value) || isGlobalIgnores(entry)) return false;
  const files = patternsOf(entry, 'files');
  const ignores = patternsOf(entry, 'ignores');
  return (files === null || covers(files, path)) && !(ignores && covers(ignores, path));
}

function levelOf(setting) {
  const value = Array.isArray(setting.value) ? setting.value[0]?.value : setting.value;
  return LEVELS.get(value);
}

function* ruleAt(edit, rule, then, now) {
  const added = now?.setting.own ? addedTo(edit, now.setting, ...now.paths) : [];
  if (now && now.level < (then?.level ?? 2) && added.length > 0) {
    yield changedSetting(edit, added, [], rule, now.entry);
    return;
  }
  if (then?.level !== 2) return;
  const before = [then.setting, ...then.paths];
  if (now?.level === 2) {
    if (!RESTRICTED.has(rule) || !dropsItems(then.options, now.options)) return;
    const found = changedSetting(edit, added, before, rule, now.entry);
    const hint = `start its list from \`${RESTRICTED.get(rule)}\`, which eslint.base.js exports`;
    const text = `${found.text}: it drops items of the list; ${hint}`;
    yield loosening(text, found.addedLines, found.head);
    return;
  }
  // A looser level from another file, such as the base's for its logger, is that file's.
  if (now && !now.setting.own) return;
  yield changedSetting(edit, added, before, rule, now?.entry);
}

function dropsItems(then, now) {
  const kept = new Set(restrictedItems(now).map(canonical));
  return restrictedItems(then).some((item) => !kept.has(canonical(item)));
}

// no-restricted-imports takes its items in the paths and patterns of an object.
function restrictedItems(options) {
  return options.flatMap((option) =>
    isObject(option.value) && (option.value.paths || option.value.patterns)
      ? [...items(at(option, 'paths')), ...items(at(option, 'patterns'))]
      : [option],
  );
}
