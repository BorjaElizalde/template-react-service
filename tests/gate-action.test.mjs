import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const ROOT = resolve(import.meta.dirname, '..');
const SHIPPED = 'template/.github/actions/gate/action.yaml';
const RELEASE_CHECKS = 'template/.github/workflows/release-checks.yaml';

function actionsUsed(file) {
  const action = readFileSync(join(ROOT, file), 'utf8');
  return [...action.matchAll(/^\s*- uses: ([^@\s]+)/gm)].map(([, name]) => name);
}

// Each step of an action or a workflow, as its text after the `- ` that starts it.
function steps(file) {
  return readFileSync(join(ROOT, file), 'utf8')
    .split(/^ {4,6}- /m)
    .slice(1);
}

const command = (step) => /^ *run: (.+)$/m.exec(step)?.[1];
const tokenVariables = (step) =>
  [...step.matchAll(/^ *(\w+): \$\{\{ github\.token \}\}$/gm)].map(([, name]) => name);

test("this repository's Gate runs the one a project gets, and pins none of its actions again", () => {
  const own = actionsUsed('.github/actions/gate/action.yaml');
  const shipped = actionsUsed(SHIPPED);
  assert.ok(own.includes('./template/.github/actions/gate'), own.join(', '));
  const pinnedTwice = own.filter((name) => shipped.includes(name));
  assert.deepEqual(pinnedTwice, []);
});

test("the shipped Gate gives the job's token to its one command, make gate unless told otherwise, in NODE_AUTH_TOKEN alone", () => {
  assert.match(readFileSync(join(ROOT, SHIPPED), 'utf8'), /^ {2}target:\n.*\n {4}default: gate$/m);
  const all = steps(SHIPPED);
  const given = all.filter((step) => step.includes('github.token'));
  assert.deepEqual(
    given.map((step) => [command(step), tokenVariables(step)]),
    [['make ${{ inputs.target }}', ['NODE_AUTH_TOKEN']]],
  );
  assert.deepEqual(all.map(command).filter(Boolean), ['make ${{ inputs.target }}']);
});

// /release waits for the checks it sees, and a job with needs registers its check late.
test('the shipped Release checks run make e2e on the PR into staging, in no job with needs', () => {
  const workflow = readFileSync(join(ROOT, RELEASE_CHECKS), 'utf8');
  assert.match(workflow, /^on:\n {2}pull_request:\n {4}branches: \[staging\]\n\n/m);
  assert.match(workflow, /- uses: \.\/\.github\/actions\/gate\n +with:\n +target: e2e\n/);
  assert.doesNotMatch(workflow, /^ +needs:/m);
});

test("Release checks that do not pass print each error-context.md, also at the job's time limit", () => {
  const files = 'test-results/*/error-context.md';
  const print = steps(RELEASE_CHECKS).at(-1);
  assert.ok(print.includes(`if: \${{ !success() && hashFiles('${files}') }}\n`), print);
  assert.equal(command(print), `tail -v -n +1 ${files}`);
});

// This repository's Gate runs the shipped action, so in GitHub Actions this test runs under its
// make gate. Skipped elsewhere, where no job gives a token. Tried a token that a render test sets
// for a project's make gate, but only a run of the action shows that the action gives one.
test(
  "in GitHub Actions, the tests make gate runs read the job's token from NODE_AUTH_TOKEN",
  { skip: !process.env.GITHUB_ACTIONS && 'only a GitHub Actions job has a token to give' },
  () => {
    assert.ok(process.env.NODE_AUTH_TOKEN, 'make gate runs without NODE_AUTH_TOKEN');
  },
);
