// From the react-service template: change the template, not this copy.
import * as comments from './comments.mjs';
import * as config from './config.mjs';
import * as eslintSettings from './eslint-settings.mjs';
import * as skippedChecks from './skipped-checks.mjs';
import { hashComments, parse } from './source.mjs';
import * as testing from './testing.mjs';
import * as toolSettings from './tool-settings.mjs';

const SCRIPT = /\.([cm]?[jt]s|[jt]sx)$/;
// The configs written as scripts that can switch a check off.
const SCRIPT_CONFIG = /(^|\/)(eslint\.config|knip(\.config)?|vite(st)?\.config)\.[cm]?[jt]s$/;
const ESLINT_CONFIG = /(^|\/)eslint\.config\.[cm]?[jt]s$/;
const TSCONFIG = /(^|\/)tsconfig[^/]*\.json$/;
// pre-commit.base.yaml holds the template's hooks, which a project can switch off there too.
const PRE_COMMIT = /(^|\/)(\.pre-commit-config|pre-commit\.base)\.yaml$/;
const MAKEFILE = /(^|\/)Makefile$/;
const IGNORE_FILE = /(^|\/)\.prettierignore$/;
// The files beside the scripts whose comments start with `#`.
const HASH_COMMENTED = /(^|\/)(Makefile|[^/]+\.mk|\.prettierignore|\.gitleaksignore)$|\.ya?ml$/;

export function* findings(edit) {
  // No rule reads a CI workflow: the owner, who alone merges a PR, reviews each CI change in it.
  if (SCRIPT.test(edit.rel)) {
    yield* scriptFindings(edit);
    return;
  }
  if (TSCONFIG.test(edit.rel)) {
    yield* tsconfigFindings(edit);
    return;
  }
  if (!HASH_COMMENTED.test(edit.rel)) return;
  const found = hashComments(edit.new);
  const earlier = hashComments(edit.old);
  if (PRE_COMMIT.test(edit.rel)) {
    yield* config.stopUnreasoned(edit, found, earlier, config.preCommitLoosenings(edit));
  } else if (MAKEFILE.test(edit.rel)) {
    yield* config.stopUnreasoned(edit, found, earlier, config.makefileLoosenings(edit));
  } else if (IGNORE_FILE.test(edit.rel)) {
    yield* config.stopUnreasoned(edit, found, earlier, config.ignoreFileLoosenings(edit));
  }
  yield* comments.inText(edit);
}

// A file that does not parse after the edit gets no finding; before it, it reads as empty.
function* scriptFindings(edit) {
  const fresh = parse(edit.rel, edit.new);
  if (fresh === null) return;
  const old = parse(edit.rel, edit.old);
  yield* skippedChecks.check(edit, fresh);
  if (SCRIPT_CONFIG.test(edit.rel)) {
    const judged = ESLINT_CONFIG.test(edit.rel) ? eslintSettings : toolSettings;
    const found = judged.loosenings(edit, fresh, old);
    yield* config.stopUnreasoned(edit, fresh.comments, old?.comments ?? [], found);
  }
  yield* comments.inSource(edit, fresh, old);
  yield* testing.check(edit, fresh, old);
}

function* tsconfigFindings(edit) {
  const fresh = parse(edit.rel, edit.new);
  if (fresh === null) return;
  const old = parse(edit.rel, edit.old);
  const found = toolSettings.loosenings(edit, fresh, old);
  yield* config.stopUnreasoned(edit, fresh.comments, old?.comments ?? [], found);
  yield* comments.inSource(edit, fresh, old);
}
