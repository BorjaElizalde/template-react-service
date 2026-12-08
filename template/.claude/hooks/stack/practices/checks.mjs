// From the react-service template: change the template, not this copy.
import * as comments from './comments.mjs';
import * as config from './config.mjs';
import * as eslintSettings from './eslint-settings.mjs';
import * as gate from './gate.mjs';
import * as gitleaks from './gitleaks.mjs';
import * as preCommit from './pre-commit.mjs';
import * as skippedChecks from './skipped-checks.mjs';
import { at, configOf, items } from './settings.mjs';
import { hashComments, parse, read } from './source.mjs';
import * as testing from './testing.mjs';
import * as toolSettings from './tool-settings.mjs';

const SCRIPT = /\.([cm]?[jt]s|[jt]sx)$/;
// The configs written as scripts that can switch a check off, the template's bases among them.
const SCRIPT_CONFIG =
  /(^|\/)((eslint|knip|playwright|vite|vitest)\.config|knip|(eslint|knip|vitest)\.base)\.[cm]?[jt]s$/;
const ESLINT_CONFIG = /(^|\/)eslint\.(config|base)\.[cm]?[jt]s$/;
const TSCONFIG = /(^|\/)tsconfig[^/]*\.json$/;
const JSCPD = /(^|\/)\.jscpd\.json$/;
// pre-commit.base.yaml holds the template's hooks, which a project can switch off there too.
const PRE_COMMIT = /(^|\/)(\.pre-commit-config|pre-commit\.base)\.yaml$/;
const MAKE_FILE = /(^|\/)(Makefile|[^/]+\.mk)$/;
const IGNORE_FILE = /(^|\/)\.(prettier|gitleaks)ignore$/;
const GITLEAKS_CONFIG = /(^|\/)\.gitleaks\.toml$/;
const KNIP_JSON = /(^|\/)\.?knip\.jsonc?$/;
// The files beside the scripts whose comments start with `#`.
const HASH_COMMENTED =
  /(^|\/)(Makefile|[^/]+\.mk|\.prettierignore|\.gitleaksignore|\.gitleaks\.toml)$|\.ya?ml$/;

export function* findings(edit) {
  yield* gitleaks.allowMarkers(edit, () => commentsIn(edit));
  // No rule reads a CI workflow: the owner, who alone merges a PR, reviews each CI change in it.
  if (SCRIPT.test(edit.rel)) {
    yield* scriptFindings(edit);
    return;
  }
  if (TSCONFIG.test(edit.rel)) {
    yield* tsconfigFindings(edit);
    return;
  }
  if (JSCPD.test(edit.rel)) {
    yield* jscpdFindings(edit);
    return;
  }
  if (KNIP_JSON.test(edit.rel)) {
    yield* config.stopNewKnipJson(edit);
    return;
  }
  if (!HASH_COMMENTED.test(edit.rel)) return;
  const found = hashComments(edit.new);
  if (PRE_COMMIT.test(edit.rel)) {
    yield* config.stopUnwritten(edit, found, hashComments(edit.old), preCommit.loosenings(edit));
  } else if (MAKE_FILE.test(edit.rel)) {
    yield* config.stopUnwritten(edit, found, hashComments(edit.old), gate.loosenings(edit));
  } else if (IGNORE_FILE.test(edit.rel)) {
    yield* config.stopUnreasoned(edit, found, config.ignoreFileLoosenings(edit));
  } else if (GITLEAKS_CONFIG.test(edit.rel)) {
    yield* config.stopUnwritten(edit, found, hashComments(edit.old), gitleaks.loosenings(edit));
  }
  yield* comments.inText(edit);
}

// The comments of a file whose comments the checks read: a script, a tsconfig, or a file whose
// comments start with `#`.
function commentsIn(edit) {
  if (SCRIPT.test(edit.rel) || TSCONFIG.test(edit.rel)) {
    return parse(edit.rel, edit.new)?.comments ?? [];
  }
  return HASH_COMMENTED.test(edit.rel) ? hashComments(edit.new) : [];
}

// A file that does not parse after the edit gets only the skipped-checks finding, since TypeScript
// still reads the comments that hold its directives. To the other checks, a file that does not
// parse before the edit reads as empty.
function* scriptFindings(edit) {
  const fresh = read(edit.rel, edit.new);
  const old = parse(edit.rel, edit.old);
  yield* skippedChecks.check(edit, fresh, old);
  if (!fresh.parses) return;
  if (SCRIPT_CONFIG.test(edit.rel)) {
    const judged = ESLINT_CONFIG.test(edit.rel) ? eslintSettings : toolSettings;
    const found = judged.loosenings(edit, fresh, old);
    yield* config.stopUnwritten(edit, fresh.comments, old?.comments ?? [], found);
  }
  yield* comments.inSource(edit, fresh, old);
  yield* testing.check(edit, fresh, old);
}

function* tsconfigFindings(edit) {
  const fresh = parse(edit.rel, edit.new);
  if (fresh === null) return;
  const old = parse(edit.rel, edit.old);
  const found = toolSettings.loosenings(edit, fresh, old);
  yield* config.stopUnwritten(edit, fresh.comments, old?.comments ?? [], found);
  yield* comments.inSource(edit, fresh, old);
}

function* jscpdFindings(edit) {
  yield* config.stopUnreadJson(edit);
  const fresh = parse(edit.rel, edit.new);
  if (fresh === null) return;
  const old = parse(edit.rel, edit.old);
  const found = toolSettings.loosenings(edit, fresh, old);
  const earlier = old ? notesOf(edit.rel, old) : [];
  yield* config.stopUnlisted(edit, notesOf(edit.rel, fresh), earlier, found);
}

// jscpd reads no comment, so .jscpd.json holds its notes as the items of its "//" list.
function notesOf(rel, parsed) {
  const notes = items(at(configOf(rel, parsed.file), '//'));
  return notes
    .filter((each) => typeof each.value === 'string')
    .map((each) => ({ text: each.value }));
}
