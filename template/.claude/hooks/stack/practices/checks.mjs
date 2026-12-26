// From the react-service template: change the template, not this copy.
import * as comments from './comments.mjs';
import * as skippedChecks from './skipped-checks.mjs';
import { parse, read } from './source.mjs';
import * as testing from './testing.mjs';

const SCRIPT = /\.([cm]?[jt]s|[jt]sx)$/;
const CONFIG_SCRIPT = /(\.config|(^|\/)knip)\.[cm]?[jt]s$/;
const TSCONFIG = /(^|\/)tsconfig[^/]*\.json$/;
// The files beside the scripts whose comments start with `#`.
const HASH_COMMENTED =
  /(^|\/)(Makefile|[^/]+\.mk|\.prettierignore|\.gitleaksignore|\.gitleaks\.toml)$|\.ya?ml$/;

export function* findings(edit) {
  if (SCRIPT.test(edit.rel)) yield* scriptFindings(edit);
  else if (TSCONFIG.test(edit.rel)) yield* tsconfigFindings(edit);
  else if (HASH_COMMENTED.test(edit.rel)) yield* comments.inText(edit);
}

// A file that does not parse after the edit gets only the skipped-checks finding, since TypeScript
// still reads the comments that hold its directives. To the other checks, a file that does not
// parse before the edit reads as empty.
function* scriptFindings(edit) {
  const fresh = read(edit.rel, edit.new);
  const old = parse(edit.rel, edit.old);
  yield* skippedChecks.check(edit, fresh, old);
  if (!fresh.parses) return;
  const checkComments = CONFIG_SCRIPT.test(edit.rel) ? comments.inConfig : comments.inCode;
  yield* checkComments(edit, fresh, old);
  yield* testing.check(edit, fresh, old);
}

function* tsconfigFindings(edit) {
  const fresh = parse(edit.rel, edit.new);
  if (fresh === null) return;
  yield* comments.inConfig(edit, fresh, parse(edit.rel, edit.old));
}
