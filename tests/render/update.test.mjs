import assert from 'node:assert/strict';
import { appendFileSync, cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { test } from 'node:test';

import {
  ANSWERS,
  ROOT,
  build,
  commit,
  copier,
  files,
  git,
  lines,
  newFolder,
  rendered,
  textFiles,
} from './project.mjs';

const OWN_HOOK =
  '  - repo: local\n    hooks:\n      - id: no-forbidden-word\n        name: no forbidden word\n' +
  '        entry: forbidden\n        language: pygrep\n        types: [ts]\n';
const HOOKS = '.pre-commit-config.yaml';
const PARTS = ['data-layer', 'design-system', 'observability', 'translations'];

const out = newFolder('updates');
const versions = join(out, 'versions');
cpSync(rendered('versions'), versions, { recursive: true, verbatimSymlinks: true });

// A project at a release, with a commit hook of its own.
function serviceAt(release) {
  const service = join(out, `service-at-${release}`);
  copier('copy', '--vcs-ref', release, versions, service);
  appendFileSync(join(service, HOOKS), OWN_HOOK);
  git(service, 'init', '-q');
  return service;
}

// Copier updates only a clean tree. Renovate's update PR runs copier update with --skip-answered
// --defaults, as this one does.
function updateWithoutConflict(service, release, ...answers) {
  commit(service, `before ${release}`);
  const update = ['--skip-answered', '-a', ANSWERS, '--vcs-ref', release, ...answers];
  copier('update', ...update, { cwd: service });
  const conflicted = textFiles(service).filter(([, text]) => /^<<<<<<< /m.test(text));
  assert.deepEqual(
    conflicted.map(([file]) => file),
    [],
  );
}

function assertHasParts(service, parts) {
  const ofTheTemplate = files(join(ROOT, 'template/.claude/rules'));
  const dropped = PARTS.filter((part) => !parts.includes(part));
  assert.deepEqual(
    files(join(service, '.claude/rules')).filter((rule) => ofTheTemplate.includes(rule)),
    ofTheTemplate.filter((rule) => !dropped.includes(basename(rule, '.md'))),
  );
}

// v2 bundles a changed template-agentic, and changes one of this template's hooks.
function releaseWithBothLayersChanged() {
  const agenticNext = join(out, 'agentic-next');
  cpSync(rendered('agentic'), agenticNext, { recursive: true, verbatimSymlinks: true });
  writeFileSync(join(agenticNext, 'template/update-probe.txt'), 'probe\n');
  commit(agenticNext, 'next');
  git(agenticNext, 'tag', 'next');
  const hooks = join(versions, 'template/pre-commit.base.yaml');
  const withAnArgument = '$1- id: trailing-whitespace\n$1  args: [--markdown-linebreak-ext=md]';
  const changed = lines(hooks)
    .join('\n')
    .replace(/^( *)- id: trailing-whitespace$/m, withAnArgument);
  writeFileSync(hooks, changed);
  commit(versions, 'v2');
  build(versions, 'v2', `AGENTIC_SRC=file://${agenticNext}`, 'AGENTIC_REF=next');
}

test("an update brings the changes of both layers and keeps the project's own hook, with no conflict", () => {
  releaseWithBothLayersChanged();
  const service = serviceAt('v1');
  const hooks = readFileSync(join(service, HOOKS), 'utf8');
  updateWithoutConflict(service, 'v2');
  assert.ok(lines(join(service, ANSWERS)).includes('_commit: v2'));
  assert.ok(existsSync(join(service, 'update-probe.txt')));
  assert.match(readFileSync(join(service, 'pre-commit.base.yaml'), 'utf8'), /linebreak-ext=md/);
  assert.equal(readFileSync(join(service, HOOKS), 'utf8'), hooks);
});

// v1.1 asks for no parts, and gives every project each part's rule with an older text, as an older
// release does. v1.2 brings back this tree's files.
test('an update that brings the parts question deletes the rules of the parts the project leaves out, and a later one brings one back', () => {
  git(versions, 'checkout', '-q', '--detach', 'v1');
  const settings = join(versions, 'copier.yaml');
  const withoutParts = readFileSync(settings, 'utf8').replace(/^(_exclude|parts):\n( .*\n)+/gm, '');
  assert.doesNotMatch(withoutParts, /^[^#\n]*\bparts\b/m);
  writeFileSync(settings, withoutParts);
  for (const part of PARTS) {
    appendFileSync(join(versions, 'template/.claude/rules', `${part}.md`), '- An older rule\n');
  }
  commit(versions, 'v1.1');
  git(versions, 'tag', 'v1.1');
  git(versions, 'checkout', '-q', 'v1', '--', 'copier.yaml', 'template');
  commit(versions, 'v1.2');
  git(versions, 'tag', 'v1.2');
  const service = serviceAt('v1.1');
  const [first, second] = PARTS;
  updateWithoutConflict(service, 'v1.2', '--data', `parts=[${first}]`);
  assertHasParts(service, [first]);
  updateWithoutConflict(service, 'v1.2', '--data', `parts=[${second}]`);
  assertHasParts(service, [second]);
});
