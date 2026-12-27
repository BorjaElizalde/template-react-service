import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  FORMATTED,
  UNFORMATTED,
  git,
  newFolder,
  outcome,
  projectCopy,
  run,
  withChanged,
  withFiles,
  withStaged,
  withWorktree,
  writeFiles,
} from './project.mjs';

const REASON =
  'The value is a made-up fixture. Tried reading it from the environment, but the scan must find it.';
// Each secret is made at run time, so this file holds none for a scanner to find.
const TOKEN = `ghp_${randomBytes(18).toString('hex')}`;
const KEY_BODY = randomBytes(900)
  .toString('base64')
  .replace(/(.{64})/g, '$1\n');
const PRIVATE_KEY = `-----BEGIN RSA PRIVATE KEY-----\n${KEY_BODY}\n-----END RSA PRIVATE KEY-----\n`;
const LEAKED = `export const TOKEN = '${TOKEN}';\n`;
const OWN_HOOK =
  '  - repo: local\n    hooks:\n      - id: no-forbidden-word\n        name: no forbidden word\n' +
  '        entry: forbidden\n        language: pygrep\n        types: [ts]\n';

const project = projectCopy('commit-hooks');
const hook = join(project, '.git/hooks/pre-commit');

// Stand-ins for claude and tmux let make claude run here without starting either. Each prints that
// a session started, the last thing make claude does.
const STARTED = 'a session started';
const standIns = newFolder('stand-ins');
for (const tool of ['claude', 'tmux']) {
  writeFiles(standIns, { [tool]: `#!/bin/sh\necho '${STARTED}'\n` });
  chmodSync(join(standIns, tool), 0o755);
}
const env = { ...process.env, PATH: `${standIns}:${process.env.PATH}` };
const makeClaude = (variables = env) =>
  outcome('make', ['-s', '-C', project, 'claude'], { env: variables });

test('make claude installs the commit hooks in a clone that has none', () => {
  assert.ok(!existsSync(hook));
  const { ok, output } = makeClaude();
  assert.ok(ok, output);
  assert.ok(output.includes(STARTED), output);
  assert.ok(readFileSync(hook, 'utf8').includes('pre-commit'));
});

// The hook runs the Python of the uvx environment that installed it, in the cache uv was given.
// uv cache clean empties that cache, so this test gives uv a cache of its own.
test("make claude installs the commit hooks again once uv's cache has lost pre-commit, and a commit runs them once", () => {
  const ownCache = { ...env, UV_CACHE_DIR: newFolder('uv-cache') };
  assert.ok(makeClaude(ownCache).ok);
  run('uv', ['cache', 'clean', '--quiet'], { env: ownCache });
  assert.ok(makeClaude(ownCache).ok);
  const { ok, output } = outcome('git', ['-C', project, 'hook', 'run', 'pre-commit'], {
    env: ownCache,
  });
  assert.ok(ok, output);
  assert.equal(output.match(/^template hooks/gm)?.length, 1, output);
  assert.ok(makeClaude().ok);
});

// husky sets core.hooksPath in the clone's shared config, and writes its hooks only in the checkout
// whose install ran it. git then looks for every hook in that folder.
function withHuskysHooksPath(check) {
  withFiles(project, { '.husky/_/pre-commit': '#!/bin/sh\n' }, () => {
    git(project, 'config', 'core.hooksPath', '.husky/_');
    try {
      check();
    } finally {
      git(project, 'config', '--unset', 'core.hooksPath');
    }
  });
}

test("while core.hooksPath is set, make claude fails with pre-commit's refusal and starts no session", () => {
  withHuskysHooksPath(() => {
    const { ok, output } = makeClaude();
    assert.ok(!ok, output);
    assert.ok(output.includes('core.hooksPath'), output);
    assert.ok(!output.includes(STARTED), output);
  });
});

test('while core.hooksPath is set, a commit in a worktree with no .husky/ still runs gitleaks', () => {
  withHuskysHooksPath(() => {
    withWorktree(project, (checkout) => {
      const clean = commitOf(checkout, { 'notes.txt': 'x\n' });
      assert.ok(clean.ok, clean.output);
      const leaked = commitOf(checkout, { 'leaked.txt': `${TOKEN}\n` });
      assert.ok(!leaked.ok, `the commit of a secret passed\n${leaked.output}`);
      assert.match(leaked.output, /hook id: gitleaks/);
    });
  });
});

