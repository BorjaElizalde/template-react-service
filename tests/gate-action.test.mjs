import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const ROOT = resolve(import.meta.dirname, '..');

function actionsUsed(file) {
  const action = readFileSync(join(ROOT, file), 'utf8');
  return [...action.matchAll(/^\s*- uses: ([^@\s]+)/gm)].map(([, name]) => name);
}

test("this repository's Gate runs the one a project gets, and pins none of its actions again", () => {
  const own = actionsUsed('.github/actions/gate/action.yaml');
  const shipped = actionsUsed('template/.github/actions/gate/action.yaml');
  assert.ok(own.includes('./template/.github/actions/gate'), own.join(', '));
  const pinnedTwice = own.filter((name) => shipped.includes(name));
  assert.deepEqual(pinnedTwice, []);
});
