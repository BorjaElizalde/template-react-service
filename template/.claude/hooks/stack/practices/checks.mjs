// From the react-service template: change the template, not this copy.
import * as skippedChecks from './skipped-checks.mjs';
import { parse, read } from './source.mjs';

const SCRIPT = /\.([cm]?[jt]s|[jt]sx)$/;

export function* findings(edit) {
  if (!SCRIPT.test(edit.rel)) return;
  yield* skippedChecks.check(edit, read(edit.rel, edit.new), parse(edit.rel, edit.old));
}