test("while core.hooksPath is set, a commit on a branch without the template runs none of the template's hooks", () => {
  withHuskysHooksPath(() => {
    withWorktree(project, (checkout) => {
      git(checkout, 'rm', '-q', '.pre-commit-config.yaml', 'pre-commit.base.yaml');
      const { ok, output } = commitOf(checkout, { 'notes.txt': 'x\n' });
      assert.ok(ok, output);
    });
  });
});

// Whether one of the template's hooks passes on the file. Staged, as a commit stages it: gitleaks
// reads only what is staged.
function templateHookPasses(id, file, content) {
  const preCommit = ['--quiet', 'pre-commit', 'run', '--config', 'pre-commit.base.yaml', id];
  return withStaged(
    project,
    file,
    content,
    () => outcome('uvx', [...preCommit, '--files', file], { cwd: project }).ok,
  );
}

// A new project's first commit holds every file of the template.
test('the hooks pass every file of a new project', () => {
  run('uvx', ['--quiet', 'pre-commit', 'run', '--all-files'], { cwd: project });
});

test("pre-commit's Prettier leaves the template's own files as written", () => {
  const unformatted = (text) => `${text}${UNFORMATTED}`;
  const prettier = ['--config', 'pre-commit.base.yaml', 'prettier', '--files', 'vitest.base.ts'];
  withChanged(project, 'vitest.base.ts', unformatted, () => {
    run('uvx', ['--quiet', 'pre-commit', 'run', ...prettier], { cwd: project });
  });
});

// The clean file comes first, since a hook id that names no hook fails every file.
test("pre-commit's gitleaks stops a secret in a script and in a file of another type", () => {
  assert.ok(templateHookPasses('gitleaks', 'src/app/typed.ts', FORMATTED));
  assert.ok(!templateHookPasses('gitleaks', 'src/app/settings.ts', LEAKED));
  assert.ok(!templateHookPasses('gitleaks', 'deploy.pem', PRIVATE_KEY));
});

// The skipped-check rule puts a reason in these places, so gitleaks must still skip there.
test("pre-commit's gitleaks skips a secret given a reason on its line or in .gitleaksignore", () => {
  const allowed = `export const TOKEN = '${TOKEN}'; // gitleaks:allow ${REASON}\n`;
  assert.ok(templateHookPasses('gitleaks', 'src/app/fixture.ts', allowed));
  const fingerprint = `# ${REASON}\nsrc/app/fixture.ts:github-pat:1\n`;
  withFiles(project, { '.gitleaksignore': fingerprint }, () => {
    assert.ok(templateHookPasses('gitleaks', 'src/app/fixture.ts', LEAKED));
  });
});

test("a commit runs the template's hooks and the project's own", () => {
  appendFileSync(join(project, '.pre-commit-config.yaml'), OWN_HOOK);
  const app = readFileSync(join(project, 'src/app/App.tsx'), 'utf8')
    .replace("double';\n", "double';\nimport { word } from '@app/word';\n")
    .replace('<p>{double(21)}</p>', '<p>{`${word} ${String(double(21))}`}</p>');
  const word = (value) => `export const word = '${value}';\n`;
  const passed = commitOf(project, {
    '.pre-commit-config.yaml': readFileSync(join(project, '.pre-commit-config.yaml')),
    'src/app/App.tsx': app,
    'src/app/word.ts': word('allowed'),
  });
  assert.ok(passed.ok, passed.output);
  const stopped = commitOf(project, {
    'src/app/word.ts': `${word('forbidden')}console.log(word);\n`,
  });
  assert.ok(!stopped.ok, stopped.output);
  assert.match(stopped.output, /hook id: eslint/);
  assert.match(stopped.output, /hook id: no-forbidden-word/);
});

function commitOf(checkout, sources) {
  writeFiles(checkout, sources);
  git(checkout, 'add', ...Object.keys(sources));
  return outcome('git', ['-C', checkout, 'commit', '-m', 'change']);
}
