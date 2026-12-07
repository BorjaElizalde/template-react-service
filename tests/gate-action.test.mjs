import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const ROOT = resolve(import.meta.dirname, '..');
const SHIPPED = 'template/.github/actions/gate/action.yaml';

function actionsUsed(file) {
  const action = readFileSync(join(ROOT, file), 'utf8');
  return [...action.matchAll(/^\s*- uses: ([^@\s]+)/gm)].map(([, name]) => name);
}

// Each step of the action, as its text after the `- ` that starts it.
function steps(file) {
  return readFileSync(join(ROOT, file), 'utf8')
    .split(/^ {4}- /m)
    .slice(1);
}

const command = (step) => /^ *run: (.+)$/m.exec(step)?.[1];
const tokenVariable = (step) => /^ *(\w+): \$\{\{ github\.token \}\}$/m.exec(step)?.[1];

test("this repository's Gate runs the one a project gets, and pins none of its actions again", () => {
  const own = actionsUsed('.github/actions/gate/action.yaml');
  const shipped = actionsUsed(SHIPPED);
  assert.ok(own.includes('./template/.github/actions/gate'), own.join(', '));
  const pinnedTwice = own.filter((name) => shipped.includes(name));
  assert.deepEqual(pinnedTwice, []);
});

test("the shipped Gate installs with the job's token in NODE_AUTH_TOKEN, and gives it to no other step", () => {
  const all = steps(SHIPPED);
  assert.deepEqual(all.map(command).filter(Boolean), [
    'make node_modules/.package-lock.json',
    'make gate',
  ]);
  const given = all.filter((step) => step.includes('github.token'));
  assert.deepEqual(
    given.map((step) => [command(step), tokenVariable(step)]),
    [['make node_modules/.package-lock.json', 'NODE_AUTH_TOKEN']],
  );
});
